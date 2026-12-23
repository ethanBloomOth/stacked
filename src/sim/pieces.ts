import { CM, FRICTION } from './params';

export type Kind = 'pad' | 'tampon' | 'liner';
export type Quat = { x: number; y: number; z: number; w: number };
export interface Part {
  shape: 'box' | 'cyl' | 'cone';
  half: [number, number, number];    // box half extents; cyl/cone use [radius, halfHeight, 0] along local Y
  flats?: number;                    // a cyl whose round side is really this many flat strips
  pos: [number, number, number];
  rot: Quat;
  friction: number;
  share: number;                     // fraction of the piece's mass
  wing?: boolean;
}
/** parts: the true shape. planar: what it plays with when turned side-on. loose: what a turned one falls with once it is out of the stack, if that is not `parts`. */
export interface Spec { kind: Kind; mass: number; parts: Part[]; planar?: Part[]; loose?: Part[]; poses: Quat[]; poseNames: string[]; reach: number }

const I: Quat = { x: 0, y: 0, z: 0, w: 1 };
export const axisAngle = (ax: 'x' | 'y' | 'z', deg: number): Quat => {
  const h = (deg * Math.PI) / 360, s = Math.sin(h);
  return { x: ax === 'x' ? s : 0, y: ax === 'y' ? s : 0, z: ax === 'z' ? s : 0, w: Math.cos(h) };
};
export const mul = (a: Quat, b: Quat): Quat => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
});
export const rotate = (q: Quat, v: readonly [number, number, number]): [number, number, number] => {
  const [x, y, z] = v, tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x);
  return [x + q.w * tx + q.y * tz - q.z * ty, y + q.w * ty + q.z * tx - q.x * tz, z + q.w * tz + q.x * ty - q.y * tx];
};

/**
 * Real measurements in centimetres, from published product specifications and photographs. These are the solid parts, and what collides.
 * The visible models are built on top of them and add only what is too thin to carry weight: the pad's sealed film edge
 * outside its absorbent core, the string.
 */
export const DIM = {
  pad: { length: 24, core: 15, width: 6.5, span: 16.2, centre: 0.75, end: 0.42, rise: 0.4, wingLength: 7.4, wingThick: 0.26, wingDroop: 0 },
  tampon: { barrel: 7, radius: 0.725, tip: 1.15, plunger: 3.5, plungerRadius: 0.6 },
  liner: { length: 15, core: 9, width: 5.4, centre: 0.3, end: 0.24, rise: 0.14 },
};

/**
 * How far back, and forward, the outline of a piece turned side-on is carried in depth. Inside the narrowest deck there is, a long pad's 3.25 cm either way,
 * so an edge of one never rests on an edge of the other.
 */
const DEEP = 2.8 * CM;
/**
 * Flat strips round the barrel of a tampon that can roll. Each is 0.95 mm wide, about as far as the engine keeps a contact for (see lengthUnit), so what holds a roller
 * up is never behind it. Let go on a lean of a degree it is off, and one already lying still goes when the deck gets to somewhere between 2.5 and 4. More strips are
 * too narrow to carry a tower: with 90, fifty pieces on pairs of rollers crept until they fell, seconds after the last one landed. With 40 it lies still at 5.
 */
const FLATS = 48;

/**
 * A flat absorbent core with two ends that curve gently down and thin out, the way a real one sits.
 * One box for the core means no joints under a column's foot. Local origin is the underside of the core.
 */
function sheet(length: number, core: number, width: number, centre: number, end: number, rise: number, friction: number, share: number): Part[] {
  const L = length * CM, c = core * CM, w = (width * CM) / 2, h = rise * CM, tc = centre * CM, te = ((centre + 2 * end) / 3) * CM;
  const run = (L - c) / 2, slope = Math.atan2(h, run), len = run / Math.cos(slope) + 0.02;
  const parts: Part[] = [{ shape: 'box', half: [c / 2, tc / 2, w], pos: [0, tc / 2, 0], rot: I, friction, share: share * 0.64 }];
  for (const s of [-1, 1]) {
    // Hinge the end box on the core's top edge, just below it, so the top surface runs on without a lip.
    const x = s * (c / 2 - 0.01), top = tc - 0.004, dx = (len / 2) * Math.cos(slope) - (te / 2) * Math.sin(slope), dy = (len / 2) * Math.sin(slope) + (te / 2) * Math.cos(slope);
    parts.push({ shape: 'box', half: [len / 2, te / 2, w * 0.96], pos: [x + s * dx, top - dy, 0], rot: axisAngle('z', (-s * slope * 180) / Math.PI), friction, share: share * 0.18 });
  }
  return parts;
}

export function pad(d = DIM.pad): Spec {
  const parts = sheet(d.length, d.core, d.width, d.centre, d.end, d.rise, FRICTION.pad, 0.9);
  const reach = ((d.span - d.width) / 2) * CM, droop = Math.asin((d.wingDroop * CM) / reach), t = d.wingThick * CM;
  for (const s of [-1, 1]) {
    // Starts just clear of the core, or its root would graze the core of every pad underneath and give the solver noise.
    const zc = s * ((d.width * CM) / 2 + (reach / 2) * Math.cos(droop) + 0.014);
    parts.push({ shape: 'box', half: [(d.wingLength * CM) / 2, t / 2, reach / 2], pos: [0, t / 2 - (reach / 2) * Math.sin(droop), zc], rot: axisAngle('x', (s * droop * 180) / Math.PI), friction: FRICTION.wing, share: 0.05, wing: true });
  }
  return { kind: 'pad', mass: 1, parts, poses: [I, axisAngle('y', 90)], poseNames: ['long', 'wings'], reach: 1.2 };
}

export function tampon(d = DIM.tampon): Spec {
  const r = d.radius * CM, total = d.barrel + d.plunger, bottom = (-total / 2) * CM;
  const plug = (d.plunger * CM) / 2, body = ((d.barrel - d.tip) * CM) / 2, tip = (d.tip * CM) / 2;
  const f = FRICTION.tampon, at = { plug: bottom + plug, body: bottom + plug * 2 + body, tip: bottom + plug * 2 + body * 2 + tip };
  const nib: Part = { shape: 'cone', half: [r * 0.97, tip, 0], pos: [0, at.tip, 0], rot: I, friction: f, share: 0.1 };
  // What a roller rolls on. The plunger is round like the drawn one: as a square bar its corners stood out further than the barrel, and one of them
  // propped the roller up on every slope to 13 degrees. The barrel is flats, not a true cylinder. In this engine a cylinder drives itself along, 8 mm
  // a second on a dead level pad, because its contacts are kept until it has moved a millimetre and by then they are behind it.
  const parts: Part[] = [
    { shape: 'cyl', half: [d.plungerRadius * CM, plug, 0], pos: [0, at.plug, 0], rot: I, friction: f, share: 0.2 },
    { shape: 'cyl', half: [r, body, 0], flats: FLATS, pos: [0, at.body, 0], rot: I, friction: f, share: 0.7 }, nib,
  ];
  // One that was standing or lying in the stack tumbles on a square plunger and a plain barrel. Cheap, and they come to rest on the floor, which is all a fall needs.
  const loose: Part[] = [
    { shape: 'box', half: [d.plungerRadius * CM, plug, d.plungerRadius * CM], pos: [0, at.plug, 0], rot: I, friction: f, share: 0.2 },
    { shape: 'cyl', half: [r, body, 0], pos: [0, at.body, 0], rot: I, friction: f, share: 0.7 }, nib,
  ];
  // Standing up or lying across, the same outline is carried straight back in depth, out of the camera's sight, so the
  // piece has a real footing towards the player and only ever topples the way the player can see and aim.
  const nose = 0.45 * CM, neck = d.tip * CM - nose;
  const planar: Part[] = [
    { shape: 'box', half: [d.plungerRadius * CM, plug, DEEP], pos: [0, bottom + plug, 0], rot: I, friction: f, share: 0.2 },
    { shape: 'box', half: [r, body, DEEP], pos: [0, bottom + plug * 2 + body, 0], rot: I, friction: f, share: 0.7 },
    { shape: 'cyl', half: [nose, DEEP, 0], pos: [0, bottom + plug * 2 + body * 2 + neck, 0], rot: axisAngle('x', 90), friction: f, share: 0.1 },
  ];
  // Each step is one 90 degree turn: pointing at you (rolls), upright (hero), lying across (bridge).
  return { kind: 'tampon', mass: 0.55, parts, planar, loose, poses: [axisAngle('x', 90), I, axisAngle('z', 90)], poseNames: ['roller', 'upright', 'bridge'], reach: 0.5 };
}

export function liner(d = DIM.liner): Spec {
  const f = FRICTION.liner, h = (d.centre * CM) / 2;
  // Turned across, its curved ends point at the camera and away, and it used to rest on them. Each leans 2.7 degrees in depth, and the engine spends a contact's
  // friction on a push in depth whenever the touch leans that way and the piece is locked there (see frame.ts). It is worst for something thin and long in depth, which
  // hardly rolls out of the push: this one skated down slopes of 8 degrees that should hold it to 37. Flat ends are not enough. Dealt a turn of a degree, three flat boxes
  // still slid at 19, and one box as long as the liner slid at 19 on a deck that itself leaned 2 degrees to the camera. One box this deep holds at 30 on all of them.
  const flat = (deep: number): Part[] => [{ shape: 'box', half: [deep, h, (d.width * CM) / 2], pos: [0, h, 0], rot: I, friction: f, share: 1 }];
  // Loose, it is its full length again but still flat. Given back its curved ends where it lay, they came back 1.4 mm inside the pad below and the whole pile jumped.
  return { kind: 'liner', mass: 0.2, parts: sheet(d.length, d.core, d.width, d.centre, d.end, d.rise, f, 1), planar: flat(DEEP), loose: flat((d.length * CM) / 2), poses: [I, axisAngle('y', 90)], poseNames: ['long', 'across'], reach: 0.75 };
}

export const SPECS: Record<Kind, Spec> = { pad: pad(), tampon: tampon(), liner: liner() };
/** The colliders a piece plays with. A tampon pointing at you keeps its round ones, because only it can roll, and a pad or a long liner its curved ends. */
export const partsOf = (spec: Spec, pose: number, loose = false): Part[] => (pose && (loose ? spec.loose : spec.planar)) || spec.parts;

const mid = new Float64Array(3), axis = new Float64Array(3), part = new Float64Array(7), way = { x: 0, y: 0, z: 0, w: 1 };
/** `rotate`, into numbers that are already there. */
export function rotateTo(out: Float64Array, q: Quat, x: number, y: number, z: number): void {
  const tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x);
  out[0] = x + q.w * tx + q.y * tz - q.z * ty; out[1] = y + q.w * ty + q.z * tx - q.x * tz; out[2] = z + q.w * tz + q.x * ty - q.y * tx;
}
/**
 * Of one part of a piece turned by q, relative to the piece's origin: its middle and half size, across and up, and then what turns a point of
 * the part into how far along the screen it is from there. Asked for every part of the pile thirty times a second, so it writes into `out` and makes nothing.
 */
export function span(p: Part, q: Quat, out: Float64Array): void {
  const r = p.rot, [h0, h1] = p.half, h2 = p.shape === 'box' ? p.half[2] : h0;
  rotateTo(mid, q, p.pos[0], p.pos[1], p.pos[2]);
  way.x = q.w * r.x + q.x * r.w + q.y * r.z - q.z * r.y; way.y = q.w * r.y - q.x * r.z + q.y * r.w + q.z * r.x; way.z = q.w * r.z + q.x * r.y - q.y * r.x + q.z * r.w; way.w = q.w * r.w - q.x * r.x - q.y * r.y - q.z * r.z;
  rotateTo(axis, way, 0, 1, 0);
  if (p.shape === 'box') {
    let x = Math.abs(axis[0]!) * h1, y = Math.abs(axis[1]!) * h1;
    rotateTo(axis, way, 1, 0, 0); x = Math.abs(axis[0]!) * h0 + x; y = Math.abs(axis[1]!) * h0 + y;
    rotateTo(axis, way, 0, 0, 1); out[2] = x + Math.abs(axis[0]!) * h2; out[3] = y + Math.abs(axis[1]!) * h2;
  } else for (let i = 0; i < 2; i++) { const a = axis[i]!; out[2 + i] = Math.abs(a) * h1 + h0 * Math.sqrt(Math.max(0, 1 - a * a)); }
  out[0] = mid[0]!; out[1] = mid[1]!;
  out[4] = 1 - 2 * (way.y * way.y + way.z * way.z); out[5] = 2 * (way.x * way.y - way.w * way.z); out[6] = 2 * (way.x * way.z + way.w * way.y);
}
/** Highest point of a piece in a given orientation, above its origin. */
export function crown(spec: Spec, q: Quat): number {
  let hi = -Infinity;
  for (const p of spec.parts) { span(p, q, part); hi = Math.max(hi, part[1]! + part[3]!); }
  return hi;
}
/** Lowest and highest point of a piece in a given orientation, relative to its origin. */
export function extents(spec: Spec, q: Quat): { lo: number; hi: number; left: number; right: number } {
  let lo = Infinity, hi = -Infinity, left = Infinity, right = -Infinity;
  for (const p of spec.parts) {
    span(p, q, part); const x = part[0]!, y = part[1]!, ex = part[2]!, ey = part[3]!;
    lo = Math.min(lo, y - ey); hi = Math.max(hi, y + ey); left = Math.min(left, x - ex); right = Math.max(right, x + ex);
  }
  return { lo, hi, left, right };
}
