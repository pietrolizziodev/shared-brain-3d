// Works out the numbers every scene needs: which sector a node belongs to, its
// rank inside that sector, and a 3D force layout used by Galaxy and Cosmic web.
import { clamp, fibonacci, mul, seeded } from './math.js';
import { LINKS } from './graph.js';

const FOUR = [[-310, 50, -90], [310, -50, 110], [70, -270, -270], [-90, 290, 250]];

/** Where each sector sits in the force layout. Up to four use a hand-placed set. */
export function sectorCenters(count) {
  if (count === 1) return [[0, -90, 0]];
  if (count <= 4) return FOUR.slice(0, count);
  return Array.from({ length: count }, (_, i) => mul(fibonacci(i, count), 440));
}

const tierOf = (n) => (n.kind === 'root' || n.kind === 'folder' ? 0 : n.kind === 'note' ? 1 : n.kind === 'missing' ? 3 : 2);

/**
 * tier     0 root and folders, 1 notes, 2 tags, 3 missing notes
 * sectorOr the sector, or a stand-in for nodes that have none (-1 for root and home)
 * k / kn   rank and count within sector and tier;  j / jn  within the sector
 * ci / cn  rank and count within the tier;  h  a stable pseudo-random 0..1
 */
export function rank(graph) {
  const { nodes, sectors } = graph;
  const tiers = {}, cells = {}, perSector = {};
  nodes.forEach((n, i) => {
    n.tier = tierOf(n);
    n.ci = tiers[n.tier] = tiers[n.tier] || 0;
    tiers[n.tier]++;
    n.h = ((i * 2654435761) % 1000) / 1000;
    n.sectorOr = n.sector >= 0 ? n.sector : n.kind === 'root' || n.home ? -1 : n.ci % sectors;
  });
  nodes.forEach((n) => {
    n.cn = tiers[n.tier];
    const key = n.sectorOr + '|' + n.tier;
    n.k = cells[key] = cells[key] || 0;
    cells[key]++;
  });
  [0, 1, 2, 3].forEach((tier) => nodes.forEach((n) => {
    if (n.tier !== tier) return;
    n.j = perSector[n.sectorOr] = perSector[n.sectorOr] || 0;
    perSector[n.sectorOr]++;
  }));
  nodes.forEach((n) => { n.kn = cells[n.sectorOr + '|' + n.tier]; n.jn = perSector[n.sectorOr]; });
}

/** Repulsion between all pairs, springs on links, a pull towards the sector centre. */
export function forceLayout(graph) {
  const { nodes, edges } = graph;
  const centers = sectorCenters(graph.sectors), N = nodes.length;
  const random = seeded(7), rnd = () => random() - 0.5;
  const P = new Float64Array(N * 3), F = new Float64Array(N * 3), C = new Float64Array(N * 3);
  const fixed = nodes.map((n) => n.kind === 'folder' || n.kind === 'root');
  nodes.forEach((n, i) => {
    n.index = i;
    const c = centers[n.sector] || [0, 0, 0];
    for (let a = 0; a < 3; a++) { C[i * 3 + a] = c[a]; P[i * 3 + a] = fixed[i] ? c[a] : c[a] + rnd() * 160; }
  });
  // All pairs is quadratic: big vaults get fewer rounds so opening stays quick.
  const rounds = N <= 500 ? 280 : Math.max(50, Math.round(280 * (500 / N) ** 1.3));
  for (let s = 0; s < rounds; s++) {
    F.fill(0);
    for (let i = 0; i < N; i++) {
      const i3 = i * 3;
      for (let j = i + 1; j < N; j++) {
        const j3 = j * 3;
        let dx = P[i3] - P[j3], dy = P[i3 + 1] - P[j3 + 1], dz = P[i3 + 2] - P[j3 + 2];
        const d2 = dx * dx + dy * dy + dz * dz + 1, d = Math.sqrt(d2), f = Math.min(8, 2600 / d2);
        dx *= f / d; dy *= f / d; dz *= f / d;
        F[i3] += dx; F[i3 + 1] += dy; F[i3 + 2] += dz;
        F[j3] -= dx; F[j3 + 1] -= dy; F[j3 + 2] -= dz;
      }
    }
    edges.forEach((e) => {
      const a = e.a.index * 3, b = e.b.index * 3;
      const dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2];
      const d = Math.hypot(dx, dy, dz) || 1, f = ((d - LINKS[e.kind].rest) * 0.03) / d;
      F[a] += dx * f; F[a + 1] += dy * f; F[a + 2] += dz * f;
      F[b] -= dx * f; F[b + 1] -= dy * f; F[b + 2] -= dz * f;
    });
    for (let i = 0; i < N; i++) {
      if (fixed[i]) continue;
      for (let a = i * 3; a < i * 3 + 3; a++) {
        F[a] += (C[a] - P[a]) * 0.035;
        P[a] += clamp(F[a], -10, 10);
      }
    }
  }
  nodes.forEach((n, i) => { n.p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]; });
}
