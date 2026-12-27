#!/usr/bin/env node
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { networkInterfaces, tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { describe, readNotes, toMap, toShareFile } from '../lib/index.mjs';
import { createApp } from '../lib/server.mjs';
import { buildPair } from '../web/js/pair.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const usage = `Usage:
  shared-brain-3d                         show the demo
  shared-brain-3d <yours> <theirs>        compare two people: folders of Markdown notes or .json files
  shared-brain-3d <map.json>              show a map saved with --out
  shared-brain-3d --share <folder>        write the file to give to a colleague: titles, folders, tags, links

Options
  --name <text>       a person's name; give it twice for two people (default: folder name)
  --exclude <path>    folder or file to leave out, relative to your folder; repeatable
  --no-excerpts       leave the text of the notes out of the map
  --out <file>        save instead of showing: the map, or the share file
  --yes               with --share: save without asking
  --port <number>     default 4174
  --lan               let other devices on your network open the map`;

function fail(message) { console.error(message); process.exit(1); }

let options;
try {
  options = parseArgs({
    allowPositionals: true,
    options: {
      name: { type: 'string', multiple: true, default: [] }, exclude: { type: 'string', multiple: true }, 'no-excerpts': { type: 'boolean' },
      share: { type: 'string' }, yes: { type: 'boolean' }, out: { type: 'string' },
      port: { type: 'string', default: process.env.PORT || '4174' }, lan: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
    },
  });
} catch (e) { fail(`${e.message}\n\n${usage}`); }
const { values, positionals } = options;
if (values.help) { console.log(usage); process.exit(0); }

// npm runs scripts from the project folder; INIT_CWD is where the command was typed.
const from = process.env.INIT_CWD || process.cwd(), port = Number(values.port);
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const shown = (path) => { const near = relative(from, path); return near.startsWith('..') ? path : near; };

if (values.share !== undefined) await share().catch((e) => fail(e.message));
else await show().catch((e) => fail(e.message));

async function share() {
  if (positionals.length) fail(`--share takes one folder.\n\n${usage}`);
  // Excluded notes are not even read, and links to them are not mentioned.
  const graph = await readNotes(resolve(from, values.share), { name: values.name[0], exclude: values.exclude, excerpts: false });
  const file = toShareFile(graph), { folders, titles, aliases, tags, links } = describe(file);
  const list = (name, items) => items.length && console.log(`\n${name}\n  ${items.join('\n  ')}`);
  console.log(`This is all the share file of ${file.name} will contain:`);
  list(count(titles.length, 'title').replace(/^\d+ t/, (m) => m.toUpperCase()), titles);
  list('Other names of the same notes', aliases);
  list('Folders', folders.map(([f, n]) => `${f || '(no folder)'}  ${n}`));
  list('Tags', tags.length ? [tags.map((t) => '#' + t).join(' ')] : []);
  console.log(`\nLinks between them: ${links}. No text, no web addresses, no file paths.\nTo leave something out: --exclude "Folder"`);
  const out = resolve(from, values.out || `${file.name.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'notes'}.share.json`);
  if (!values.yes) {
    if (!process.stdin.isTTY) fail('\nNothing saved. Add --yes to save it.');
    const ask = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await ask.question(`\nSave it to ${shown(out)}? [y/N] `);
    ask.close();
    if (!/^y(es)?$/i.test(answer.trim())) return console.log('Nothing saved.');
  }
  writeFileSync(out, JSON.stringify(file, null, 1) + '\n');
  console.log(`\nSaved to ${shown(out)}`);
}

async function show() {
  let map = null, label = 'the demo';
  if (positionals.length > 2) fail(`Two people at most.\n\n${usage}`);
  if (positionals.length === 1) {
    map = resolve(from, positionals[0]);
    let data = null;
    if (existsSync(map) && /\.json$/i.test(map)) { try { data = JSON.parse(readFileSync(map, 'utf8')); } catch { fail(`Not a JSON file: ${map}`); } }
    if (!data || !data.brains) fail(`Give two: your notes and your colleague's. Each is a folder or a .json file.\n\n${usage}`);
    label = summary(buildPair(data));
  } else if (positionals.length === 2) {
    const [one, two] = await Promise.all(positionals.map((p, i) => readNotes(resolve(from, p), { name: values.name[i], exclude: i ? undefined : values.exclude, excerpts: !values['no-excerpts'] })));
    const data = toMap(one, two);
    label = summary(buildPair(data));
    if (values.out) {
      const out = resolve(from, values.out);
      writeFileSync(out, JSON.stringify(data, null, 1) + '\n');
      console.log(`${label}\nSaved to ${shown(out)}. Whoever gets this file can read what is in it.`);
      return;
    }
    // The copy the page reads lives in a private temporary folder for as long as this runs.
    const temporary = mkdtempSync(join(tmpdir(), 'shared-brain-3d-'));
    process.on('exit', () => rmSync(temporary, { recursive: true, force: true }));
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(0));
    map = join(temporary, 'brains.json');
    writeFileSync(map, JSON.stringify(data), { mode: 0o600 });
  }
  if (values.out) fail('--out needs two people to compare, or --share.');

  const server = createApp({ web: resolve(root, 'web'), map, lan: values.lan });
  server.on('error', (e) => fail(e.code === 'EADDRINUSE' ? `Port ${port} is busy. Try --port ${port + 1}` : e.message));
  server.listen(port, values.lan ? '0.0.0.0' : '127.0.0.1', () => {
    console.log(`Showing ${label}\nOpen http://localhost:${port}   (Ctrl+C stops it)`);
    if (!values.lan) return;
    const addresses = Object.values(networkInterfaces()).flat().filter((a) => a.family === 'IPv4' && !a.internal);
    addresses.forEach((a) => console.log(`On your network: http://${a.address}:${port}`));
    console.log('Anyone on this network can open the map while this is running.');
  });
}

function summary({ names, graphs, bridges, lists }) {
  const { only } = lists(), same = bridges.filter((b) => b.kind === 'same').length;
  return `${names.map((n, i) => `${n} (${count(graphs[i].counts.notes, 'note')})`).join(' and ')}: ${count(bridges.length, 'bridge')}, ${same} same and ${bridges.length - same} similar. Only ${names[0]}: ${only[0].length}. Only ${names[1]}: ${only[1].length}.`;
}
