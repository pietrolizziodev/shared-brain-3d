import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importVault } from '../lib/import.mjs';
import { parseNote } from '../web/js/markdown.js';
import { buildGraph } from '../web/js/graph.js';
import { demo } from '../tools/build-demo.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const made = [];
after(() => Promise.all(made.map((d) => rm(d, { recursive: true, force: true }))));
async function vault(files) {
  const dir = await mkdtemp(join(tmpdir(), 'vault-'));
  made.push(dir);
  for (const [name, text] of Object.entries(files)) { await mkdir(dirname(join(dir, name)), { recursive: true }); await writeFile(join(dir, name), text); }
  return dir;
}
const pairs = (g) => g.links.map((l) => `${l.from} > ${l.to}`).sort();

test('reads wikilinks in every form, once per pair', async () => {
  const { graph } = await importVault(await vault({
    'A.md': '[[B]] [[B|again]] [[B#Part]] [[b.md]] ![[C]] [[#here]] [[A]] [text](dir/D%20one.md) [web](https://example.org/x.md)\n| [[E\\|table]] |',
    'B.md': '[[A]]', 'C.md': '', 'dir/D one.md': '[up](../C.md) [[../B]]', 'E.md': '',
  }));
  assert.deepEqual(pairs(graph), ['A > B', 'A > C', 'A > E', 'A > dir/D one', 'B > A', 'dir/D one > B', 'dir/D one > C']);
  assert.deepEqual(graph.missing, []);
});

test('broken links become missing notes, attachments do not', async () => {
  const { graph } = await importVault(await vault({
    'A.md': '[[Nowhere]] [[nowhere#x]] ![[photo.png]] ![[gone.pdf]] [[Plan v1.2]] [[board.canvas]]', 'B.md': '[[sub/Nowhere]]', 'photo.png': '',
  }));
  assert.deepEqual(graph.links, []);
  assert.deepEqual(graph.missing, [{ title: 'Nowhere', from: ['A', 'B'] }, { title: 'Plan v1.2', from: ['A'] }]);
});

test('accents match however the system stores them', async () => {
  const nfd = (s) => s.normalize('NFD'), nfc = (s) => s.normalize('NFC');
  const { graph } = await importVault(await vault({
    [nfd('Città/Caffè.md')]: nfd('[[Perché no]] #novità'), [nfc('Perché no.md')]: nfc('[[Città/Caffè]] [[CAFFÈ]]'), '日本.md': nfd('[[Perché no]] [[È nuova]]') + nfc('[[È nuova]]'),
  }));
  assert.deepEqual(pairs(graph), [nfc('Città/Caffè > Perché no'), nfc('Perché no > Città/Caffè'), nfc('日本 > Perché no')].sort());
  assert.deepEqual(graph.missing, [{ title: nfc('È nuova'), from: ['日本'] }]);
  assert.deepEqual(graph.notes.find((n) => n.title === nfc('Caffè')).tags, [nfc('novità')]);
});

test('notes with the same name stay apart and links pick the nearest', async () => {
  const { graph, ambiguous } = await importVault(await vault({
    'Work/Plan.md': '', 'Home/Plan.md': '', 'Home/deep/Plan.md': '', 'Work/Today.md': '[[Plan]]', 'Home/Today.md': '[[Plan]]', 'Other/X.md': '[[Plan]] [[Work/Plan]] [[deep/Plan]]',
  }));
  assert.equal(new Set(graph.notes.map((n) => n.id)).size, 6);
  assert.deepEqual(pairs(graph), ['Home/Today > Home/Plan', 'Other/X > Home/Plan', 'Other/X > Home/deep/Plan', 'Other/X > Work/Plan', 'Work/Today > Work/Plan']);
  assert.equal(ambiguous.length, 1);
});

test('A.md and A.markdown do not collide', async () => {
  const { graph } = await importVault(await vault({ 'A.md': 'one', 'A.markdown': 'two' }));
  assert.equal(new Set(graph.notes.map((n) => n.id)).size, 2);
  buildGraph(graph);
});

test('tags come from front matter and text, not from code, headings or links', () => {
  const tags = (s) => parseNote(s).tags;
  assert.deepEqual(tags('---\ntags: [One, "two words"]\n---\n#three (#four) x#no #2024 #a/b'), ['one', 'two', 'words', 'three', 'four', 'a/b']);
  assert.deepEqual(tags('---\ntags:\n  - alpha\n  - "#beta"\nother: x\n---\n'), ['alpha', 'beta']);
  assert.deepEqual(tags('# Title\n`#no`\n```\n#no\n[[no]]\n```\n%% #no %% [[Note#no]] https://x.org/#no'), []);
  assert.deepEqual(parseNote('```\n[[no]]\n```\n`[[no]]` <!-- [[no]] --> [[yes]]').links.map((l) => l.target), ['yes']);
});

test('an unclosed code block or front matter does not break the note', () => {
  assert.deepEqual(parseNote('[[a]]\n```js\n[[b]]').links.map((l) => l.target), ['a']);
  assert.equal(parseNote('---\nnot front matter').excerpt, 'not front matter');
});

test('the excerpt is plain text', () => {
  const { excerpt } = parseNote('\uFEFF---\ntitle: T\n---\r\n# Head\r\n\r\n> **Bold** and _soft_ [[Dir/Note|name]], [[Dir/Other#x]] [site](https://x.org).\r\n- [ ] do snake_case_here #tag\r\n<b>x</b>');
  assert.equal(excerpt, 'Bold and soft name, Other site. do snake_case_here x');
  assert.ok(parseNote('word '.repeat(500)).excerpt.length <= 321);
});

test('hidden folders, excluded paths and symbolic links are left out', async () => {
  const dir = await vault({ 'A.md': '', '.obsidian/x.md': '', '.trash/y.md': '', 'node_modules/z.md': '', 'Private/p.md': '', 'Work/w.md': '' });
  await symlink(await vault({ 'secret.md': '' }), join(dir, 'linked'));
  const { graph } = await importVault(dir, { exclude: ['private/'] });
  assert.deepEqual(graph.notes.map((n) => n.id), ['A', 'Work/w']);
  assert.match(graph.notes[1].url, /^obsidian:\/\/open\?vault=.+&file=Work%2Fw$/);
});

test('home note, aliases and missing excerpts', async () => {
  const dir = await vault({ '00_Index.md': '[[Nick]]', 'Sub/Index.md': '', 'Real.md': '---\naliases: [Nick]\n---\ntext' });
  const { graph } = await importVault(dir, { excerpts: false });
  assert.equal(graph.home, '00_Index');
  assert.deepEqual(pairs(graph), ['00_Index > Real']);
  assert.ok(graph.notes.every((n) => !n.excerpt));
  assert.deepEqual(graph.notes.find((n) => n.id === 'Real').aliases, ['Nick']);
});

test('a folder without notes, or that is not there, is refused with a reason', async () => {
  await assert.rejects(importVault(await vault({ 'x.txt': '' })), /No Markdown notes/);
  await assert.rejects(importVault(join(root, 'nope')), /Not a folder/);
});

test('the demo data is what the importer produces from the demo folder', async () => {
  assert.deepEqual(await demo(), JSON.parse(await readFile(join(root, 'web/data/brains.json'), 'utf8')));
});
