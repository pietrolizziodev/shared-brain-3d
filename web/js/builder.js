// The toolbox handed to every scene. A scene places the nodes with `put` and
// fills the space around them with particles through `P`. It never touches the
// DOM or WebGL: the result is a flat array, ready to become a vertex buffer.
import { TAU, normalize, fibonacci, mul, rgb } from './math.js';
import { LINKS } from './graph.js';
import { sectorCenters } from './layout.js';

/** Floats per particle: position 3, centre 3, tilt 2, colour+alpha 4, size 1, motion 4. */
export const STRIDE = 17;
export const LINK_RGB = Object.fromEntries(Object.entries(LINKS).map(([k, v]) => [k, rgb(v.color)]));

const CROWDED = 16; // notes that fit side by side in one sector
const NONE = {}, ORIGIN = [0, 0, 0];
const TETRA = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map(normalize);

/** Room for one person in the flat scenes. Two fit side by side on a desktop, one above the other on a phone. */
export const boxFor = (portrait) => (portrait ? [1150, 880] : [980, 1200]);

export function createBuilder(graph, { random: R, density = 1, portrait = false }) {
  const out = [];
  const { nodes, edges, sectors: S } = graph;
  const rs = () => R() * 2 - 1;

  /**
   * One particle. Options describe motion, evaluated on the GPU from time alone:
   *   c centre, tx/tz tilt, w spin speed, ph phase,
   *   pu > 0 breathing amount (pf = speed), pu < 0 flows from c to p at that speed
   */
  function P(p, color, alpha, size, o) {
    o = o || NONE;
    const c = o.c || ORIGIN;
    out.push(p[0], p[1], p[2], c[0], c[1], c[2], o.tx || 0, o.tz || 0, color[0], color[1], color[2], alpha, size,
      o.w || 0, o.ph == null ? R() : o.ph, o.pu || 0, o.pf || 0);
  }

  return {
    out, nodes, edges, S, P, R, rs, density,
    /** Places a node, with the same motion options as a particle; `r` sets its radius, `max` limits it, `room` is the width for its title. */
    put: (n, p, o) => { n.slot = Object.assign({ p, c: ORIGIN, tx: 0, tz: 0, w: 0, pu: 0, pf: 0, ph: 0 }, o); },
    /** Roughly gaussian, about -1.7..1.7. */
    ga: () => (R() + R() + R() - 1.5) * 1.15,
    sph: () => { const u = rs(), t = R() * TAU, q = Math.sqrt(1 - u * u); return [q * Math.cos(t), u, q * Math.sin(t)]; },
    /** Particle count, scaled down on small screens. */
    QN: (n) => Math.round(n * density),
    box: boxFor(portrait),
    centers: sectorCenters(S),
    /** One direction per sector, as far apart as possible. */
    dirs: S <= 4 ? TETRA : Array.from({ length: S }, (_, i) => fibonacci(i, S)),
    /** Shrinks per-sector widths when more than four sectors share the circle. */
    narrow: Math.min(1, 4 / S),
    /** Keeps per-link particles within budget in densely linked vaults. */
    perLink: Math.min(1, 700 / edges.length),
    /** Rank as 0..1, scattered instead of ordered once a sector is too full for a single line. */
    spread: (n) => (n.kn > CROWDED ? (n.k * 0.618034) % 1 : n.k / n.kn),
    crowded: (n) => n.kn > CROWDED,
    /** Step between ranks: `step` while it fits, then whatever keeps `count` within `room`. */
    step: (step, room, count) => Math.min(step, room / count),
  };
}

const BLUE = [0.6, 0.75, 1];

/** The fixed star field and its faint band, shared by all scenes. */
export function buildSky(options) {
  const { out, P, R, ga, sph, QN } = createBuilder({ nodes: [], edges: [], sectors: 4 }, options);
  for (let i = 0; i < QN(3200); i++) P(mul(sph(), 1000), R() < 0.25 ? BLUE : [1, 0.94, 0.86], 0.25 + R() * 0.5, 1.2 + R() * 2.4);
  for (let i = 0; i < QN(3600); i++) {
    const t = R() * TAU;
    P(mul(normalize([Math.cos(t), ga() * 0.11, Math.sin(t)]), 1000), [1, 0.84, 0.68], 0.1, 3 + R() * 3, { tx: 1.05, tz: 0.4 });
  }
  return new Float32Array(out);
}

export function buildScene(scene, graph, options) {
  const b = createBuilder(graph, options);
  scene.build(b);
  return new Float32Array(b.out);
}

/** Gives the particles of a scene the colour of a person, keeping their light and shade. */
export function tint(particles, color) {
  for (let i = 8; i < particles.length; i += STRIDE) {
    const [r, g, b] = particles.subarray(i, i + 3), top = Math.max(r, g, b), vivid = top ? 1 - Math.min(r, g, b) / top : 0;
    const k = 0.45 + 0.55 * Math.min(1, vivid * 1.6); // white light stays pale, coloured light takes the colour
    for (let c = 0; c < 3; c++) particles[i + c] = top * (1 - k + k * color[c]);
  }
  return particles;
}
