// The pad and the liner as surfaces: how high the topsheet and backsheet sit at any point, in centimetres.
// The solid middle follows the colliders in src/sim/pieces.ts. The outline table is from docs/research/products.md.
import { DIM, SPECS } from '../../src/sim/pieces';
import { clamp, lerp, noise, outline, oval, relaxed, rounded, smooth, softMin, spread, type Loop, type V2 } from './shapes';

export interface Sheet {
  loop: Loop;                                  // the cut edge
  channels: Array<{ loop: Loop; deep: number }>;
  flange: number; lip: number;                 // the crimped edge: how wide, how thick
  shoulder: number;                            // how far in from the flange the cushion takes to reach full height
  wing: boolean;
  topAt(x: number): number; bottomAt(x: number): number;
  under(x: number, z: number): number;         // backsheet
  over(x: number, z: number): number;          // topsheet, before the channels are pressed in
}

/** Collider planes along the length, read straight from the parts the simulation uses. */
function planes(kind: 'pad' | 'liner') {
  const [core, , end] = SPECS[kind].parts, a = 2 * Math.atan2(end!.rot.z, end!.rot.w), [cx, cy] = end!.pos, h = end!.half[1];
  const at = (x: number, s: number): number => (cy + (Math.abs(x) / 10 - cx) * Math.tan(a) + (s * h) / Math.cos(a)) * 10;
  return { full: core!.half[1] * 20, top: (x: number) => at(x, 1), bottom: (x: number) => at(x, -1) };
}

function sheet(kind: 'pad' | 'liner', loop: Loop, channels: Sheet['channels'], flange: number, lip: number, shoulder: number, droop: number): Sheet {
  const c = planes(kind), wing = kind === 'pad';
  const topAt = (x: number): number => softMin(c.full, c.top(x), 0.12), bottomAt = (x: number): number => softMin(0, c.bottom(x), 0.12);
  // Where a wing leaves, the edge lifts in one shallow ramp: any steeper than the game camera looks down and it would fold out of sight.
  const under = (x: number, z: number): number => {
    const e = clamp(1 - loop.depth(x, z) / flange, 0, 1.25), side = 1 - smooth(DIM[kind].length * 0.32, DIM[kind].length * 0.46, Math.abs(x));
    const limp = (0.022 - droop + 0.022 * Math.sin(x * 1.9 + (z > 0 ? 0.4 : 2.1))) * side;
    return bottomAt(x) + lerp(limp * e ** 1.6, 0.08 * e ** 1.1, wing ? 1 - smooth(3.9, 5.6, Math.abs(x)) : 0);
  };
  const over = (x: number, z: number): number => {
    const d = loop.depth(x, z) - flange, y = under(x, z) + lip;
    if (d <= 0) return y;
    const t = clamp(0.03 + d / (shoulder * (1 + 1.1 * smooth(DIM[kind].length * 0.36, DIM[kind].length * 0.48, Math.abs(x)))));
    return lerp(y, topAt(x), Math.sqrt(1 - (1 - t) ** 2));
  };
  return { loop, channels, flange, lip, shoulder, wing, topAt, bottomAt, under, over };
}

// Table widths pulled in so the lobes are 94 mm and the waist 80.
const lobe = (w: number): number => (w > 80 ? 80 + (w - 80) * 0.875 : w * 0.985);
const PAD_TABLE = ([[0, 0], [6, 50], [15, 74], [30, 90], [45, 96], [60, 95], [90, 84], [110, 80], [130, 80], [155, 85], [180, 94], [195, 96], [210, 90], [225, 74], [234, 50], [240, 0]] as V2[]).map(([x, w]): V2 => [x, lobe(w)]);
const LINER_TABLE: V2[] = [[0, 0], [3, 27], [9, 47], [18, 60], [29, 65], [42, 62], [58, 55], [74, 52], [90, 54.5], [106, 62], [120, 67.5], [131, 63.5], [140, 50.5], [147, 28], [150, 0]];

export const PAD = sheet('pad', outline(PAD_TABLE, 24), [{ loop: oval(9.3, 2.35, 2.5, 0.08), deep: 0.13 }, { loop: oval(5.9, 1.35, 2.3), deep: 0.11 }], 0.8, 0.1, 0.72, 0);
export const LINER = sheet('liner', outline(LINER_TABLE, 15), [], 0.52, 0.07, 0.45, 0.03);

export const WING = { root: 4.9, rootZ: 4.0, tipZ: 8.1, patch: [2.35, 1.4, 6.15] as const };
/** The wing's free edge, from its left root to its right, on the +z side. Rounded trapezoid with bowed sides: 78 mm at the root, 53 at the tip. */
export function wingEdge(count: number): V2[] {
  const brim = (x: number): number => { let a = 3.4, b = 5; for (let k = 0; k < 24; k++) { const z = (a + b) / 2; if (PAD.loop.nearest(x, z).d > 0) a = z; else b = z; } return a; };
  const half: [number, number, number][] = [...[WING.root, 4.7].map((x): [number, number, number] => [x, brim(x), 0]), [3.96, brim(3.96), 0.95], [3.5, 5.9, 9], [2.78, 7.86, 1.75]];
  return spread(relaxed(rounded([...half.map(([x, y, r]): [number, number, number] => [-x, y, r]), [0, 8.24, 12], ...half.reverse()]), 180), count, 20);
}
/**
 * Middle of the film's thickness. It leaves the pad's edge and settles onto the collider's mid-plane with a slight wave.
 * The wave dies away towards the sides so each corner reads as one round curve, and the far wing, seen edge-on, has half as much.
 */
export function wingMid(x: number, z: number): number {
  const v = clamp((Math.abs(z) - WING.rootZ) / (WING.tipZ - WING.rootZ)), s = z > 0 ? 0 : 2.4, calm = smooth(0, 1, lerp(3.9, 2.9, v) - Math.abs(x)) * (z > 0 ? 1 : 0.5);
  const wave = 0.055 * Math.sin(x * 1.35 + s) + 0.035 * Math.sin(x * 2.9 + v * 2.2 + s * 1.7) + 0.02 * noise(x * 1.1 + s, z * 1.1);
  return 0.165 + v * calm * wave - 0.05 * v ** 4;
}
