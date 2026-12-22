// Fine surface relief: quilting, crimps, stitched channels, flowers, film crinkle. Baked into one small atlas.
// Red and green hold the slope along x and z, blue holds how sheltered a point is.
import { clamp, lerp, noise, smooth, type Loop, type V2, type V3 } from './shapes';
import { LINER, PAD, WING } from './sheets';

export const ATLAS = 1024, SLOPE = 1.6;      // slope that maps to full scale
export interface Tile { px: number; py: number; w: number; h: number; x0: number; z0: number; scale: number; relief(x: number, z: number): number; shelter?(open: number, x: number, z: number): number }

const bell = (d: number, r: number): number => Math.exp(-(d * d) / (r * r));
const box = (x: number, z: number, hx: number, hz: number, r: number, soft: number): number => { const dx = Math.abs(x) - hx + r, dz = Math.abs(z) - hz + r; return 1 - smooth(-soft, soft, Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0) - r); };
/** Distance to the nearest point of a staggered grid. */
const lattice = (x: number, z: number, px: number, pz: number): number => { const r = Math.round(z / pz), ox = r & 1 ? 0.5 : 0, c = Math.round(x / px - ox) + ox; return Math.hypot(x - c * px, z - r * pz); };
/** Rows of pressed dots that follow a cut edge. */
function crimps(loop: Loop, x: number, z: number, first: number, pitch: number, rows: number, r: number, deep: number): number {
  const rough = loop.depth(x, z);
  if (rough < first - pitch || rough > first + rows * pitch) return 0;
  const { d, s } = loop.nearest(x, z), row = clamp(Math.round((d - first) / (pitch * 0.8)), 0, rows - 1), n = Math.round(loop.length / pitch), step = loop.length / n, u = s / step + (row & 1 ? 0.5 : 0);
  return -deep * bell(Math.hypot((u - Math.round(u)) * step, d - first - row * pitch * 0.8), r);
}
/** A pressed channel, and the two staggered rows of little diamonds the press leaves along its floor. Returns [height, stitch, how far into the channel]. */
function channel(loop: Loop, x: number, z: number, deep: number): V3 {
  if (Math.abs(loop.depth(x, z)) > 0.4) return [0, 0, 0];
  const { d, s } = loop.nearest(x, z), n = Math.round(loop.length / 0.3) * 2, u = (s / loop.length) * n, k = Math.round(u);
  const stitch = 1 - smooth(0.03, 0.085, Math.abs(u - k) * (loop.length / n) + Math.abs(d - (k & 1 ? 0.055 : -0.055)));
  return [-deep * (1 - smooth(0.05, 0.23, Math.abs(d))) - 0.025 * stitch, stitch, 1 - smooth(0.1, 0.24, Math.abs(d))];
}
/** Cotton staples: short fine streaks that wander a little, laid every which way, so no part of the cover repeats another. */
function fibres(x: number, z: number): number {
  let y = 0;
  for (let k = 0; k < 4; k++) {
    const a = 0.3 + k * 0.81, c = Math.cos(a), s = Math.sin(a), u = x * c + z * s, v = z * c - x * s + 0.2 * noise(x * 0.7 + k * 19, z * 0.7);
    y += Math.max(0, noise(u * 1.9 + k * 57, v * 15) - 0.1) ** 1.5;
  }
  return y;
}
const crinkle = (x: number, z: number, along: number, across: number): number => noise(x * along, z * across) * 0.6 + noise(x * along * 2.1 + 9, z * across * 2.3 + 4) * 0.4;

function padTop(x: number, z: number): number {
  const d = PAD.loop.depth(x, z), core = smooth(0.85, 1.35, d), az = Math.abs(z), wing = (1 - smooth(4.6, 5.2, Math.abs(x))) * smooth(-0.05, -0.3, d);
  let y = 0;
  if (core > 0) {
    const u = x + 0.05 * noise(x * 1.3, z * 1.3 + 21), w = z + 0.05 * noise(x * 1.3 + 33, z * 1.3);        // no two pinholes quite in line, or quite as deep
    y += core * (0.034 * noise(x * 0.75, z * 0.95) + 0.014 * noise(x * 2.3, z * 2.3 + 7) + 0.013 * fibres(x, z) - 0.026 * (1 + 0.3 * noise(x * 3.7 + 5, z * 3.7)) * bell(lattice(u, w, 0.27, 0.234), 0.066));
    for (const c of PAD.channels) y += channel(c.loop, x, z, c.deep)[0];
  }
  y += crimps(PAD.loop, x, z, 0.15, 0.23, 3, 0.07, 0.05);
  if (d < 1 && d > -0.3) y += 0.016 * noise(x * 2.2, z * 2.2 + 30) * (1 - smooth(0.7, 1, d));
  for (const f of [-5.25, 4.95]) y -= 0.034 * bell(x - f - 0.12 * noise(z * 0.7, f), 0.2) * smooth(-0.1, 1.2, d);       // where it was folded in its wrapper
  if (wing > 0) {
    y += wing * (0.024 * crinkle(x, z, 1.1, 3.4) + 0.014 * crinkle(z + 5, x, 2.4, 3.1) + 0.008 * fibres(x, z));
    // Soft creases from being folded over the pad, wide enough to be seen from where the player sits.
    for (const [at, lean, deep] of [[-1.75, 0.16, 0.06], [0.35, -0.22, 0.05], [2.05, -0.1, 0.055]] as const) y -= wing * deep * bell(x * Math.sign(z) - at - lean * (az - 6) - 0.1 * noise(z * 0.8, at), 0.2) * smooth(4.3, 5.2, az) * smooth(8.3, 7.2, az);
    y += wing * 0.018 * box(x, az - WING.patch[2], WING.patch[0], WING.patch[1], 0.25, 0.05);
    y -= wing * 0.03 * bell(lattice(x, az, 0.2, 0.16), 0.05) * (bell(az - 7.72, 0.13) + bell(az - 4.32, 0.13));
  }
  return y;
}
/** The channel's floor is as white as the rest. Only the stitches in it are dark. */
function padShelter(open: number, x: number, z: number): number {
  for (const c of PAD.channels) { const [, stitch, inside] = channel(c.loop, x, z, c.deep); open = lerp(open, 0.82 - 0.52 * stitch, inside); }
  return open;
}
function padBack(x: number, z: number): number {
  const az = Math.abs(z);
  return 0.012 * noise(x * 0.9 + 40, z * 1.2) + 0.006 * noise(x * 3, z * 3 + 11) + 0.035 * box(x, z, 9.7, 2.15, 0.3, 0.07) - 0.02 * box(x - 9.05, z, 0.03, 2.1, 0.02, 0.05)
    + 0.03 * box(x, az - WING.patch[2], WING.patch[0] + 0.2, WING.patch[1] + 0.12, 0.3, 0.07) + crimps(PAD.loop, x, z, 0.15, 0.23, 3, 0.07, 0.025);
}
const FLOWERS: Array<[number, number, number, number]> = [];
for (let i = -4; i <= 4; i++) for (const j of [-1, 0, 1]) FLOWERS.push([i * 1.42 + (j ? 0.71 : 0) + 0.12 * noise(i * 3.1, j * 5.3), j * 0.92 + 0.08 * noise(i * 2.3 + 8, j), noise(i + 0.5, j + 0.5) * 1.5, (i + j) & 1 ? 5 : 4]);
function linerTop(x: number, z: number): number {
  const d = LINER.loop.depth(x, z), core = smooth(0.55, 0.9, d), az = Math.abs(z);
  let y = crimps(LINER.loop, x, z, 0.1, 0.17, 3, 0.055, 0.045);
  if (core <= 0) return y;
  y += core * (0.02 * noise(x * 0.9 + 12, z * 1.1) + 0.012 * fibres(x, z));
  for (const [fx, fz, turn, petals] of FLOWERS) {
    const dx = x - fx, dz = z - fz, r = Math.hypot(dx, dz);
    if (r > 0.6 || LINER.loop.depth(fx, fz) < 1.15) continue;
    const a = Math.atan2(dz, dx) + turn, k = (Math.PI * 2) / petals, off = (a - Math.round(a / k) * k) * r;
    y -= 0.082 * Math.exp(-(((r - 0.27) / 0.13) ** 2) - (off / 0.082) ** 2);
  }
  const run = 1 - smooth(5.4, 6.1, Math.abs(x)), line = az - 1.66 - 0.24 * smooth(2, 6, Math.abs(x)) - 0.07 * Math.sin(x * 4.4);
  return y - 0.08 * run * bell(line, 0.09);
}
const linerBack = (x: number, z: number): number => 0.01 * noise(x * 1.1 + 4, z * 1.3) + 0.03 * box(x, z, 6.1, 1.55, 0.25, 0.09) + crimps(LINER.loop, x, z, 0.1, 0.17, 3, 0.055, 0.02);

export const TILES: Record<'padTop' | 'padBack' | 'linerTop' | 'linerBack', Tile> = {
  padTop: { px: 0, py: 0, w: 976, h: 664, x0: -12.2, z0: -8.3, scale: 40, relief: padTop, shelter: padShelter },
  padBack: { px: 0, py: 672, w: 488, h: 332, x0: -12.2, z0: -8.3, scale: 20, relief: padBack },
  linerTop: { px: 496, py: 672, w: 508, h: 231, x0: -7.7, z0: -3.5, scale: 33, relief: linerTop },
  linerBack: { px: 496, py: 910, w: 231, h: 105, x0: -7.7, z0: -3.5, scale: 15, relief: linerBack },
};
export const uvIn = (t: Tile, x: number, z: number): V2 => [(t.px + (x - t.x0) * t.scale) / ATLAS, (t.py + (z - t.z0) * t.scale) / ATLAS];

/** Every tile is sculpted at twice its size, then its slopes are averaged down. */
export function bakeAtlas(): Uint8Array {
  const out = new Uint8Array(ATLAS * ATLAS * 3).fill(128);
  for (let i = 2; i < out.length; i += 3) out[i] = 255;
  for (const t of Object.values(TILES)) {
    const W = t.w * 2 + 2, H = t.h * 2 + 2, y = new Float32Array(W * H), s = t.scale * 2;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) y[j * W + i] = t.relief(t.x0 + (i - 0.5) / s, t.z0 + (j - 0.5) / s);
    const wide = blur(y, W, H, Math.round(0.2 * s));
    for (let j = 0; j < t.h; j++) for (let i = 0; i < t.w; i++) {
      let gx = 0, gz = 0, low = 0;
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
        const k = (j * 2 + b + 1) * W + i * 2 + a + 1;
        gx += (y[k + 1]! - y[k - 1]!) * s * 0.125; gz += (y[k + W]! - y[k - W]!) * s * 0.125; low += (wide[k]! - y[k]!) * 0.25;
      }
      const o = ((t.py + j) * ATLAS + t.px + i) * 3;
      out[o] = clamp(gx / SLOPE * 0.5 + 0.5) * 255; out[o + 1] = clamp(gz / SLOPE * 0.5 + 0.5) * 255;
      const open = clamp(1 - Math.max(0, low) * 7, 0.3, 1);
      out[o + 2] = (t.shelter?.(open, t.x0 + (i + 0.5) / t.scale, t.z0 + (j + 0.5) / t.scale) ?? open) * 255;
    }
  }
  return out;
}
function blur(src: Float32Array, W: number, H: number, r: number): Float32Array {
  let a = src;
  for (const [step, n, m, hop] of [[1, W, H, W], [W, H, W, 1], [1, W, H, W], [W, H, W, 1]] as const) {
    const b = new Float32Array(a.length);
    for (let line = 0; line < m; line++) {
      let sum = 0;
      const at = (i: number): number => a[line * hop + clamp(i, 0, n - 1) * step]!;
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < n; i++) { b[line * hop + i * step] = sum / (2 * r + 1); sum += at(i + r + 1) - at(i - r); }
    }
    a = b;
  }
  return a;
}
