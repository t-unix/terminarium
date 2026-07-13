export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const irnd = (a, b) => Math.floor(rnd(a, b + 1));
export const pick = (arr) => arr[(Math.random() * arr.length) | 0];
// probability that a poisson event with mean rate `rate` (per unit time) fires within dt
export const pev = (rate, dt) => Math.random() < 1 - Math.exp(-rate * dt);
export const dist2 = (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };
export const mix = (c1, c2, t) => [
  (c1[0] + (c2[0] - c1[0]) * t) | 0,
  (c1[1] + (c2[1] - c1[1]) * t) | 0,
  (c1[2] + (c2[2] - c1[2]) * t) | 0,
];
export const dimc = (c, f) => [(c[0] * f) | 0, (c[1] * f) | 0, (c[2] * f) | 0];
export const rgb = (c) => (c === null ? -1 : ((c[0] & 255) << 16) | ((c[1] & 255) << 8) | (c[2] & 255));
// stable 2d hash -> [0,1)
export const hash2 = (x, y) => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
