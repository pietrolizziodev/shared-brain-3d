// Data layer: turns the JSON described in docs/FORMAT.md into the nodes and
// edges the scenes draw. No DOM and no WebGL here, so it also runs in Node.

export const MAX_SECTORS = 8; // folders with a place of their own; smaller ones share the last
export const MAX_TAGS = 48;
export const MAX_SHARED_TAGS = 100; // tags both people use come first and have a limit of their own
export const MAX_MISSING = 60;

export const KINDS = {
  root: { label: 'Person', size: 7 },
  folder: { label: 'Folders', size: 6 },
  note: { label: 'Notes', size: 4.2 },
  tag: { label: 'Tags', size: 2.8 },
  missing: { label: 'Not written yet', size: 2.8 },
};

// `weight` drives thickness and particle density, `rest` the spring length in the layout.
export const LINKS = {
  folder: { color: '#8a8072', weight: 0.6, rest: 75 },
  link: { color: '#f0a868', weight: 1, rest: 125 },
  tag: { color: '#8fb2ea', weight: 0.5, rest: 95 },
  missing: { color: '#ff453a', weight: 0.7, rest: 70 },
};

// One colour each, told apart also by people who do not see red and green, and a third
// one for what they share.
export const PEOPLE = ['#ffa24d', '#4da6ff'];
export const COMMON = '#b4ffd8';
const blend = (hex, other, t) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - t) + parseInt(other.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
/** Every shade in use, by person and kind: the bigger the thing, the paler. */
export const SHADES = PEOPLE.map((c) => ({ root: blend(c, '#ffffff', 0.7), folder: blend(c, '#ffffff', 0.45), note: c, tag: blend(c, '#6f6f86', 0.45), missing: blend(c, '#ffffff', 0.15) }));
export const colorOf = (n) => SHADES[n.brain || 0][n.kind];

/** Lower case, without accents: "Caffè" and "caffe" are found by the same search. */
export const fold = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function check(data) {
  const fail = (why) => { throw new Error(`Invalid graph file: ${why}. See docs/FORMAT.md.`); };
  if (!data || typeof data !== 'object') fail('expected a JSON object');
  if (!Array.isArray(data.notes) || !data.notes.length) fail('"notes" must be a non-empty array');
  if (data.links !== undefined && !Array.isArray(data.links)) fail('"links" must be an array');
  if (data.missing !== undefined && !Array.isArray(data.missing)) fail('"missing" must be an array');
  const ids = new Set();
  data.notes.forEach((n, i) => {
    if (!n || typeof n.id !== 'string' || !n.id) fail(`note ${i} needs an "id", as text in quotes`);
    if (typeof n.title !== 'string' || !n.title) fail(`note "${n.id}" needs a "title", as text in quotes`);
    if (ids.has(n.id)) fail(`the id "${n.id}" is used twice`);
    ids.add(n.id);
  });
  return ids;
}

/**
 * `brain` is 0 or 1, whose notes these are. `common` holds the tags the other person uses
 * too: they are on the map even if a single note has them.
 */
export function buildGraph(data, { brain = 0, common = new Set() } = {}) {
  const ids = check(data);
  const nodes = [], edges = [], byId = new Map();
  const node = (id, kind, label, sector, extra) => {
    const n = { id, kind, label: String(label), sector, brain, bridges: [], visible: true, world: [0, 0, 0], ...extra };
    n.search = fold(label);
    nodes.push(n);
    byId.set(id, n);
    return n;
  };
  const edge = (a, b, kind) => edges.push({ a: byId.get(a), b: byId.get(b), kind });

  // Folders: the biggest ones get a sector each, the rest share the last one.
  const sizes = new Map();
  data.notes.forEach((n) => { if (n.folder) sizes.set(n.folder, (sizes.get(n.folder) || 0) + 1); });
  const folders = [...sizes].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map((f) => f[0]);
  const own = folders.length > MAX_SECTORS ? folders.slice(0, MAX_SECTORS - 1) : folders;
  const shared = folders.length > own.length;
  const sectorOf = (f) => { const i = own.indexOf(f); return i >= 0 ? i : own.length; };

  const root = node('/', 'root', data.name || 'Vault', -1, {});
  const home = data.notes.find((n) => n.id === data.home);
  const addNote = (n, sector) => node('note:' + n.id, 'note', n.title, sector, {
    ref: n.id, folder: n.folder || '', path: n.path || '', excerpt: n.excerpt || '', url: n.url || '',
    tags: Array.isArray(n.tags) ? n.tags : [], home: n === home,
  });
  if (home) addNote(home, -1);
  own.forEach((f, i) => node('folder:' + f, 'folder', f, i, {}));
  if (shared) node('folder:*', 'folder', `${folders.length - own.length} smaller folders`, own.length, {});
  data.notes.forEach((n) => { if (n !== home) addNote(n, n.folder ? sectorOf(n.folder) : -1); });

  // A tag on a single note connects nothing, unless the other person uses it: then it is a bridge.
  const uses = new Map();
  data.notes.forEach((n) => new Set(Array.isArray(n.tags) ? n.tags : []).forEach((t) => uses.set(t, (uses.get(t) || []).concat(n.id))));
  const ranked = [...uses].filter((t) => t[1].length > 1 || common.has(t[0])).sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1));
  const tags = [...ranked.filter((t) => common.has(t[0])).slice(0, MAX_SHARED_TAGS), ...ranked.filter((t) => !common.has(t[0])).slice(0, MAX_TAGS)];
  tags.forEach(([t]) => node('tag:' + t, 'tag', '#' + t, -1, {}));

  const missing = (data.missing || [])
    .map((m) => ({ title: String(m.title), from: [...new Set(m.from || [])].filter((id) => ids.has(id)) }))
    .filter((m) => m.from.length).sort((a, b) => b.from.length - a.from.length).slice(0, MAX_MISSING);
  missing.forEach((m) => node('missing:' + m.title, 'missing', m.title, byId.get('note:' + m.from[0]).sector, {}));

  nodes.forEach((n) => { if (n.kind === 'folder') edge('/', n.id, 'folder'); });
  nodes.forEach((n) => {
    if (n.kind !== 'note') return;
    edge(n.home || !n.folder ? '/' : own.includes(n.folder) ? 'folder:' + n.folder : 'folder:*', n.id, 'folder');
  });
  const seen = new Set();
  let ignored = 0;
  (data.links || []).forEach((l) => {
    const key = l.from + '\n' + l.to;
    if (!ids.has(l.from) || !ids.has(l.to) || l.from === l.to) { ignored++; return; }
    if (seen.has(key)) return;
    seen.add(key);
    const back = seen.has(l.to + '\n' + l.from);
    if (back) edges.find((e) => e.kind === 'link' && e.a.ref === l.to && e.b.ref === l.from).both = true;
    else edge('note:' + l.from, 'note:' + l.to, 'link');
  });
  tags.forEach(([t, notes]) => notes.forEach((id) => edge('tag:' + t, 'note:' + id, 'tag')));
  missing.forEach((m) => m.from.forEach((id) => edge('missing:' + m.title, 'note:' + id, 'missing')));

  nodes.forEach((n) => { n.edges = []; });
  edges.forEach((e) => { e.a.edges.push(e); e.b.edges.push(e); });
  nodes.forEach((n) => { n.degree = n.edges.length; });

  return {
    name: root.label, brain, nodes, edges, byId, root, ignored,
    // A flat vault has no folders: its notes are dealt out over four sectors.
    sectors: own.length + (shared ? 1 : 0) || 4,
    counts: { notes: data.notes.length, links: seen.size, folders: folders.length, missing: (data.missing || []).length },
  };
}

export const other = (e, n) => (e.a === n ? e.b : e.a);

/** The other end of a bridge. */
export const across = (b, n) => (b.a === n ? b.b : b.a);

/** Hops from `start` to every node it can reach through visible nodes and bridges. */
export function hopsFrom(start) {
  const hops = new Map([[start, 0]]), queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const n = queue[i];
    const next = [...n.edges.map((e) => other(e, n)), ...n.bridges.filter((b) => b.visible).map((b) => across(b, n))];
    next.forEach((o) => {
      if (!hops.has(o) && o.visible) { hops.set(o, hops.get(n) + 1); queue.push(o); }
    });
  }
  return hops;
}

/** Ranked search: whole title, then prefix, then start of a word, then anywhere. */
export function searchNodes(nodes, text, limit = 8) {
  const q = fold(text).trim();
  if (!q) return { hits: [], total: 0 };
  const hits = [];
  nodes.forEach((n) => {
    if (!n.visible) return;
    const i = n.search.indexOf(q);
    if (i < 0) return;
    const wordStart = i > 0 && !/[\p{L}\p{N}]/u.test(n.search[i - 1]);
    hits.push({ n, rank: n.search === q ? 0 : i === 0 ? 1 : wordStart ? 2 : 3 });
  });
  hits.sort((a, b) => a.rank - b.rank || (b.n.kind === 'note') - (a.n.kind === 'note') || b.n.degree - a.n.degree);
  return { hits: hits.slice(0, limit).map((h) => h.n), total: hits.length };
}
