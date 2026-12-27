// Flat scenes, seen from the front: dragging moves them instead of turning them.
// They fill the rectangle `box` whatever the number of notes, so more notes mean
// a finer drawing, not a wider one. `bend` gives the two control points of a link,
// and `out` in a slot the side of the node that its title goes to.
import { TAU, PI, clamp } from '../math.js';

const FLAT = PI / 2; // tilt that lays a ring drawn on the ground against the screen
const HUES = [[1, 0.55, 0.25], [0.3, 0.62, 1], [0.25, 0.8, 0.5], [0.85, 0.42, 0.85], [0.95, 0.8, 0.3], [0.3, 0.82, 0.85], [1, 0.42, 0.45], [0.65, 0.55, 1]];
const PALE = [0.75, 0.75, 0.8], TAG = [0.56, 0.7, 0.92], WAITING = [1, 0.55, 0.2];

const isTop = (n) => n.kind === 'root' || (n.kind === 'note' && n.sector < 0);
/** Sorts nodes by where their neighbours are, so links cross less. */
function nearNeighbours(list, axis) {
  const at = new Map(list.map((n) => {
    const near = n.edges.map((e) => (e.a === n ? e.b : e.a)).filter((o) => o.slot);
    return [n, near.length ? near.reduce((sum, o) => sum + o.slot.p[axis], 0) / near.length : 0];
  }));
  list.sort((a, b) => at.get(a) - at.get(b));
  return at;
}

const columns = {
  id: 'columns', name: 'Columns',
  hint: 'From left to right: tags, folders, notes in folder order, and the notes not written yet. Every curve is a link.',
  cam: { flat: true, ns: 1.6, gain: 2.2, halo: 3.6, links: 0.8 },
  bend({ world: a }, { world: b }) {
    const dx = b[0] - a[0];
    if (Math.abs(dx) < 1) { const bow = a[0] - 30 - Math.min(90, Math.abs(b[1] - a[1]) * 0.2); return [[bow, a[1], 0], [bow, b[1], 0]]; }
    return [[a[0] + dx * 0.5, a[1], 0], [b[0] - dx * 0.5, b[1], 0]];
  },
  build({ nodes, P, put, R, QN, box: [W, H] }) {
    const stage = (test) => nodes.filter(test);
    const tags = stage((n) => n.tier === 2), folders = stage((n) => n.tier === 0 || n.home), missing = stage((n) => n.tier === 3);
    const notes = stage((n) => n.tier === 1 && !n.home).sort((a, b) => a.sector - b.sector);
    const stages = [tags, folders, notes, missing].filter((s) => s.length), GAP = 0.2;
    const share = (s) => (s === notes ? 1 : 0.68); // the notes get most of the room: their titles are the longest
    // The fewest rows whose cells are still wide enough for a title next to its dot.
    let rows = 5, wide;
    do { rows++; wide = stages.reduce((sum, s) => sum + Math.ceil(s.length / rows) * share(s), GAP * (stages.length - 1)); } while (W / wide / (H / rows) < 7.5);
    const w = Math.min(W / wide, 420), h = Math.min(H / rows, 46);
    let x = (-wide * w) / 2;
    const frames = stages.map((s) => {
      const across = Math.ceil(s.length / rows), down = Math.min(rows, s.length), cell = w * share(s), frame = { s, x, across, down, cell };
      x += across * cell + GAP * w;
      return frame;
    });
    // Notes first: tags and missing notes then line up with the notes they belong to.
    for (const f of [...frames].sort((a, b) => (b.s === notes) - (a.s === notes) || (b.s === folders) - (a.s === folders))) {
      if (f.s === tags || f.s === missing) { nearNeighbours(f.s, 1); f.s.reverse(); } // from the top down
      f.s.forEach((n, i) => put(n, [f.x + Math.floor(i / rows) * f.cell + 12, (f.down / 2 - (i % rows) - 0.5) * h, 0], { room: f.cell - 24, max: h * 0.36 }));
      const x0 = f.x - w * 0.06, x1 = f.x + f.across * f.cell, y = (f.down * h) / 2 + 10;
      for (let i = 0; i < QN(((x1 - x0) + 2 * y) / 3); i++) {
        const side = R() * (x1 - x0 + 2 * y) < x1 - x0, end = R() < 0.5 ? -1 : 1;
        P(side ? [x0 + R() * (x1 - x0), end * y, 0] : [end < 0 ? x0 : x1, (R() * 2 - 1) * y, 0], [0.45, 0.6, 1], 0.3, 3);
      }
    }
  },
};

const bus = {
  id: 'bus', name: 'Bus lines',
  hint: 'Each folder is a line and each note a stop. Curves between the lines are the changes: where a note links to another folder.',
  cam: { flat: true, ns: 1.6, gain: 2.2, halo: 3.6, links: 0.6, tilt: -0.6 },
  bend({ world: a }, { world: b }, kind) {
    const dy = b[1] - a[1];
    if (kind === 'folder') return null; // the line itself says so
    if (Math.abs(dy) < 1) { const top = a[1] + 14 + Math.min(60, Math.abs(b[0] - a[0]) * 0.12); return [[a[0], top, 0], [b[0], top, 0]]; }
    return [[a[0], a[1] + dy * 0.5, 0], [b[0], b[1] - dy * 0.5, 0]];
  },
  build({ nodes, S, P, put, R, ga, QN, box: [full, H] }) {
    const W = full - 150; // the titles of the last stops lean out to the right
    const pick = (test) => nodes.filter(test);
    const lines = [
      { stops: pick((n) => n.tier === 3), color: WAITING, loose: true },
      { stops: pick(isTop), color: PALE },
      ...Array.from({ length: S }, (_, i) => ({ stops: pick((n) => n.sector === i && n.tier < 2).sort((a, b) => a.tier - b.tier), color: HUES[i % HUES.length] })),
      { stops: pick((n) => n.tier === 2), color: TAG, loose: true },
    ].filter((l) => l.stops.length);
    // A long line turns round and comes back below itself. `per` stops in a row leave room for slanted titles.
    let per = 9, rows, pitch;
    do { per++; rows = lines.reduce((sum, l) => sum + Math.ceil(l.stops.length / per), 0); pitch = H / (rows + 0.35 * (lines.length - 1)); } while (W / per > pitch * 0.75 && per < 400);
    pitch = Math.min(pitch, 150);
    const gap = Math.min(W / per, 110), left = -full / 2 + gap / 2;
    let y = ((rows + 0.35 * (lines.length - 1)) * pitch) / 2 - pitch * 0.75;
    for (const l of lines) { l.y = y; l.rows = Math.ceil(l.stops.length / per); y -= (l.rows + 0.35) * pitch; }
    for (const { stops, color, loose, y, rows } of [...lines].sort((a, b) => !!a.loose - !!b.loose)) {
      const at = loose && nearNeighbours(stops, 0), xs = stops.map((n, i) => (i % per) * gap);
      if (loose && rows === 1) { // near the stops they belong to, as long as there is room
        stops.forEach((n, i) => { xs[i] = Math.max(at.get(n) - left, i ? xs[i - 1] + gap * 0.8 : 0); });
        for (let i = stops.length - 1, max = W - gap; i >= 0; i--, max -= gap * 0.8) xs[i] = Math.min(xs[i], max);
      }
      for (let row = 0; row < rows; row++) {
        const level = y - row * pitch, first = row * per, count = Math.min(per, stops.length - first), back = row % 2;
        const place = (d) => (back ? (per - 1) * gap - d : d) + left;
        for (let i = 0; i < count; i++) put(stops[first + i], [place(xs[first + i]), level, 0], { max: gap * 0.36 });
        const from = row ? 0 : xs[first] - gap * 0.4, to = xs[first + count - 1] + (row < rows - 1 ? 0 : gap * 0.4), length = to - from;
        for (let i = 0; i < QN(length / 1.8); i++) P([place(from + R() * length), level + ga() * 1.2, 0], color, 0.32, 5);
        if (row < rows - 1) for (let i = 0; i < QN(pitch / 1.2); i++) { // the turn
          const t = R() * PI, side = back ? -1 : 1;
          P([place(to) + side * Math.sin(t) * gap * 0.45, level - pitch / 2 + (Math.cos(t) * pitch) / 2, 0], color, 0.32, 5);
        }
        const start = [place(from), level, 0], along = place(to) - place(from), buses = Math.max(1, Math.round(length / 700));
        for (let b = 0; b < buses; b++) { const ph = R(); for (let i = 0; i < 12; i++) P([along, ga() * 2, 0], [1, 1, 1], 0.7, 4.5, { c: start, pu: -80 / Math.max(80, length), ph: ph + (i * 1.6) / Math.max(80, length) }); }
      }
    }
  },
};

/**
 * Lays circles out like the seeds of a sunflower, the biggest in the middle.
 * Every circle has a radius `s`; sets `x`, `y` and returns the radius of the whole.
 */
export function sunflower(circles) {
  // A grid of squares as wide as the biggest circle: only the nine around a circle can touch it.
  const wide = 2 * Math.max(1, ...circles.map((c) => c.s)), grid = new Map();
  const square = (v) => Math.floor(v / wide), key = (x, y) => x * 65536 + y;
  const taken = (x, y, s) => {
    const X = square(x), Y = square(y);
    for (let i = X - 1; i <= X + 1; i++) for (let j = Y - 1; j <= Y + 1; j++) {
      if (grid.get(key(i, j))?.some((o) => Math.hypot(o.x - x, o.y - y) < o.s + s)) return true;
    }
    return false;
  };
  let area = 0, reach = 0;
  circles.forEach((c, i) => {
    const cos = Math.cos(i * 2.39996), sin = Math.sin(i * 2.39996);
    let r = i ? 1.05 * Math.sqrt(area + c.s * c.s * 0.5) : 0;
    while (taken(cos * r, sin * r, c.s)) r += c.s * 0.1;
    c.x = cos * r;
    c.y = sin * r;
    const k = key(square(c.x), square(c.y));
    if (grid.has(k)) grid.get(k).push(c); else grid.set(k, [c]);
    area += c.s * c.s;
    reach = Math.max(reach, r + c.s);
  });
  return reach;
}

/** Puts a few big circles next to each other, close to the centre of a W by H box. */
function arrange(circles, W, H, gap) {
  const placed = [];
  for (const c of [...circles].sort((a, b) => b.r - a.r)) {
    let best = placed.length ? null : { x: 0, y: 0, d: 0 };
    for (const p of placed) for (let i = 0; i < 90; i++) {
      const far = p.r + c.r + gap, x = p.x + Math.cos((i * TAU) / 90) * far, y = p.y + Math.sin((i * TAU) / 90) * far;
      const d = Math.max((Math.abs(x) + c.r) / W, (Math.abs(y) + c.r) / H) + 0.2 * Math.hypot(x / W, y / H);
      if ((!best || d < best.d) && placed.every((q) => Math.hypot(q.x - x, q.y - y) > q.r + c.r + gap - 0.1)) best = { x, y, d };
    }
    placed.push(Object.assign(c, best));
  }
  const edge = (axis, sign) => Math.max(...placed.map((c) => sign * c[axis] + c.r)), x = [edge('x', -1), edge('x', 1)], y = [edge('y', -1), edge('y', 1)];
  const k = Math.min(W / (x[0] + x[1]), H / (y[0] + y[1]));
  for (const c of placed) { c.x = (c.x - (x[1] - x[0]) / 2) * k; c.y = (c.y - (y[1] - y[0]) / 2) * k; }
  return k;
}

const bubbles = {
  id: 'bubbles', name: 'Bubbles',
  hint: 'Each folder is a bubble and each note a disc, larger the more it is linked; the paler bubble holds the tags. Come closer to read the titles, or pick a list above.',
  cam: { flat: true, ns: 1.7, gain: 2.2, halo: 2.4, quiet: true, centred: true },
  bend({ world: a }, { world: b }) {
    const x = (b[0] - a[0]) * 0.12, y = (b[1] - a[1]) * 0.12; // a slight arc, to part links that run together
    return [[a[0] + x * 3 - y, a[1] + y * 3 + x, 0], [b[0] - x * 3 - y, b[1] - y * 3 + x, 0]];
  },
  build({ nodes, S, P, put, R, QN, box: [W, H] }) {
    const size = (n) => (n.kind === 'root' ? 26 : (n.kind === 'tag' ? 5 : 9) + 5 * Math.sqrt(n.degree));
    const group = (list, color, sector) => ({ color, sector, inside: list.map((n) => ({ n, s: size(n) + 5 })).sort((a, b) => b.s - a.s) });
    const groups = [
      group(nodes.filter(isTop), PALE, -1),
      ...Array.from({ length: S }, (_, i) => group(nodes.filter((n) => n.sector === i && n.tier === 1), HUES[i % HUES.length], i)),
      group(nodes.filter((n) => n.tier === 2), TAG, null),
    ].filter((g) => g.inside.length);
    for (const g of groups) g.r = sunflower(g.inside) + 16;
    const k = Math.min(1.9, arrange(groups, W, H, 46)), ring = { tx: FLAT };
    for (const g of groups) {
      const c = [g.x, g.y, 0], radius = g.r * k, folder = nodes.find((n) => n.kind === 'folder' && n.sector === g.sector);
      if (folder) put(folder, [c[0], c[1] + radius, 0]);
      for (const { n, s, x, y } of g.inside) {
        const p = [c[0] + x * k, c[1] + y * k, 0], r = (s - 5) * k;
        put(n, p, { r });
        if (n.tier !== 1) continue;
        const around = n.edges.filter((e) => e.kind === 'tag' || e.kind === 'missing').slice(0, 12), from = n.h * TAU, w = n.h < 0.5 ? 0.25 : -0.25;
        around.forEach((e, i) => { const t = from + (i / around.length) * TAU; P([Math.cos(t) * (r + 4 * k), 0, Math.sin(t) * (r + 4 * k)], e.kind === 'tag' ? TAG : WAITING, 0.4, 4.2 * k, { ...ring, c: p, w }); });
      }
      const waiting = nodes.filter((n) => n.tier === 3 && n.sector === g.sector);
      waiting.forEach((n, i) => { const t = -PI / 2 + ((i + 0.5) / waiting.length - 0.5) * PI * 1.5; const out = [Math.cos(t), Math.sin(t)]; put(n, [c[0] + out[0] * radius, c[1] + out[1] * radius, 0], { out }); });
      for (let i = 0; i < QN(clamp(radius * 7, 300, 2600)); i++) { const t = R() * TAU, r = radius + (R() - 0.5) * 3; P([Math.cos(t) * r, 0, Math.sin(t) * r], g.color, 0.3, 3.4, { ...ring, c, w: 0.03 }); }
      for (let i = 0; i < QN(500); i++) { const t = R() * TAU, r = Math.sqrt(R()) * radius * 0.94; P([Math.cos(t) * r, -20, Math.sin(t) * r], g.color, 0.045, radius * 0.09 + 6, { ...ring, c }); }
    }
  },
};

export default [columns, bus, bubbles];
