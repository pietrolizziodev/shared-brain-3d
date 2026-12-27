import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare, importantWords, similarity } from '../web/js/compare.js';
import { buildPair } from '../web/js/pair.js';
import { demo } from '../tools/build-demo.mjs';
import { SAME_SUBJECT } from './subjects.mjs';

/** A person with these notes. A note is a title, or a title with aliases, tags and folder. */
const person = (...notes) => ({ name: 'P', notes: notes.map((n, i) => ({ id: String(i), ...(typeof n === 'string' ? { title: n } : n) })) });
/** Every bridge in one line: "kind by: title of one | title of the other". */
function bridges(one, two) {
  const title = (g, b, side) => (b.by === 'tag' ? '#' + b[side] : g.notes.find((n) => n.id === b[side]).title);
  return compare(one, two).bridges.map((b) => `${b.kind} ${b.by}: ${title(one, b, 'a')} | ${title(two, b, 'b')}`);
}
const between = (a, b) => bridges(person(a), person(b));

test('same title, whatever the case, the accents and the spaces', () => {
  assert.deepEqual(between('Battery pack', 'battery  PACK'), ['same title: Battery pack | battery  PACK']);
  assert.deepEqual(between('Café bike', 'Cafe Bike'), ['same title: Café bike | Cafe Bike']);
  assert.deepEqual(between('Perché no'.normalize('NFD'), 'perche no').length, 1);
});

test('an alias counts as a title, on either side or on both', () => {
  assert.deepEqual(between({ title: 'Harbour Bakery' }, { title: 'HB pilot', aliases: ['harbour bakery'] }), ['same alias: Harbour Bakery | HB pilot']);
  assert.deepEqual(between({ title: 'One', aliases: ['Client X'] }, { title: 'Two', aliases: ['client x'] }), ['same alias: One | Two']);
  const [b] = compare(person('Harbour Bakery'), person({ title: 'HB pilot', aliases: ['Harbour Bakery'] })).bridges;
  assert.equal(b.because, 'Same name: “Harbour Bakery” is an alias');
});

test('the same tag is a bridge between the tags, not between all their notes', () => {
  const one = person({ title: 'Frame', tags: ['Safety', 'bike'] }, { title: 'Bell', tags: ['Safety'] }), two = person({ title: 'Oven', tags: ['safety'] });
  assert.deepEqual(bridges(one, two), ['same tag: #Safety | #safety']);
  assert.deepEqual(compare(one, two).onlyA, ['0', '1'], 'a shared tag does not mean a shared note');
});

test('similar titles share most of the important words, in any order', () => {
  assert.deepEqual(between('Fleet service contract', 'Service contract for fleets'), ['similar words: Fleet service contract | Service contract for fleets']);
  assert.deepEqual(between('Second life for batteries', 'Battery second life'), ['similar words: Second life for batteries | Battery second life']);
  assert.deepEqual(between('Procedura per i resi', 'La procedura dei resi'), ['similar words: Procedura per i resi | La procedura dei resi'], 'Italian small words');
  const [b] = compare(person('Box latch redesign'), person('Box latch redesign parts')).bridges;
  assert.equal(b.because, 'Similar titles: 3 of 4 important words are the same (box, latch, redesign)');
  assert.equal(b.score, 0.75);
});

test('false friends get no bridge', () => {
  for (const [a, b] of [
    ['Battery pack', 'Battery supplier'], // one word in common is a theme, not a subject
    ['Heron', 'Heron Long'], ['Winter range', 'Winter tyres'], ['Weekly product review', 'Weekly quality review'],
    ['Roadmap 2026', 'Roadmap 2027'], ['Budget 2026 draft', 'Budget 2027'], // another year is another thing
    ['The plan for the van', 'The plan for the box'], ['How we test', 'What we test'].map((t, i) => t + (i ? ' brakes' : '')),
    ['Brass', 'Bras'], ['Boxer', 'Boxes'],
  ]) assert.deepEqual(between(a, b), [], `${a} | ${b}`);
});

test('titles that everybody has say nothing, and home notes never count', () => {
  for (const t of ['Index', 'Inbox', 'Meeting notes', '2027-03-14', 'README', 'To the', 'Untitled', 'Appunti riunione']) assert.deepEqual(between(t, t), [], t);
  const one = { ...person('Fennmoor', 'Bell'), home: '0' }, two = { ...person('Fennmoor', 'Oven'), home: '0' };
  assert.deepEqual(compare(one, two), { bridges: [], onlyA: ['1'], onlyB: ['1'] });
});

test('several notes with one name get a bridge each, not one per pair', () => {
  const one = person(...'abcde'.split('').map((folder) => ({ title: 'Overview Alpha', folder }))), two = person(...'xyz'.split('').map((folder) => ({ title: 'Overview Alpha', folder })));
  const { bridges: found, onlyA, onlyB } = compare(one, two);
  assert.equal(found.length, 5);
  assert.deepEqual([onlyA, onlyB], [[], []]);
});

test('a note with an equal counterpart does not look for similar ones', () => {
  assert.deepEqual(bridges(person('Brake test plan'), person('Brake test plan', 'Brake test plan 2')), ['same title: Brake test plan | Brake test plan', 'similar words: Brake test plan | Brake test plan 2']);
  assert.deepEqual(bridges(person('Brake test plan', 'Brake test'), person('Brake test plan')), ['same title: Brake test plan | Brake test plan', 'similar words: Brake test | Brake test plan']);
  assert.deepEqual(bridges(person('Brake test plan', 'Brake test'), person('Brake test plan', 'brake test')).length, 2);
});

test('comparing is symmetric', async () => {
  const [one, two] = (await demo()).brains, turned = (b) => `${b.kind} ${b.by} ${b.b} ${b.a}`;
  const there = compare(one, two), back = compare(two, one);
  assert.deepEqual(there.bridges.map((b) => `${b.kind} ${b.by} ${b.a} ${b.b}`).sort(), back.bridges.map(turned).sort());
  assert.deepEqual([there.onlyA, there.onlyB], [back.onlyB, back.onlyA]);
});

test('words: plurals and small words do not count, numbers do', () => {
  assert.deepEqual(importantWords('The boxes of the batteries and 2 bikes'), ['box', 'battery', '2', 'bike']);
  assert.deepEqual(importantWords('Glass, bus and gas'), ['glass', 'bus', 'gas']);
  assert.equal(similarity(['a1'], ['a1']).score, 1);
  assert.equal(similarity([], []).score, 0);
});

test('on the demo, 9 of the 10 dashed bridges are right', async () => {
  const [one, two] = (await demo()).brains, title = (g, id) => g.notes.find((n) => n.id === id).title;
  const found = compare(one, two).bridges.filter((b) => b.kind === 'similar').map((b) => [title(one, b.a), title(two, b.b)].join(' | '));
  const right = new Set(SAME_SUBJECT.map((p) => p.join(' | ')));
  assert.equal(found.length, 10);
  assert.deepEqual(found.filter((f) => !right.has(f)), ['Small box | Small parts box']);
});

test('the lists follow the bridges that are switched on', async () => {
  const pair = buildPair(await demo()), sizes = () => { const { common, only } = pair.lists(); return [common.length, only[0].length, only[1].length]; };
  assert.deepEqual(sizes(), [38, 56, 55]);
  pair.bridges.filter((b) => b.kind === 'similar').forEach((b) => { b.visible = false; });
  assert.deepEqual(sizes(), [28, 66, 65]);
});

test('two people with the same name stay apart; a file without two people is refused', () => {
  assert.deepEqual(buildPair({ brains: [person('A'), person('B')] }).names, ['P (1)', 'P (2)']);
  for (const bad of [null, {}, { brains: [person('A')] }, { brains: [person('A'), { notes: [] }] }]) assert.throws(() => buildPair(bad), /Invalid|non-empty/);
});

test('zero bridges, and one note against 500', () => {
  assert.equal(buildPair({ brains: [person('Moss'), person('Tide')] }).bridges.length, 0);
  const many = person(...Array.from({ length: 500 }, (_, i) => `Subject ${i}`)), pair = buildPair({ brains: [person('subject 77'), many] });
  assert.equal(pair.bridges.length, 1);
  assert.deepEqual(pair.lists().only.map((l) => l.length), [0, 499]);
});
