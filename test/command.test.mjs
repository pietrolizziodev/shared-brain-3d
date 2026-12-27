import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const command = fileURLToPath(new URL('../bin/shared-brain-3d.mjs', import.meta.url));
const temporary = (name) => mkdtemp(join(tmpdir(), name + '-'));
let port = 4310;

/** Runs the command with its own temporary folder. If it starts serving, reads the map and stops it. */
async function run(args, cwd = tmpdir()) {
  const TMPDIR = await temporary('command'), address = ++port;
  const child = spawn(process.execPath, [command, ...args, '--port', String(address)], { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, TMPDIR, INIT_CWD: '' } });
  let text = '';
  const serving = new Promise((r) => child.stdout.on('data', (d) => { text += d; if (text.includes('Open http')) r('serving'); }));
  child.stderr.on('data', (d) => (text += d));
  const code = new Promise((r) => child.on('close', r)), first = await Promise.race([serving, code]);
  if (first !== 'serving') return { text, code: first };
  const data = await (await fetch(`http://localhost:${address}/data/brains.json`)).json();
  child.kill('SIGINT');
  await code;
  return { text, data, left: readdirSync(TMPDIR) };
}

async function notes(name, files) {
  const dir = join(await temporary('notes'), name);
  for (const [path, text] of Object.entries(files)) { await mkdir(join(dir, path, '..'), { recursive: true }); await writeFile(join(dir, path), text); }
  return dir;
}
const ann = () => notes('Ann', { 'Work/Bell.md': '[[Oven]] #sound', 'Private/Debt.md': 'Secret text', 'Oven.md': '' });
const bo = () => notes('Bo', { 'bell.md': '#sound', 'Tide.md': '' });
const titles = (g) => g.notes.map((n) => n.title).sort();

test('without arguments the demo opens', async () => {
  const { text, data } = await run([]);
  assert.match(text, /Showing the demo/);
  assert.deepEqual(data.brains.map((b) => b.name), ['Nora', 'Elias']);
});

test('two folders in one command, and nothing left behind', { skip: process.platform === 'win32' }, async () => {
  const { text, data, left } = await run([await ann(), await bo()]);
  assert.match(text, /Ann \(3 notes\) and Bo \(2 notes\): 2 bridges, 2 same and 0 similar\. Only Ann: 2\. Only Bo: 1\./);
  assert.deepEqual(data.brains.map(titles), [['Bell', 'Debt', 'Oven'], ['Tide', 'bell']]);
  assert.equal(data.demo, undefined);
  assert.deepEqual(left, []);
});

test('makes a share file, shows what is in it, and compares with it', async () => {
  const dir = await temporary('out'), mine = await bo(), theirs = await ann();
  const { text, code } = await run(['--share', theirs, '--exclude', 'Private', '--yes'], dir);
  assert.equal(code, 0, text);
  assert.match(text, /This is all the share file of Ann will contain:[\s\S]*Bell[\s\S]*#sound[\s\S]*Saved to ann\.share\.json/);
  const file = await readFile(join(dir, 'ann.share.json'), 'utf8');
  assert.doesNotMatch(file + text, /Secret|Debt|\.md/);
  const { data } = await run([mine, join(dir, 'ann.share.json'), '--name', 'Me', '--name', 'Colleague']);
  assert.deepEqual(data.brains.map((b) => b.name), ['Me', 'Colleague']);
  assert.deepEqual(titles(data.brains[1]), ['Bell', 'Oven']);
});

test('without somebody to say yes, no share file is saved', async () => {
  const dir = await temporary('out'), { code, text } = await run(['--share', await ann()], dir);
  assert.equal(code, 1);
  assert.match(text, /Nothing saved/);
  assert.deepEqual(readdirSync(dir), []);
});

test('saves the map, without text if asked, and shows it again', async () => {
  const dir = await temporary('out');
  const saved = await run([await ann(), await bo(), '--no-excerpts', '--out', 'map.json'], dir);
  assert.equal(saved.code, 0, saved.text);
  assert.doesNotMatch(await readFile(join(dir, 'map.json'), 'utf8'), /Secret text/);
  assert.deepEqual((await run([join(dir, 'map.json')])).data.brains.map((b) => b.name), ['Ann', 'Bo']);
  assert.ok(existsSync(join(dir, 'map.json')));
});

test('a file made by another tool needs ids and titles only', async () => {
  const file = join(await temporary('map'), 'tickets.json');
  await writeFile(file, JSON.stringify({ name: 'Tickets', notes: [{ id: '1', title: 'Bell' }] }));
  assert.match((await run([file, await bo()])).text, /Tickets \(1 note\) and Bo \(2 notes\): 1 bridge,/);
});

test('says what is wrong instead of starting', async () => {
  const one = await ann(), broken = join(await temporary('map'), 'x.json');
  await writeFile(broken, '{');
  for (const args of [['/no/such/folder', one], [one], [one, one, one], ['/no/such.json'], [broken], [one, broken], ['--share', '/no/such'], ['--out', 'x.json'], ['--wrong']]) {
    const { code, text } = await run(args);
    assert.equal(code, 1, args.join(' '));
    assert.doesNotMatch(text, /\n\s+at /);
  }
});
