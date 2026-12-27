// Scenes borrowed from astronomy. See ../builder.js for the toolbox.
import { TAU, PI, mul, add, sub, mix, normalize, cross, around, fibonacci } from '../math.js';
import { LINKS } from '../graph.js';
import { LINK_RGB } from '../builder.js';

const WARM = [1, 0.72, 0.45], BLUE = [0.6, 0.75, 1], ICE = [0.8, 0.9, 1], PINK = [1, 0.5, 0.62];

const galaxy = {
  id: 'galaxy', name: 'Galaxy',
  hint: 'One spiral galaxy per folder. Streams of stars tie the folders of a person together, bridges tie the two people.',
  cam: { pit: -0.32, yaw: 0.6, ns: 2.6 },
  build({ nodes, edges, S, P, put, R, ga, sph, QN, centers, narrow, perLink }) {
    const K = 2.4;
    nodes.forEach((n) => put(n, mul(n.p, K)));
    centers.forEach((center, fi) => {
      const c = mul(center, K), tx = 0.5 + fi * 0.9, tz = fi * 0.45;
      for (let i = 0; i < QN(4600 * narrow); i++) {
        const r = 14 + Math.pow(R(), 1.6) * 460, t = r * 0.011 + (i % 2) * PI + ga() * 0.55, y = ga() * Math.max(4, 24 - r * 0.04);
        const k = r < 60 ? [1, 0.88, 0.7] : R() < 0.25 ? BLUE : R() < 0.06 ? PINK : WARM;
        P([Math.cos(t) * r, y, Math.sin(t) * r], k, r < 60 ? 0.3 : 0.2, 2 + R() * 2.6, { c, tx, tz, w: (0.55 * 50) / (r + 50) });
      }
    });
    for (let i = 0; i < QN(800); i++) P(mul(sph(), Math.abs(ga()) * 130), [1, 0.9, 0.75], 0.22, 2.6, { w: 0.1 });
    edges.forEach((e) => {
      if (e.a.sector === e.b.sector) return;
      const pa = mul(e.a.p, K), d = sub(mul(e.b.p, K), pa);
      for (let i = 0; i < QN(44 * perLink); i++) P([d[0] + ga() * 30, d[1] + ga() * 30, d[2] + ga() * 30], LINK_RGB[e.kind], 0.5, 2.4, { c: pa, pu: -(0.05 + R() * 0.06) });
    });
  },
};

const milkyWay = {
  id: 'milky-way', name: 'Milky Way',
  hint: 'Each person is a spiral galaxy with one arm per folder. The bright lines between them are what both write about.',
  cam: { pit: -0.95, yaw: 0.3, ns: 2.1 },
  build({ nodes, S, P, put, R, ga, sph, QN, spread }) {
    // One or two arms look broken, so small vaults keep four and use some of them.
    const arms = S < 3 ? 4 : S, ws = 0.06;
    const arm = (f, r) => (f * TAU) / arms + 2.3 * Math.log(r / 110);
    nodes.forEach((n) => {
      if (n.kind === 'root') return put(n, [0, 0, 0]);
      if (n.home) return put(n, [78, 0, 0], { w: ws });
      let r, y = 0;
      if (n.tier === 0) r = 235;
      else if (n.tier === 1) r = 320 + ((n.k + 0.5) / n.kn) * 480;
      else if (n.tier === 2) r = 360 + ((n.k + 0.5) / n.kn) * 460;
      else { r = 520 + ((n.k + 0.5) / n.kn) * 360; y = (n.k % 2 ? 1 : -1) * (70 + n.h * 90); }
      const off = n.tier === 2 ? 0.42 : n.tier === 3 ? -0.3 : n.tier === 1 && n.kn > 30 ? (spread(n) - 0.5) * 0.5 : 0;
      const t = arm((n.sectorOr * arms) / S, r) + off;
      put(n, [Math.cos(t) * r, y, Math.sin(t) * r], { w: ws });
    });
    for (let i = 0; i < QN(3400); i++) { const v = sph(), r = Math.abs(ga()) * 95; P([v[0] * r, v[1] * r * 0.6, v[2] * r], [1, 0.86, 0.62], 0.3, 2.6, { w: 0.32 }); }
    for (let i = 0; i < QN(1800); i++) P([ga() * 150, ga() * 22, ga() * 34], [1, 0.8, 0.55], 0.25, 2.4, { w: ws });
    for (let i = 0; i < QN(15500); i++) {
      const r = 110 + Math.pow(R(), 0.8) * 830, t = arm(i % arms, r) + ga() * (0.2 + 30 / r);
      const k = R() < 0.07 ? PINK : R() < 0.45 ? [0.7, 0.82, 1] : [1, 0.85, 0.7];
      P([Math.cos(t) * r, ga() * Math.max(3, 16 - r * 0.008), Math.sin(t) * r], k, 0.2, 2 + R() * 2.4, { w: ws });
    }
    for (let i = 0; i < QN(3600); i++) { const r = Math.sqrt(R()) * 960, t = R() * TAU; P([Math.cos(t) * r, ga() * 10, Math.sin(t) * r], [1, 0.7, 0.45], 0.07, 5.5, { w: ws }); }
    for (let i = 0; i < QN(520); i++) P(mul(sph(), 400 + R() * 750), [1, 0.92, 0.82], 0.16, 2.6);
  },
};

const blackHole = {
  id: 'black-hole', name: 'Black hole',
  hint: 'An accretion disc: the closer to the centre, the faster the orbit. Each person is a horizon with their notes around it.',
  cam: { pit: -0.62, yaw: 0.4, ns: 1.9, dark: true, gain: 1.8, near: 0.9 },
  build({ nodes, S, P, put, R, ga, QN, narrow, spread, step }) {
    const kepler = (r) => Math.pow(165 / r, 1.5);
    nodes.forEach((n) => {
      if (n.kind === 'root') return put(n, [0, 0, 0]);
      if (n.home) return put(n, [0, 128, 0]);
      const b = (n.sectorOr * TAU) / S;
      let r;
      if (n.tier === 0) r = 165;
      else if (n.tier === 1) r = 240 + ((n.k + 0.5) / n.kn) * 260;
      else if (n.tier === 2) r = 540 + n.k * step(14, 180, n.kn);
      else r = 660 + n.k * step(10, 160, n.kn);
      const t = n.tier === 0 ? b : n.tier === 1 ? b + (spread(n) - 0.5) * 1.2 * narrow : b + n.h * 1.4;
      put(n, [Math.cos(t) * r, (n.h - 0.5) * 14, Math.sin(t) * r], { w: 0.34 * kepler(r) });
    });
    for (let i = 0; i < QN(18000); i++) {
      const r = 92 + Math.pow(R(), 1.7) * 650, t = R() * TAU, q = (r - 92) / 650;
      const k = q < 0.12 ? mix([0.85, 0.92, 1], [1, 0.95, 0.8], q / 0.12) : q < 0.45 ? mix([1, 0.9, 0.7], [1, 0.6, 0.25], (q - 0.12) / 0.33) : mix([1, 0.6, 0.25], [0.75, 0.16, 0.08], (q - 0.45) / 0.55);
      P([Math.cos(t) * r, ga() * (3 + r * 0.02), Math.sin(t) * r], k, 0.27 - q * 0.12, 2 + R() * 2.2, { w: 2 * Math.pow(92 / r, 1.5) });
    }
    for (let i = 0; i < QN(1600); i++) { const r = 70 + ga() * 2.2, t = R() * TAU; P([Math.cos(t) * r, ga(), Math.sin(t) * r], [1, 0.93, 0.8], 0.5, 2.6, { w: 2.6 }); }
    for (let i = 0; i < QN(1400); i++) { const r = 84 + ga() * 4, t = R() * TAU; P([Math.cos(t) * r, Math.sin(t) * r, ga() * 3], [1, 0.75, 0.45], 0.28, 2.4); }
    for (let i = 0; i < QN(2000); i++) P([ga() * 50, (i % 2 ? 1 : -1) * 1600, ga() * 50], [0.55, 0.72, 1], 0.5, 2.6, { pu: -(0.12 + R() * 0.2) });
  },
};

const saturn = {
  id: 'saturn', name: 'Saturn',
  hint: 'Each person is a planet, folders are its moons, notes travel in the rings on either side of the Cassini division.',
  cam: { pit: -0.7, yaw: 1.57, ns: 1.5, near: 0.95 },
  build({ nodes, S, P, put, R, ga, sph, QN, step }) {
    const tx = 0.466; // 26.7 degrees, the real axial tilt
    for (let i = 0; i < QN(6500); i++) {
      const v = sph(), b = 0.5 + 0.5 * Math.sin(v[1] * 14 + Math.sin(v[1] * 31) * 0.6);
      P([v[0] * 150, v[1] * 136, v[2] * 150], mix([0.93, 0.82, 0.6], [0.72, 0.58, 0.38], b), 0.3, 3.2, { tx, w: 0.35 });
    }
    // inner radius, outer radius, brightness: D/C, B, A inside and outside the Encke gap, F
    [[186, 222, 0.1], [224, 288, 0.3], [300, 343, 0.22], [347, 356, 0.14], [372, 376, 0.3]].forEach((b) => {
      const n = QN((b[1] * b[1] - b[0] * b[0]) * b[2] * 0.12);
      for (let i = 0; i < n; i++) {
        const r = Math.sqrt(b[0] * b[0] + R() * (b[1] * b[1] - b[0] * b[0]));
        if (r > 331 && r < 334) continue;
        const t = R() * TAU;
        P([Math.cos(t) * r, ga() * 1.2, Math.sin(t) * r], mix([0.86, 0.8, 0.7], [0.98, 0.95, 0.88], R()), 0.12 + b[2] * 0.55, 2.2, { tx, w: 0.85 * Math.pow(190 / r, 1.5) });
      }
    });
    const lanes = S <= 4 ? [240, 268, 310, 336] : [230, 244, 258, 272, 304, 315, 326, 337];
    const width = S <= 4 ? 8 : 6;
    nodes.forEach((n) => {
      if (n.kind === 'root') return put(n, [0, 0, 0], { tx });
      if (n.home) return put(n, [0, 172, 0], { tx });
      const o = { tx };
      let r, t;
      if (n.tier === 0) { r = 470 + n.sectorOr * step(85, 255, S - 1); t = n.sectorOr * 1.9; o.w = 0.24 * Math.pow(470 / r, 1.5); }
      else if (n.tier === 1) { r = lanes[n.sectorOr] + (n.k % 2) * width; t = (n.k / n.kn) * TAU + n.sectorOr; o.w = 0.14 * Math.pow(240 / r, 1.5); }
      else if (n.tier === 2) { r = 374; t = (n.ci / n.cn) * TAU; o.w = 0.07; }
      else { r = 560 + (n.ci / n.cn) * 380; t = n.h * TAU; o.tx = tx + (n.h - 0.5) * 1.1; o.tz = ((n.ci % 3) - 1) * 0.35; o.w = (n.ci % 2 ? -1 : 1) * 0.11; }
      put(n, [Math.cos(t) * r, 0, Math.sin(t) * r], o);
    });
  },
};

const pulsar = {
  id: 'pulsar', name: 'Pulsar',
  hint: 'Two spinning neutron stars. Their beams sweep space like a lighthouse and notes sit on the magnetic field lines.',
  cam: { pit: -0.35, yaw: 0.2, ns: 2, near: 0.9 },
  build({ nodes, S, P, put, R, ga, sph, QN, narrow, crowded, spread }) {
    const tilt = 0.45, wn = 0.22, cm = Math.cos(tilt), sm = Math.sin(tilt);
    const tl = (v) => [v[0] * cm - v[1] * sm, v[0] * sm + v[1] * cm, v[2]];
    // dipole field line: r = L sin²θ
    const line = (L, th, ph) => { const r = L * Math.sin(th) * Math.sin(th); return tl([r * Math.sin(th) * Math.cos(ph), r * Math.cos(th), r * Math.sin(th) * Math.sin(ph)]); };
    for (let i = 0; i < QN(900); i++) P(mul(sph(), 24), ICE, 0.5, 3, { w: 3 });
    [260, 430, 620, 800].forEach((L) => { for (let m = 0; m < 12; m++) for (let i = 0; i < QN(150); i++) P(line(L, 0.12 + R() * (PI - 0.24), (m * TAU) / 12), [0.5, 0.65, 1], 0.16, 2, { w: wn }); });
    for (let i = 0; i < QN(3800); i++) { const d = Math.pow(R(), 0.7) * 1700, sp = d * 0.07; P(tl([ga() * sp, (i % 2 ? 1 : -1) * d, ga() * sp]), [0.75, 0.88, 1], 0.42 * (1 - d / 1900), 2.6, { w: 1.7 }); }
    for (let i = 0; i < QN(2600); i++) { const t = R() * TAU; P([Math.cos(t) * 1500, ga() * 6, Math.sin(t) * 1500], [0.6, 0.8, 1], 0.5, 2.4, { pu: -0.35, ph: Math.floor(R() * 4) / 4 }); }
    nodes.forEach((n) => {
      if (n.kind === 'root') return put(n, [0, 0, 0]);
      if (n.home) return put(n, tl([0, 112, 0]), { w: wn });
      const b = (n.sectorOr * TAU) / S, u = (n.k + 0.5) / n.kn, fan = crowded(n) ? (spread(n) - 0.5) * 0.8 * narrow : 0;
      put(n, n.tier === 0 ? line(260, PI / 2, b)
        : n.tier === 1 ? line(430, 0.55 + u * (PI - 1.1), b + fan)
        : n.tier === 2 ? line(620, 0.7 + u * (PI - 1.4), b + 0.5 * narrow)
        : line(800, 0.8 + u * (PI - 1.6), b - 0.45 * narrow), { w: wn });
    });
  },
};

const supernova = {
  id: 'supernova', name: 'Supernova',
  hint: 'What an explosion leaves behind: breathing filaments and a shock front, where the notes not written yet sit.',
  cam: { pit: -0.2, yaw: 0.5, ns: 2.1 },
  build({ nodes, P, put, R, ga, sph, QN, dirs, narrow, step }) {
    const ws = 0.035, breathe = { pu: 0.045, pf: 0.9, ph: 0, w: ws }, room = 0.9 * Math.sqrt(narrow);
    nodes.forEach((n) => {
      if (n.kind === 'root') return put(n, [0, 0, 0]);
      if (n.home) return put(n, [0, 95, 0], breathe);
      const d = dirs[n.sectorOr], fan = (base, s, spin) => around(d, base + step(s, room, Math.sqrt(n.kn)) * Math.sqrt(n.k), n.k * 2.4 + spin);
      put(n, n.tier === 0 ? mul(d, 230) : n.tier === 1 ? mul(fan(0.2, 0.16, 0), 440) : n.tier === 2 ? mul(fan(0.3, 0.2, 1), 620) : mul(fan(0.35, 0.18, 2), 800), breathe);
    });
    for (let i = 0; i < QN(4600); i++) P(mul(sph(), Math.pow(R(), 0.6) * 360), [0.4, 0.6, 1], 0.12, 4.5, { pu: 0.08, pf: 1.3, ph: 0, w: ws });
    const colors = [[1, 0.5, 0.22], [0.95, 0.3, 0.2], [0.35, 0.85, 0.7], [1, 0.75, 0.4]];
    for (let f = 0; f < 240; f++) {
      const d = sph(), u = normalize(cross(d, [0.3, 1, 0.2])), k = colors[f % 4], p0 = R() * TAU, n = QN(64);
      for (let i = 0; i < n; i++) {
        const t = i / n, r = 160 + t * 640, wb = Math.sin(t * 9 + p0) * 26 * t;
        P([d[0] * r + u[0] * wb + ga() * 6, d[1] * r + u[1] * wb + ga() * 6, d[2] * r + u[2] * wb + ga() * 6], k, 0.3, 2.4, breathe);
      }
    }
    for (let i = 0; i < QN(4400); i++) P(mul(sph(), 830 + ga() * 8), [0.75, 0.88, 1], 0.16, 2.4, breathe);
    for (let i = 0; i < QN(2800); i++) P(mul(sph(), 980), [1, 0.8, 0.55], 0.5, 2.2, { pu: -(0.06 + R() * 0.09) });
  },
};

const constellations = {
  id: 'constellations', name: 'Constellations',
  hint: 'Two celestial globes. Each folder is a region of the sky and links draw the constellations.',
  cam: { pit: -0.2, yaw: -0.5, ns: 2.4, gain: 2 },
  build({ nodes, S, P, put, R, ga, sph, QN, narrow, step }) {
    const RS = 900, ws = 0.012;
    const regions = S <= 4 ? [[1, 0.25, 0.2], [-0.3, 0.45, 1], [-1, 0.1, -0.4], [0.35, -0.5, -1]].map(normalize) : Array.from({ length: S }, (_, i) => fibonacci(i, S));
    nodes.forEach((n) => {
      if (n.kind === 'root') return put(n, [0, RS, 0]);
      if (n.home) return put(n, mul(around([0, 1, 0], 0.16, 0), RS), { w: ws });
      const a = step(0.085, 0.75 * Math.sqrt(narrow), Math.sqrt(n.jn * 1.6 + 1));
      put(n, mul(around(regions[n.sectorOr], n.j ? a * Math.sqrt(n.j * 1.6 + 1) : 0, n.j * 2.4), RS), { w: ws });
    });
    for (let m = 0; m < 24; m++) { const lo = (m * TAU) / 24, n = QN(110); for (let i = 0; i < n; i++) { const la = -1.5 + (3 * i) / n; P([Math.cos(la) * Math.cos(lo) * RS, Math.sin(la) * RS, Math.cos(la) * Math.sin(lo) * RS], [0.45, 0.6, 0.9], 0.13, 2, { w: ws }); } }
    for (let la = -75; la <= 75; la += 15) { const a = (la * PI) / 180, n = QN(260); for (let i = 0; i < n; i++) { const lo = (i / n) * TAU; P([Math.cos(a) * Math.cos(lo) * RS, Math.sin(a) * RS, Math.cos(a) * Math.sin(lo) * RS], [0.45, 0.6, 0.9], la ? 0.1 : 0.2, 2, { w: ws }); } }
    for (let i = 0; i < QN(720); i++) { if (i % 6 > 3) continue; const t = (i / QN(720)) * TAU; P([Math.cos(t) * RS, 0, Math.sin(t) * RS], [1, 0.8, 0.45], 0.3, 2.2, { tx: 0.409, w: ws }); }
    for (let i = 0; i < QN(2600); i++) P(mul(sph(), RS * 1.02), R() < 0.3 ? BLUE : [1, 0.92, 0.82], 0.2 + R() * 0.3, 1.6 + R() * 3, { w: ws });
    for (let i = 0; i < QN(5200); i++) { const t = R() * TAU, v = normalize([Math.cos(t), ga() * 0.12, Math.sin(t)]); P(mul(v, RS * 1.04), [1, 0.85, 0.7], 0.09, 4.5, { tx: 1.1, w: ws }); }
  },
};

const cosmicWeb = {
  id: 'cosmic-web', name: 'Cosmic web',
  hint: 'The filaments are your links: the stronger the link, the denser the filament.',
  cam: { pit: -0.25, yaw: 0.7, ns: 3.4 },
  build({ nodes, edges, P, put, R, rs, ga, sph, QN, perLink }) {
    const K = 3.4;
    nodes.forEach((n) => put(n, mul(n.p, K)));
    edges.forEach((e) => {
      const pa = mul(e.a.p, K), d = sub(mul(e.b.p, K), pa), len = Math.hypot(d[0], d[1], d[2]);
      const count = QN(len * 0.13 * (0.5 + LINKS[e.kind].weight) * perLink);
      for (let i = 0; i < count; i++) {
        if (R() < 0.3) P([d[0] + ga() * 14, d[1] + ga() * 14, d[2] + ga() * 14], [0.8, 0.7, 1], 0.5, 2.8, { c: pa, pu: -(0.04 + R() * 0.06) });
        else {
          const u = R(), sp = 10 + 26 * Math.sin(u * PI);
          P([pa[0] + d[0] * u + ga() * sp, pa[1] + d[1] * u + ga() * sp, pa[2] + d[2] * u + ga() * sp], mix([0.45, 0.35, 0.9], [1, 0.8, 0.55], Math.pow(Math.abs(u - 0.5) * 2, 3)), 0.2, 2.8);
        }
      }
    });
    nodes.forEach((n) => { const pa = mul(n.p, K), m = QN((20 + n.degree * 14) * perLink); for (let i = 0; i < m; i++) P(add(pa, mul(sph(), Math.abs(ga()) * (30 + n.degree * 5))), [1, 0.82, 0.6], 0.25, 2.8); });
    for (let i = 0; i < QN(3600); i++) P([rs() * 2700, rs() * 2700, rs() * 2700], [0.55, 0.5, 0.9], 0.1, 3.2);
  },
};

export default [galaxy, milkyWay, blackHole, saturn, pulsar, supernova, constellations, cosmicWeb];
