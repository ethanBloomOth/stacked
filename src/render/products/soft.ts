import { BASE, CM } from '../../sim/params';
import { DIM, type Kind, type Quat } from '../../sim/pieces';

const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
/** A damped spring. Small enough steps that a dropped frame never makes it explode. */
class Spring {
  x = 0; v = 0; to = 0;
  constructor(private stiff: number, private drag: number, public lo = -1, public hi = 1) {}
  step(dt: number): void {
    const n = Math.ceil(dt / 0.012), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += ((this.to - this.x) * this.stiff - this.v * this.drag) * h; this.x += this.v * h; }
    if (this.x < this.lo) { this.x = this.lo; if (this.v < 0) this.v *= -0.25; } else if (this.x > this.hi) { this.x = this.hi; this.v = 0; }
  }
  get calm(): boolean { return Math.abs(this.x - clamp(this.to, this.lo, this.hi)) < 4e-4 && Math.abs(this.v) < 0.006; }
  rest(): void { this.x = clamp(this.to, this.lo, this.hi); this.v = 0; }
  copy(o: Spring): void { this.x = o.x; this.v = o.v; }
}

const LIMP = 0.15;             // how far a wing tip hangs when nothing is under it, in world units
const DROP = 0.66;                    // enough clear air for the whole string to hang
export const CORD = { length: 0.68, r: 0.0125 };
const LOOSE = 0.8;                    // a run longer than the string: no edge in reach
const DEEP = 0.6;                     // a fall it never reaches the bottom of

/** Everything about one piece that is only for show: how squashed it is, where its wings and string are. */
export class Soft {
  readonly squash = new Spring(420, 15, -0.12, 0.45);
  readonly bulge = new Spring(420, 16, -0.012, 0.035);
  readonly load = new Spring(90, 18, 0, 1);
  readonly wings = [new Spring(300, 15, -LIMP, 0.17), new Spring(300, 15, -LIMP, 0.17)] as const;
  readonly ends = new Spring(420, 20, -0.004, 0.05);
  readonly sway = [new Spring(42, 2.6, -0.9, 0.9), new Spring(42, 2.6, -0.9, 0.9)] as const;
  readonly drop = new Spring(260, 26, -0.03, 1);
  /** Where the string goes once it touches down. First its shape: run to an edge, fall beyond it, run on to a second edge, fall beyond that. Then heading, curl, and the slope it lands on. */
  readonly trail = [new Spring(160, 24, 0, 1), new Spring(160, 24, 0, 1), new Spring(160, 24, 0, 1), new Spring(160, 24, 0, 1), new Spring(160, 24, -8, 8), new Spring(160, 24, -8, 8), new Spring(160, 24)] as const;
  lane = 0;                           // which way of lying it settled on last. It keeps to that while it can
  /** How much cotton is close behind each wing. Film shows what is behind it. */
  readonly back = [new Spring(60, 16, 0, 1), new Spring(60, 16, 0, 1)] as const;
  flutter = 0;
  phase = 0;
  /** How far the picture was from the truth when the hand let go. It fades, so letting go never makes a piece jump. */
  readonly slip = { x: 0, y: 0, tilt: 0, lean: 0 };
  private lx = NaN; private ly = 0; private vx = 0; private vy = 0;

  constructor(readonly kind: Kind) { this.settle(); }
  settle(): void {
    // The far wing hangs less in the hand, or it would be seen edge-on and lose its shape.
    this.wings[0].to = -LIMP * 0.75; this.wings[1].to = -LIMP * 0.35;
    for (const w of this.wings) w.rest();
    this.drop.to = DROP; this.drop.rest(); this.head(LOOSE, DEEP, LOOSE, DEEP, 0.5, 0, 0); for (const t of this.trail) t.rest();
  }
  head(run: number, fall: number, on: number, off: number, way: number, curl: number, slope: number): void {
    const t = this.trail; t[0].to = run; t[1].to = fall; t[2].to = on; t[3].to = off; t[4].to = way; t[5].to = curl; t[6].to = slope;
  }
  /** Carries the hand's motion over to the piece that was let go. */
  take(o: Soft): void {
    this.wings[0].copy(o.wings[0]); this.wings[1].copy(o.wings[1]); this.ends.copy(o.ends); this.sway[0].copy(o.sway[0]); this.sway[1].copy(o.sway[1]); this.drop.copy(o.drop);
    this.flutter = o.flutter; this.phase = o.phase; this.lx = o.lx; this.ly = o.ly; this.vx = o.vx; this.vy = o.vy;
  }
  /** Where the piece is drawn this frame. Returns true while anything is still moving. */
  step(x: number, y: number, dt: number): boolean {
    if (dt <= 0) return true;
    const fade = Math.exp(-dt * 16), slip = this.slip, slipping = Math.abs(slip.x) + Math.abs(slip.y) + Math.abs(slip.tilt) + slip.lean > 2e-3;
    if (slipping) { slip.x *= fade; slip.y *= fade; slip.tilt *= fade; slip.lean *= fade; } else slip.x = slip.y = slip.tilt = slip.lean = 0;
    if (Number.isNaN(this.lx)) { this.lx = x; this.ly = y; }
    const vx = (x - this.lx) / dt, vy = (y - this.ly) / dt, ax = clamp(vx - this.vx, -6, 6), ay = clamp(vy - this.vy, -6, 6), speed = Math.hypot(vx, vy);
    this.lx = x; this.ly = y; this.vx = vx; this.vy = vy;
    if (this.kind === 'tampon') {
      this.sway[0].v -= ax * 0.55; this.sway[1].v += ax * 0.12; this.sway[0].to = clamp(-vx * 0.08, -0.5, 0.5);
      for (const s of this.sway) s.step(dt);
      this.drop.step(dt);
      let laid = this.drop.calm;
      for (const t of this.trail) { t.step(dt); laid &&= t.calm; }
      return slipping || !(laid && this.sway[0].calm && this.sway[1].calm);
    }
    // Falling air lifts the film; stopping throws it down.
    const lift = clamp(-vy * 0.03, -0.03, 0.15);
    for (const w of this.wings) { const to = w.to; w.to = to + lift; w.v -= ay * 0.42; w.step(dt); w.to = to; }
    this.ends.to = clamp(-vy * 0.007, 0, 0.03); this.ends.v -= ay * 0.06;
    this.ends.step(dt); this.squash.step(dt); this.bulge.step(dt); this.load.step(dt); this.back[0].step(dt); this.back[1].step(dt);
    this.flutter = Math.max(this.flutter * Math.exp(-dt * 4.5), Math.min(0.014, speed * 0.0045));
    return slipping || !(this.flutter < 4e-4 && this.squash.calm && this.bulge.calm && this.load.calm && this.ends.calm && this.wings[0].calm && this.wings[1].calm && this.back[0].calm && this.back[1].calm);
  }
}

/** What the probe needs to know about a piece. Matches the simulation's Piece. */
interface Solid { id: number; kind: Kind; pos: { x: number; y: number; z: number }; rot: Quat; lost: boolean }
const gap = { below: 0, above: 0, onto: -1, film: false };
const near: Solid[] = [];             // what the piece being looked at could touch. Filled once, then probed many times.

const FLAT = {
  pad: { half: (DIM.pad.length / 2) * CM, core: (DIM.pad.core / 2) * CM, top: DIM.pad.centre * CM, fall: DIM.pad.rise / ((DIM.pad.length - DIM.pad.core) / 2), wing: 0.496, span: (DIM.pad.span / 2) * CM, waist: 0.4, lobe: 0.47, flange: 0.08, shoulder: 0.072 },
  liner: { half: (DIM.liner.length / 2) * CM, core: (DIM.liner.core / 2) * CM, top: DIM.liner.centre * CM, fall: DIM.liner.rise / ((DIM.liner.length - DIM.liner.core) / 2), wing: 0, span: 0, waist: 0.26, lobe: 0.335, flange: 0.052, shoulder: 0.045 },
};
const ROD = { half: ((DIM.tampon.barrel + DIM.tampon.plunger) / 2) * CM, r: DIM.tampon.radius * CM };
const PUFF = 0.0075;                  // how far an unloaded cushion stands above its collider
/** Half the width of a sheet's drawn outline, `x` from its middle: waisted, with round ends. */
const brim = (d: (typeof FLAT)['pad' | 'liner'], x: number): number => {
  const t = clamp((x / d.half - 0.07) / 0.52, 0, 1), end = x - d.half + d.lobe;
  return Math.min(d.waist + (d.lobe - d.waist) * t * t * (3 - 2 * t), end > 0 ? Math.sqrt(Math.max(0, d.lobe * d.lobe - end * end)) : d.lobe);
};

/**
 * Clear air straight below and above a point, among the pieces in `near`. Only something solid counts as above: film is
 * light enough to rest on film. Reads positions only; allocates nothing.
 */
function probe(x: number, y: number, z: number, softs: ReadonlyMap<number, Soft>): typeof gap {
  gap.below = Math.abs(x) < BASE.halfWidth && Math.abs(z) < BASE.halfDepth ? Math.max(0, y) : y + BASE.height; gap.above = 9; gap.onto = -1; gap.film = false;
  for (const p of near) {
    const dx = x - p.pos.x, dy = y - p.pos.y, dz = z - p.pos.z;
    if (Math.abs(dx) > 1.3 || Math.abs(dz) > 1.3) continue;
    const { x: a, y: b, z: c, w } = p.rot, uy = 1 - 2 * (a * a + c * c);
    let lo: number, hi: number, sag = 0, thin = false;                  // bottom and top of this piece at that column, from the point
    if (p.kind === 'tampon') {
      const ux = 2 * (a * b - w * c), uz = 2 * (b * c + w * a), ex = Math.abs(ux) * ROD.half + ROD.r, ey = Math.abs(uy) * ROD.half + ROD.r * Math.sqrt(Math.max(0, 1 - uy * uy)), ez = Math.abs(uz) * ROD.half + ROD.r;
      if (Math.abs(dx) > ex || Math.abs(dz) > ez) continue;
      lo = -ey - dy; hi = ey - dy;
    } else {
      if (Math.abs(uy) < 0.5) continue;
      const d = FLAT[p.kind], lx = Math.abs((1 - 2 * (b * b + c * c)) * dx + 2 * (a * b + w * c) * dy + 2 * (a * c - w * b) * dz), ly = 2 * (a * b - w * c) * dx + uy * dy + 2 * (b * c + w * a) * dz, zz = 2 * (a * c + w * b) * dx + 2 * (b * c - w * a) * dy + (1 - 2 * (a * a + b * b)) * dz, lz = Math.abs(zz), drop = Math.max(0, lx - d.core) * d.fall;
      const inside = lx < d.half ? brim(d, lx) - lz : -1, rise = Math.min(1, (inside - d.flange) / d.shoulder);
      let top: number, bottom: number;
      if (rise > 0) { top = 0.026 + (d.top + PUFF - 0.026) * Math.sqrt(rise * (2 - rise)) - drop; bottom = Math.min(0, 0.018 - drop); }
      else if (inside > 0) { thin = true; top = 0.026 - drop; bottom = -0.01 - drop; }
      else if (lz < d.span && lx < d.wing - 0.26 * lz - 6 * Math.max(0, lz - 0.66) ** 2) { const t = Math.max(0, (lz - 0.4) / 0.41), tip = softs.get(p.id)?.wings[zz > 0 ? 0 : 1].x ?? 0; thin = true; sag = tip * t * Math.sqrt(t); top = 0.028 + sag; bottom = 0.002 + sag; }
      else continue;
      lo = (uy > 0 ? bottom - ly : ly - top) * Math.abs(uy); hi = (uy > 0 ? top - ly : ly - bottom) * Math.abs(uy);
    }
    // Which of two wings is on top goes by the pads they belong to, not by how low either happens to hang just now.
    if ((lo + hi) / 2 < sag) { if (-hi < gap.below) { gap.below = Math.max(0, -hi); gap.onto = p.id; gap.film = thin; } } else if (!thin && lo < gap.above) gap.above = Math.max(0, lo);
  }
  return gap;
}

const ROWS = [[0.5, 0.119], [0.6, 0.341], [0.7, 0.626], [0.8, 0.964]] as const;    // how far out along a wing, and how much of the tip's hang that point has
const ACROSS = [-0.35, -0.175, 0, 0.175, 0.35];                                     // closer together than anything narrow enough to slip between them
const SKIN = 0.022;                                                                 // the film's own thickness and ripple, below the point it is probed from

/** Looks around one resting piece and tells its film and string how far they may hang. */
export function feel(s: Soft, p: Solid, all: readonly Solid[], softs: ReadonlyMap<number, Soft>): void {
  const { x: a, y: b, z: c, w } = p.rot, { x, y, z } = p.pos;
  near.length = 0;
  let above = 0;
  for (const q of all) {
    if (q.id === p.id) continue;
    if (!q.lost && q.pos.y > y + 0.01) above++;
    if (Math.abs(q.pos.x - x) < 2.4 && Math.abs(q.pos.y - y) < 1.6) near.push(q);
  }
  if (p.kind === 'tampon') { lay(s, x, y, z, -2 * (a * b - w * c), 2 * (a * a + c * c) - 1, -2 * (b * c + w * a), softs); return; }
  s.load.to = probe(x, y + 0.04, z, softs).above < 0.06 ? 1 - Math.exp(-0.5 - above * 0.2) : 0;
  if (p.kind !== 'pad') return;
  // A wing hangs until any part of it would touch, and lifts a little off whatever it lies on. One that something stands on stays flat and carries it.
  const xx = 1 - 2 * (b * b + c * c), xy = 2 * (a * b + w * c), xz = 2 * (a * c - w * b), zx = 2 * (a * c + w * b), zy = 2 * (b * c - w * a), zz = 1 - 2 * (a * a + b * b);
  for (let i = 0; i < 2; i++) {
    const wing = s.wings[i as 0 | 1], k = i ? -1 : 1;
    let most = LIMP, pinned = false, backed = 0;
    for (const [reach, share] of ROWS) for (const u of ACROSS) {
      const out = reach * k, g = probe(x + xx * u + zx * out, y + xy * u + zy * out + 0.014, z + xz * u + zz * out, softs);
      pinned ||= g.above < 0.045;
      most = Math.min(most, Math.max(share < 0.3 ? 0 : -0.03, (g.below - SKIN) / share));
      if (g.onto >= 0 && g.below < 0.2) backed++;
    }
    if (pinned) most = 0;
    wing.to = -most; wing.lo = Math.min(wing.x, -most); s.back[i as 0 | 1].to = backed / (ROWS.length * ACROSS.length);
  }
}
/** Ways the string may lie, most wanted first: which way it sets off, as an angle from the viewer round to +x, and how tightly it curls. */
const LANES = [[0.5, 0], [0.1, 0], [-0.35, 0], [0.9, 0], [-0.8, 0], [1.35, -1.2], [-1.35, 1.2], [0.9, 2.2]] as const;
const TIGHT = 0.015;                  // the most air allowed under string that is meant to be lying down
const AIR = 0.03;                     // the ground is looked for from this far above it
/** One candidate path: where it starts and at what height, its heading, its curl, and how far along it runs dead straight from. */
const path = { x: 0, y: 0, z: 0, way: 0, curl: 0, run: 0 };
/** How far the ground is below the string's first level, `d` along the path. -1 if something stands in the way. */
function under(d: number, softs: ReadonlyMap<number, Soft>): number {
  const { way, curl, run } = path, a = curl * Math.min(d, run), rest = Math.max(0, d - run), sin = Math.sin(a), cos = Math.cos(a);
  const on = (curl ? sin / curl : d - rest) + cos * rest, aside = (curl ? (1 - cos) / curl : 0) + sin * rest;
  const g = probe(path.x + Math.sin(way) * on - Math.cos(way) * aside, path.y, path.z + Math.cos(way) * on + Math.sin(way) * aside, softs);
  return g.above < 0.02 ? -1 : g.below - AIR + (g.film ? 0.008 : 0);
}
/**
 * Lays the string out from the plunger's open end, which points along (ox, oy, oz). It follows each path in turn over the
 * edges it meets, as many as two, and takes the first that keeps it on something all the way or lets it hang free.
 */
function lay(s: Soft, x: number, y: number, z: number, ox: number, oy: number, oz: number, softs: ReadonlyMap<number, Soft>): void {
  const flat = Math.hypot(ox, oz) > 0.5, mouth = y + oy * ROD.half + 0.004;
  path.x = x + ox * (ROD.half + 0.045); path.z = z + oz * (ROD.half + 0.045);
  const down = probe(path.x, mouth, path.z, softs), below = down.below - 0.004 + (down.film ? 0.008 : 0);
  path.y = mouth - 0.004 - below + AIR;
  s.drop.to = Math.min(DROP, below - CORD.r);
  s.drop.hi = Math.max(s.drop.to, s.drop.x - 0.2);                              // ground coming up folds the string at once, or it would dive through
  const spare = CORD.length - Math.max(0, below) - (flat ? 0.055 : 0), was = s.lane;
  if (spare < 0.12) return;
  for (let k = -1, best = 1; k < LANES.length; k++) {
    if (k === was) continue;
    const lane = k < 0 ? was : k, [turn, curl] = LANES[lane]!;
    // A tampon lying down lets its string out along the ground, so there the angle is measured from the plunger, round towards the viewer.
    path.way = flat ? Math.atan2(ox, oz) + (ox < 0 ? turn : -turn) : turn + s.phase * 0.1; path.curl = curl; path.run = LOOSE;
    let run = LOOSE, fall = DEEP, on = LOOSE, off = DEEP, slope = 0, miss = 0;
    for (let d = 0.08, level = 0.06; d < spare; d += 0.02) {
      const c = under(d, softs);
      if (c < -0.025) { miss = 1; break; }
      if (c > TIGHT) { path.run = run = Math.max(0.06, level - 0.02); break; }
      if (c < 0.004) level = d;
    }
    if (run < spare && !miss) {
      const land = run + 0.09, c = under(land + 0.02, softs), left = spare - run - 0.07 - c;
      if (c < 0) miss = 1;
      else if (left > 0.03) {
        const tip = (under(land + 0.05, softs) - c) / 0.03;
        fall = c; slope = tip > 0 && tip < 0.4 ? tip : 0;                     // any steeper is the next edge, not a slope
        for (let e = 0.04; e < left; e += 0.02) {
          const gap = under(land + e, softs) - c - slope * e;
          if (gap > TIGHT) { on = e - 0.02; off = Math.min(DEEP, gap + 0.01); break; }
          if (gap < -0.03) { miss = 1; break; }
        }
        // What it lands on after the second edge must hold it up to the end.
        if (off < left - on) miss = Math.max(miss, Math.abs(under(run + 0.16 + left - off, softs) - c - slope * on - off));
      }
    }
    if (miss >= best) continue;
    best = miss; s.lane = lane; s.head(run, fall, on, off, path.way, curl, slope);
    if (miss < TIGHT) return;
  }
}
