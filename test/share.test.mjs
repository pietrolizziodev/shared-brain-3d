import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare, describe, toShareFile } from '../lib/index.mjs';
import { buildGraph } from '../web/js/graph.js';
import { demo } from '../tools/build-demo.mjs';

const graph = {
  version: 1, name: 'Ann', home: 'Index',
  notes: [
    { id: 'Index', title: 'Index', path: 'Index.md', url: 'obsidian://open?vault=v&file=Index', excerpt: 'SECRET text' },
    { id: 'Work/Bell', title: 'Bell', folder: 'Work', path: 'Work/deep/Bell.md', url: 'https://example.org/bell', excerpt: 'SECRET text', tags: ['sound'], aliases: ['Ringer'], mood: 'SECRET field' },
    { id: 'Private/Debt', title: 'Debt', folder: 'Private', path: 'Private/Debt.md', excerpt: 'SECRET', tags: ['money'], aliases: ['Loan'] },
  ],
  links: [{ from: 'Index', to: 'Work/Bell' }, { from: 'Work/Bell', to: 'Private/Debt' }, { from: 'Private/Debt', to: 'Index' }],
  missing: [{ title: 'SECRET plan', from: ['Work/Bell'] }],
};

test('holds titles, folders, tags, other names and links, and nothing else', () => {
  assert.deepEqual(toShareFile(graph), {
    version: 1, name: 'Ann', home: '1',
    notes: [{ id: '1', title: 'Index' }, { id: '2', title: 'Bell', folder: 'Work', aliases: ['Ringer'], tags: ['sound'] }, { id: '3', title: 'Debt', folder: 'Private', aliases: ['Loan'], tags: ['money'] }],
    links: [{ from: '1', to: '2' }, { from: '2', to: '3' }, { from: '3', to: '1' }],
  });
  assert.doesNotMatch(JSON.stringify(toShareFile(graph)), /SECRET|\.md|:\/\/|deep/);
});

test('a folder left out leaves no trace: no title, tag, other name, link or folder name', () => {
  const file = toShareFile(graph, { without: ['Private'], name: 'A.' });
  assert.doesNotMatch(JSON.stringify(file), /Private|Debt|money|Loan/);
  assert.deepEqual([file.name, file.notes.length, file.links], ['A.', 2, [{ from: '1', to: '2' }]]);
  assert.equal(toShareFile(graph, { without: [''] }).home, undefined, 'the home note goes with the notes outside any folder');
});

test('the preview says exactly what the file holds', () => {
  assert.deepEqual(describe(toShareFile(graph)), { folders: [['', 1], ['Private', 1], ['Work', 1]], titles: ['Index', 'Bell', 'Debt'], aliases: ['Ringer', 'Loan'], tags: ['money', 'sound'], links: 3 });
});

test('the whole demo: no text, address or path in the file, and the same bridges as the notes themselves', async () => {
  const [nora, elias] = (await demo()).brains, file = toShareFile(elias), text = JSON.stringify(file);
  buildGraph(file);
  assert.deepEqual([...new Set(file.notes.flatMap(Object.keys))].sort(), ['aliases', 'folder', 'id', 'tags', 'title']);
  assert.ok(file.notes.every((n) => /^\d+$/.test(n.id)));
  assert.doesNotMatch(text, /\.md|:\/\//);
  for (const n of elias.notes) if (n.excerpt) assert.ok(!text.includes(n.excerpt.slice(0, 30)), n.title);
  for (const m of elias.missing) assert.ok(!text.includes(m.title), m.title);
  const title = (g, id) => g.notes.find((n) => n.id === id)?.title ?? id, lines = (g) => compare(nora, g).bridges.map((b) => `${b.a} ${title(g, b.b)} ${b.because}`).sort();
  assert.deepEqual(lines(file), lines(elias));
});
