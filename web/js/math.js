// Small vector helpers shared by the layout, the scenes and the camera.
// TAU and PI are deliberately truncated: the reference geometry was built with
// these exact constants and test/scenes.test.mjs compares it bit for bit.
export const TAU = 6.28318;
export const PI = 3.14159;

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mul = (v, k) => [v[0] * k, v[1] * k, v[2] * k];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const normalize = (v) => {
  const d = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / d, v[1] / d, v[2] / d];
};
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The direction `angle` away from `dir`, spun by `spin` around it. */
export function around(dir, angle, spin) {
  const u = normalize(cross(dir, Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  const v = cross(dir, u);
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const cr = Math.cos(spin) * sa, sr = Math.sin(spin) * sa;
  return [dir[0] * ca + u[0] * cr + v[0] * sr, dir[1] * ca + u[1] * cr + v[1] * sr, dir[2] * ca + u[2] * cr + v[2] * sr];
}

/** Point k of n spread evenly over the unit sphere (golden-angle spiral). */
export const fibonacci = (k, n) => {
  const y = 1 - (2 * (k + 0.5)) / Math.max(1, n), r = Math.sqrt(1 - y * y), t = k * 2.39996;
  return [r * Math.cos(t), y, r * Math.sin(t)];
};

/** "#rrggbb" to [r, g, b] in 0..1. */
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** Park-Miller generator: the same seed always gives the same particles. */
export function seeded(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
