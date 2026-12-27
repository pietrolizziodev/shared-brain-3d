// The package as somebody else gets it: packed, installed in an empty folder, used from there.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const root = fileURLToPath(new URL('..', import.meta.url)), shell = process.platform === 'win32';
const run = (command, args, cwd) => promisify(execFile)(command, args, { cwd, shell, env: { ...process.env, INIT_CWD: '' } });
let dir, packed;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'package-'));
  [packed] = JSON.parse((await run('npm', ['pack', '--json', '--pack-destination', dir], root)).stdout);
  await writeFile(join(dir, 'package.json'), '{"private":true,"type":"module"}');
  await run('npm', ['install', '--offline', '--no-audit', '--no-fund', './' + packed.filename], dir);
  await mkdir(join(dir, 'Me/Work'), { recursive: true });
  await mkdir(join(dir, 'You'));
  await writeFile(join(dir, 'Me/Work/Café.md'), 'Private words #coffee');
  await writeFile(join(dir, 'Me/Mill.md'), '[[Café]]');
  await writeFile(join(dir, 'You/cafe.md'), 'Other words #coffee');
});
after(() => rm(dir, { recursive: true, force: true }));

test('is light: what runs and its documentation, no notes, tests or videos', () => {
  const names = packed.files.map((f) => f.path);
  assert.deepEqual([...new Set(names.map((n) => n.split('/')[0]))].sort(), ['LICENSE', 'README.md', 'THIRD_PARTY_NOTICES.md', 'bin', 'docs', 'lib', 'package.json', 'web']);
  assert.deepEqual(names.filter((n) => n.startsWith('docs/')), ['docs/FORMAT.md']);
  assert.ok(packed.size < 100_000, `${packed.size} bytes`);
});

test('works from Node', async () => {
  await writeFile(join(dir, 'try.mjs'), `
    import { compare, describe, importVault, readNotes, toMap, toShareFile } from 'shared-brain-3d';
    const [me, you] = [await readNotes('Me'), await readNotes('You', { name: 'Bo' })];
    console.log(JSON.stringify({ found: compare(me, you), map: toMap(me, you).brains.map((b) => b.name), shared: describe(toShareFile(me, { without: [''] })), same: (await importVault('Me')).graph.notes.length }));`);
  const { found, map, shared, same } = JSON.parse((await run(process.execPath, ['try.mjs'], dir)).stdout);
  assert.deepEqual(found.bridges.map((b) => [b.kind, b.by, b.a, b.b]), [['same', 'title', 'Work/Café', 'cafe'], ['same', 'tag', 'coffee', 'coffee']]);
  assert.deepEqual([found.onlyA, found.onlyB, map, shared.titles, same], [['Mill'], [], ['Me', 'Bo'], ['Café'], 2]);
});

test('works as a command: share file, map file, and the page', { skip: process.platform === 'win32' }, async () => {
  const command = join(dir, 'node_modules/.bin/shared-brain-3d');
  await run(command, ['--share', 'Me', '--yes'], dir);
  assert.doesNotMatch(await readFile(join(dir, 'me.share.json'), 'utf8'), /words|\.md/);
  await run(command, ['You', 'me.share.json', '--out', 'map.json'], dir);
  const child = spawn(command, ['map.json', '--port', '4399'], { cwd: dir, env: { ...process.env, INIT_CWD: '' } });
  try {
    await new Promise((resolve, reject) => { child.stdout.on('data', (d) => String(d).includes('Open http') && resolve()); child.on('exit', () => reject(new Error('stopped'))); });
    for (const path of ['', 'style.css', 'icon.svg', 'js/main.js', 'js/scenes/index.js']) assert.equal((await fetch('http://localhost:4399/' + path)).status, 200, path);
    assert.deepEqual((await (await fetch('http://localhost:4399/data/brains.json')).json()).brains.map((b) => b.name), ['You', 'Me']);
  } finally { child.kill(); }
});
