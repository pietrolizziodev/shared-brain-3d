// Scenes borrowed from networks, biology and chemistry. See ../builder.js.
import { TAU, PI, mul, sub, fibonacci, rgb } from '../math.js';
import { colorOf } from '../graph.js';
import { LINK_RGB } from '../builder.js';

// Notes are split over two layers or rings: half the folders in each.
const firstHalf = (n) => n.sectorOr % 4 === 0 || n.sectorOr % 4 === 3 || n.sectorOr < 0;

const layers = {
  id: 'layers', name: 'Neural layers',
  hint: 'Five layers, left to right: tags, folders, two of notes, and the notes not written yet. Every flash travels along a link.',
  cam: { pit: -0.18, yaw: 0.55, ns: 2, near: 0.85 },
  build({ nodes, edges, P, put, R, ga, QN, perLink, step, density }) {
    const columns = [[], [], [], [], []];
    nodes.forEach((n) => columns[n.tier === 2 ? 0 : n.tier === 0 ? 1 : n.tier === 3 ? 4 : firstHalf(n) ? 2 : 3].push(n));
    columns.forEach((column, ci) => {
      const x = (ci - 2) * 380, gap = step(62, 392, Math.sqrt(column.length));
      column.forEach((n, j) => { const r = gap * Math.sqrt(j + 0.3), t = j * 2.4; put(n, [x, Math.cos(t) * r, Math.sin(t) * r]); });
      for (let u = -10; u <= 10; u++) for (let v = -10; v <= 10; v++) {
        if (density < 1 && (u + v) % 2) continue;
        P([x, u * 32, v * 32], [0.4, 0.55, 0.95], u % 5 === 0 || v % 5 === 0 ? 0.22 : 0.09, 2.2);
      }
      for (let i = 0; i < QN(520); i++) { const t = R() * TAU; P([x, Math.cos(t) * 345, Math.sin(t) * 345], [0.45, 0.6, 1], 0.3, 2); }
    });
    edges.forEach((e) => {
      let pa = e.a.slot.p, pb = e.b.slot.p;
      if (pa[0] > pb[0]) [pa, pb] = [pb, pa];
      const d = sub(pb, pa);
      for (let i = 0; i < QN(34 * perLink); i++) P([d[0] + ga() * 5, d[1] + ga() * 5, d[2] + ga() * 5], LINK_RGB[e.kind], 0.55, 2.6, { c: pa, pu: -(0.14 + R() * 0.12) });
    });
  },
};

const spine = {
  id: 'spine', name: 'Spine',
  hint: 'A spine of light with four counter-rotating rings: tags, two rings of notes, and the notes not written yet.',
  cam: { pit: -0.28, yaw: 0.4, ns: 2, near: 1.1 },
  build({ nodes, S, P, put, R, rs, ga, QN }) {
    const RINGS = [[390, 430, 0.06], [130, 360, -0.08], [-130, 360, 0.08], [-390, 480, -0.06]]; // height, radius, spin
    const members = [[], [], [], []];
    nodes.forEach((n) => {
      if (n.kind === 'root') return put(n, [0, 660, 0]);
      if (n.home) return put(n, [0, 0, 0]);
      const g = firstHalf(n) ? 1 : 2;
      if (n.tier === 0) { const t = (n.sectorOr * TAU) / S; return put(n, [Math.cos(t) * 150, RINGS[g][0], Math.sin(t) * 150], { w: RINGS[g][2] }); }
      members[n.tier === 2 ? 0 : n.tier === 3 ? 3 : g].push(n);
    });
    for (let i = 0; i < QN(2800); i++) P([ga() * 7, rs() * 640, ga() * 7], [1, 0.72, 0.42], 0.3, 2.4);
    for (let i = 0; i < QN(1000); i++) P([ga() * 5, (i % 2 ? 1 : -1) * 640, ga() * 5], [1, 0.9, 0.7], 0.6, 2.6, { pu: -(0.25 + R() * 0.12) });
    RINGS.forEach(([y, radius, w], gi) => {
      for (let i = 0; i < QN(950); i++) { const t = R() * TAU; P([Math.cos(t) * radius, y + ga() * 2, Math.sin(t) * radius], [0.5, 0.62, 0.9], 0.2, 2, { w }); }
      const ring = members[gi], rows = Math.ceil(ring.length / 80); // full rings widen into rows
      ring.forEach((n, i) => {
        const r = radius + (i % rows) * 24, t = (i / ring.length) * TAU, x = Math.cos(t) * r, z = Math.sin(t) * r, k = rgb(colorOf(n));
        put(n, [x, y, z], { w });
        for (let q = 0; q < QN(38 / rows); q++) P([x + ga() * 4, ga() * 4, z + ga() * 4], k, 0.45, 2.4, { c: [0, y, 0], w, pu: -(0.2 + R() * 0.12) });
      });
    });
  },
};

const cells = {
  id: 'cells', name: 'Cells',
  hint: 'Each folder is a cell with a breathing membrane. Notes float inside, notes not written yet press from outside.',
  cam: { pit: -0.2, yaw: 0.6, ns: 1.9 },
  build({ nodes, S, P, put, R, rs, ga, sph, QN, dirs, perLink }) {
    nodes.forEach((n) => { if (n.kind === 'root') put(n, [0, 0, 0]); else if (n.home) put(n, [0, 70, 0]); });
    for (let i = 0; i < QN(1400); i++) P(mul(sph(), 112 + ga() * 2), [0.9, 0.75, 0.5], 0.18, 2.4, { pu: 0.03, pf: 0.8, w: 0.05 });
    const distance = S <= 4 ? 520 : 520 * Math.sqrt(S / 4) * 1.05;
    for (let fi = 0; fi < S; fi++) {
      const members = nodes.filter((n) => n.sectorOr === fi), m = members.length;
      const radius = m <= 36 ? 150 + m * 7 : Math.min(425, 402 + (m - 36) * 0.5);
      const o = { c: mul(dirs[fi], distance), pu: 0.035, pf: 0.8, ph: fi * 0.25 };
      members.forEach((n) => {
        const rel = n.tier === 0 ? [0, 0, 0] : mul(fibonacci(n.k, n.kn), radius * (n.tier === 1 ? 0.5 : n.tier === 2 ? 0.82 : 1.1));
        put(n, rel, o);
        if (n.tier === 1) n.edges.forEach((e) => { for (let i = 0; i < QN(14 * perLink); i++) P([rel[0] + ga() * 22, rel[1] + ga() * 22, rel[2] + ga() * 22], e.kind === 'link' || e.kind === 'folder' ? [0.85, 0.72, 0.55] : LINK_RGB[e.kind], 0.3, 2.4, o); });
      });
      for (let i = 0; i < QN(3800); i++) P(mul(sph(), radius * 1.03 + ga() * 2), [0.35, 0.8, 0.55], 0.2, 2.4, Object.assign({ w: 0.05 }, o));
      for (let i = 0; i < QN(520); i++) P(mul(sph(), Math.abs(ga()) * 26), [0.6, 0.95, 0.7], 0.3, 2.4, o);
    }
    for (let i = 0; i < QN(1500); i++) P([rs() * 1300, rs() * 1300, rs() * 1300], [0.5, 0.7, 0.6], 0.08, 3);
  },
};

const helix = {
  id: 'helix', name: 'Double helix',
  hint: 'Everything in line on two strands. Each folder takes a stretch, so links between folders cross the helix end to end.',
  cam: { pit: -0.1, yaw: 0.3, ns: 2 },
  build({ nodes, P, put, R, rs, ga, QN, step }) {
    const L = 1700, RH = 170, tz = 1.15, o = { w: 0.3, tz };
    const order = nodes.slice().sort((a, b) => a.sectorOr - b.sectorOr || a.tier - b.tier);
    const M = Math.max(2, Math.ceil(order.length / 2)), turn = step(0.55, 50, M - 1);
    order.forEach((n, i) => { const m = i >> 1, a = m * turn + (i % 2) * PI; put(n, [Math.cos(a) * RH, (m / (M - 1) - 0.5) * L, Math.sin(a) * RH], o); });
    for (let s = 0; s < 2; s++) for (let i = 0; i < QN(4400); i++) {
      const u = R() * 1.1 - 0.05, a = u * (M - 1) * turn + s * PI;
      P([Math.cos(a) * RH + ga() * 5, (u - 0.5) * L + ga() * 4, Math.sin(a) * RH + ga() * 5], s ? [0.45, 0.7, 1] : [1, 0.6, 0.4], 0.26, 2.4, o);
    }
    const rungs = Math.min(M * 2, 260);
    for (let m = 0; m < rungs; m++) {
      const u = m / (rungs - 1), a = u * (M - 1) * turn;
      for (let i = 0; i < QN(26); i++) { const q = rs(); P([Math.cos(a) * RH * q, (u - 0.5) * L, Math.sin(a) * RH * q], q < 0 ? [1, 0.75, 0.5] : [0.6, 0.8, 1], 0.2, 2, o); }
    }
    for (let i = 0; i < QN(1500); i++) { const t = R() * TAU, r = 300 + R() * 500; P([Math.cos(t) * r, rs() * 900, Math.sin(t) * r], [0.5, 0.65, 0.9], 0.08, 3, { tz }); }
  },
};

const atom = {
  id: 'atom', name: 'Atom',
  hint: 'Folders form the nucleus. Notes run on tilted orbits, one per folder; tags and notes not written yet on wider shells.',
  cam: { pit: -0.25, yaw: 0.5, ns: 1.7 },
  build({ nodes, S, P, put, R, ga, sph, QN, dirs }) {
    const inner = [[0.3, 0.2], [1.2, 0.5], [-0.7, 1], [0.2, -1.1], [0.75, -0.5], [-1.2, 0.15], [1.5, -0.9], [-0.25, -0.6]].slice(0, Math.max(4, S));
    const outer = [[0.9, 0.3], [-0.6, -0.7]];
    for (let i = 0; i < QN(1500); i++) P(mul(sph(), Math.abs(ga()) * 60), i % 2 ? [1, 0.55, 0.4] : [0.55, 0.7, 1], 0.3, 2.6, { w: 0.4 });
    const orbit = (r, tx, tz, w) => { for (let i = 0; i < QN(720); i++) { const t = R() * TAU; P([Math.cos(t) * r, ga() * 1.5, Math.sin(t) * r], [0.5, 0.65, 1], 0.22, 2, { tx, tz, w }); } };
    inner.forEach((o) => orbit(330, o[0], o[1], 0.45));
    outer.forEach((o) => orbit(500, o[0], o[1], -0.3));
    orbit(660, 0.15, 0, 0.2);
    [330, 500, 660].forEach((r) => { for (let i = 0; i < QN(1800); i++) P(mul(sph(), r + ga() * 26), [0.4, 0.5, 0.9], 0.06, 4); });
    nodes.forEach((n) => {
      if (n.kind === 'root') return put(n, [0, 0, 0]);
      if (n.home) return put(n, [0, 34, 0]);
      if (n.tier === 0) return put(n, mul(dirs[n.sectorOr], 46));
      let r, t, o;
      if (n.tier === 1) { r = 330; t = (n.k / n.kn) * TAU; o = { tx: inner[n.sectorOr][0], tz: inner[n.sectorOr][1], w: 0.45 }; }
      else if (n.tier === 2) { r = 500; t = (n.ci / n.cn) * TAU; const q = outer[n.ci % 2]; o = { tx: q[0], tz: q[1], w: -0.3 }; }
      else { r = 660; t = (n.ci / n.cn) * TAU; o = { tx: 0.15, w: 0.2 }; }
      put(n, [Math.cos(t) * r, 0, Math.sin(t) * r], o);
    });
  },
};

export default [layers, spine, cells, helix, atom];
