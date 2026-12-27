// Two people's notes as one thing to draw: a graph each, and the bridges between them.
import { buildGraph } from './graph.js';
import { compare, only } from './compare.js';

/** Letter that says whose node a key belongs to, as in "a:note:Product/Heron". */
const SIDE = ['a', 'b'];

/** `data` is the file described in docs/FORMAT.md: `{ brains: [graph, graph] }`. */
export function buildPair(data) {
  if (!data || !Array.isArray(data.brains) || data.brains.length !== 2) throw new Error('Invalid map file: "brains" must hold the notes of two people. See docs/FORMAT.md.');
  // Checked before comparing, so a broken file is refused with a reason.
  data.brains.forEach((b) => buildGraph(b));
  const { bridges: found } = compare(...data.brains), tags = found.filter((b) => b.by === 'tag');
  const graphs = data.brains.map((b, i) => buildGraph(b, { brain: i, common: new Set(tags.map((t) => t[SIDE[i]])) }));
  if (graphs[0].name === graphs[1].name) graphs.forEach((g, i) => { g.name = g.root.label = `${g.name} (${i + 1})`; });

  const byKey = new Map(), nodes = graphs.flatMap((g) => g.nodes);
  nodes.forEach((n) => { n.key = SIDE[n.brain] + ':' + n.id; byKey.set(n.key, n); });
  const bridges = found.map(({ a, b, ...rest }) => {
    const id = rest.by === 'tag' ? 'tag:' : 'note:';
    return { ...rest, a: graphs[0].byId.get(id + a), b: graphs[1].byId.get(id + b), visible: true };
  }).filter((b) => b.a && b.b);
  bridges.forEach((b) => { b.a.bridges.push(b); b.b.bridges.push(b); });

  const pair = {
    names: graphs.map((g) => g.name), graphs, nodes, edges: graphs.flatMap((g) => g.edges), bridges, byKey,
    /** What the three lists show, given the bridges that are switched on. */
    lists() {
      const on = bridges.filter((b) => b.visible), rest = only(...data.brains, on.map((b) => ({ by: b.by, a: b.a.ref, b: b.b.ref })));
      return { common: on, only: [rest.onlyA, rest.onlyB].map((ids, i) => ids.map((id) => graphs[i].byId.get('note:' + id))) };
    },
  };
  return pair;
}
