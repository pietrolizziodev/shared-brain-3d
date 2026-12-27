import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildGraph } from '../web/js/graph.js';
import { rank, forceLayout } from '../web/js/layout.js';
import { boxFor, buildScene, buildSky, STRIDE } from '../web/js/builder.js';
import { DIAGRAMS, SCENES } from '../web/js/scenes/index.js';
import { seeded } from '../web/js/math.js';
import { sunflower } from '../web/js/scenes/diagrams.js';
import { fixture } from './fixture.mjs';

const reference = JSON.parse(readFileSync(new URL('./reference-geometry.json', import.meta.url)));

/** FNV-1a over the raw bytes: one flipped bit anywhere changes it. */
function fingerprint(array) {
  const bytes = new Uint8Array(array.buffer);
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193) >>> 0; }
  return array.length + ':' + h.toString(16);
}
const prepare = (data) => { const g = buildGraph(data); rank(g); forceLayout(g); return g; };

// The scenes come from second-brain-3d unchanged. One value was renewed: the rings of the
// spine are drawn in the colour of their notes, and here a note has the colour of its person.
test('all 13 scenes are the ones of second-brain-3d, bit for bit', () => {
  const graph = prepare(fixture()), options = { random: seeded(12345), density: 1 };
  assert.equal(fingerprint(buildSky(options)), reference.sky, 'sky');
  assert.equal(SCENES.length, 13);
  SCENES.forEach((scene, i) => {
    assert.equal(fingerprint(buildScene(scene, graph, options)), reference[scene.id], scene.id);
    // The original built its first scene twice, drawing from the same random stream.
    if (i === 0) buildScene(scene, graph, options);
  });
});

function vault(folders, notes, { home = true, tags = 30, missing = 20 } = {}) {
  const r = seeded(notes + folders), pick = () => 'n' + Math.floor(r() * notes);
  return {
    name: 'Generated', home: home ? 'n0' : undefined,
    notes: Array.from({ length: notes }, (_, i) => ({ id: 'n' + i, title: 'Note ' + i, folder: folders && i ? 'F' + (i % folders) : '', tags: ['t' + (i % tags)] })),
    links: Array.from({ length: notes * 2 }, () => ({ from: pick(), to: pick() })),
    missing: Array.from({ length: missing }, (_, i) => ({ title: 'M' + i, from: [pick()] })),
  };
}
const shapes = {
  'one note': vault(0, 1, { missing: 0 }), 'no folders': vault(0, 60), 'one folder': vault(1, 40, { home: false }),
  'two folders': vault(2, 40), 'eight folders': vault(8, 300), '30 folders': vault(30, 600),
};
for (const [name, data] of Object.entries(shapes)) {
  test(`every scene holds together with ${name}`, () => {
    const graph = prepare(data);
    for (const scene of SCENES) {
      graph.nodes.forEach((n) => { n.slot = null; });
      const buffer = buildScene(scene, graph, { random: seeded(1), density: 0.5 });
      assert.equal(buffer.length % STRIDE, 0);
      assert.ok(buffer.every(Number.isFinite), `${scene.id}: particle with NaN`);
      assert.ok(buffer.length / STRIDE < 90000, `${scene.id}: ${buffer.length / STRIDE} particles`);
      for (const n of graph.nodes) {
        assert.ok(n.slot, `${scene.id}: ${n.id} has no place`);
        assert.ok([...n.slot.p, ...n.slot.c].every(Number.isFinite), `${scene.id}: ${n.id} at NaN`);
        assert.ok(Math.hypot(...n.slot.p) < 3000, `${scene.id}: ${n.id} is ${Math.round(Math.hypot(...n.slot.p))} units away`);
      }
    }
  });
}

const crowd = { ...shapes, '2,000 notes in one folder': vault(1, 2000), '2,000 notes in nine folders': vault(9, 2000) };
for (const [name, data] of Object.entries(crowd)) for (const portrait of [false, true]) {
  test(`every diagram fits its ${portrait ? 'tall' : 'wide'} box, nothing on top of anything, with ${name}`, () => {
    const graph = buildGraph(data), [w, h] = boxFor(portrait);
    rank(graph);
    for (const scene of DIAGRAMS) {
      graph.nodes.forEach((n) => { n.slot = null; });
      const buffer = buildScene(scene, graph, { random: seeded(1), density: 0.5, portrait });
      assert.ok(buffer.every(Number.isFinite), `${scene.id}: particle with NaN`);
      assert.ok(buffer.length / STRIDE < 60000, `${scene.id}: ${buffer.length / STRIDE} particles`);
      const spots = new Set();
      for (const n of graph.nodes) {
        assert.ok(n.slot && n.slot.p.every(Number.isFinite), `${scene.id}: ${n.id} has no place`);
        const [x, y, z] = n.slot.p;
        assert.ok(Math.abs(x) <= w / 2 + 1 && Math.abs(y) <= h / 2 + 1 && z === 0, `${scene.id}: ${n.id} at ${n.slot.p}`);
        const spot = `${x.toFixed(1)} ${y.toFixed(1)}`;
        assert.ok(!spots.has(spot), `${scene.id}: ${n.id} sits on another node`);
        spots.add(spot);
        n.world = n.slot.p;
      }
      for (const e of graph.edges) for (const p of scene.bend(e.a, e.b, e.kind) || []) assert.ok(p.every(Number.isFinite), `${scene.id}: link with NaN`);
    }
  });
}

test('columns read in order: tags, folders, notes, missing notes', () => {
  const graph = buildGraph(fixture());
  rank(graph);
  buildScene(DIAGRAMS.find((d) => d.id === 'columns'), graph, { random: seeded(1) });
  const x = (test) => graph.nodes.filter(test).map((n) => n.slot.p[0]), kind = (k) => x((n) => n.kind === k);
  assert.ok(Math.max(...kind('tag')) < Math.min(...kind('folder')));
  assert.ok(Math.max(...kind('folder')) < Math.min(...x((n) => n.kind === 'note' && !n.home)));
  assert.ok(Math.max(...kind('note')) < Math.min(...kind('missing')));
});

test('bus lines keep each folder on lines of its own', () => {
  const graph = buildGraph(vault(5, 400));
  rank(graph);
  buildScene(DIAGRAMS.find((d) => d.id === 'bus'), graph, { random: seeded(1) });
  const owner = new Map();
  graph.nodes.forEach((n) => {
    const y = n.slot.p[1].toFixed(1), line = n.tier > 1 ? n.kind : n.sector;
    assert.equal(owner.get(y) ?? line, line, `${n.id} shares a line`);
    owner.set(y, line);
  });
});

test('discs inside a bubble never overlap', () => {
  const random = seeded(3), discs = Array.from({ length: 900 }, () => ({ s: 6 + random() * 30 })).sort((a, b) => b.s - a.s);
  const reach = sunflower(discs);
  discs.forEach((a, i) => {
    assert.ok(Math.hypot(a.x, a.y) + a.s <= reach + 1e-6);
    for (const b of discs.slice(0, i)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= a.s + b.s - 1e-6, `disc ${i}`);
  });
});
