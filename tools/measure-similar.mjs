// How often is a dashed bridge right? Prints the table in docs/DESIGN.md:
//   node tools/measure-similar.mjs
// Two sets of titles. The demo: every pair of notes without an equal title, against a list
// judged by hand. And the 142 titles of second-brain-3d, written by one person earlier: no
// two of them are about the same thing, so every pair found there is a mistake.
import { readFileSync } from 'node:fs';
import { importVault } from '../lib/import.mjs';
import { compare, importantWords, similarity, SIMILAR_FROM } from '../web/js/compare.js';
import { SAME_SUBJECT } from '../test/subjects.mjs';

const at = (p) => new URL('../' + p, import.meta.url);
const [nora, elias] = await Promise.all(['Nora', 'Elias'].map(async (n) => (await importVault(at('demo/' + n).pathname)).graph));
const met = new Set(compare(nora, elias).bridges.filter((b) => b.kind === 'same' && b.by !== 'tag').flatMap((b) => ['a' + b.a, 'b' + b.b]));
const titles = (g, side) => g.notes.filter((n) => n.id !== g.home && !met.has(side + n.id)).map((n) => n.title);
const truth = new Set(SAME_SUBJECT.map((p) => p.join('\n')));
const list = readFileSync(at('test/titles.txt'), 'utf8').trim().split('\n');

const score = (x, y) => similarity(importantWords(x), importantWords(y)).score;
const pairs = titles(nora, 'a').flatMap((x) => titles(elias, 'b').map((y) => ({ x, y, s: score(x, y), right: truth.has(x + '\n' + y) }))).filter((p) => p.s || p.right);
const alone = list.flatMap((x, i) => list.slice(i + 1).map((y) => ({ x, y, s: score(x, y) }))).filter((p) => p.s);
console.log(`Demo: ${titles(nora, 'a').length} x ${titles(elias, 'b').length} titles, ${truth.size} pairs about the same subject. Other set: ${list.length} titles.\n`);
console.log('from   found  right  wrong  missed   wrong in the other set');
for (const from of [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 1]) {
  const found = pairs.filter((p) => p.s >= from), right = found.filter((p) => p.right).length;
  console.log(`${from.toFixed(1)}${from === SIMILAR_FROM ? ' *' : '  '} ${[found.length, right, found.length - right, truth.size - right].map((n) => String(n).padStart(6)).join(' ')}   ${String(alone.filter((p) => p.s >= from).length).padStart(6)}`);
}
if (process.argv.includes('--list')) {
  for (const p of pairs.sort((a, b) => b.s - a.s)) console.log(p.s.toFixed(2), p.right ? 'right' : 'WRONG', `${p.x} | ${p.y}`);
  for (const p of alone.sort((a, b) => b.s - a.s)) console.log(p.s.toFixed(2), 'other', `${p.x} | ${p.y}`);
}
