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
const DROP = 0.58;                    // enough clear air for the whole string to hang

/** Everything about one piece that is only for show: how squashed it is, where its wings and string are. */
export class Soft {
  readonly squash = new Spring(420, 15, -0.12, 0.45);
  readonly bulge = new Spring(420, 16, -0.012, 0.035);
  readonly load = new Spring(90, 18, 0, 1);
  readonly wings = [new Spring(300, 15, -LIMP, 0.17), new Spring(300, 15, -LIMP, 0.17)] as const;
  readonly ends = new Spring(420, 20, -0.004, 0.05);
  readonly sway = [new Spring(42, 2.6, -0.9, 0.9), new Spring(42, 2.6, -0.9, 0.9)] as const;
  readonly drop = new Spring(260, 26, 0, 1);
  flutter = 0;
  phase = 0;
  /** How far the picture was from the truth when the hand let go. It fades, so letting go never makes a piece jump. */
  readonly slip = { x: 0, y: 0, tilt: 0 };
  private lx = NaN; private ly = 0; private vx = 0; private vy = 0;

  constructor(readonly kind: Kind) { this.settle(); }
  settle(): void { for (const w of this.wings) { w.to = -LIMP * 0.75; w.rest(); } this.drop.to = DROP; this.drop.rest(); }
  /** Carries the hand's motion over to the piece that was let go. */
  take(o: Soft): void {
    this.wings[0].copy(o.wings[0]); this.wings[1].copy(o.wings[1]); this.ends.copy(o.ends); this.sway[0].copy(o.sway[0]); this.sway[1].copy(o.sway[1]); this.drop.copy(o.drop);
    this.flutter = o.flutter; this.phase = o.phase; this.lx = o.lx; this.ly = o.ly; this.vx = o.vx; this.vy = o.vy;
  }
  /** Where the piece is drawn this frame. Returns true while anything is still moving. */
  step(x: number, y: number, dt: number): boolean {
    if (dt <= 0) return true;
    const fade = Math.exp(-dt * 16), slip = this.slip, slipping = Math.abs(slip.x) + Math.abs(slip.y) + Math.abs(slip.tilt) > 2e-3;
    if (slipping) { slip.x *= fade; slip.y *= fade; slip.tilt *= fade; } else slip.x = slip.y = slip.tilt = 0;
    if (Number.isNaN(this.lx)) { this.lx = x; this.ly = y; }
    const vx = (x - this.lx) / dt, vy = (y - this.ly) / dt, ax = clamp(vx - this.vx, -6, 6), ay = clamp(vy - this.vy, -6, 6), speed = Math.hypot(vx, vy);
    this.lx = x; this.ly = y; this.vx = vx; this.vy = vy;
    if (this.kind === 'tampon') {
      this.sway[0].v -= ax * 0.55; this.sway[1].v += ax * 0.12; this.sway[0].to = clamp(-vx * 0.08, -0.5, 0.5);
      for (const s of this.sway) s.step(dt);
      this.drop.step(dt);
      return slipping || !(this.sway[0].calm && this.sway[1].calm && this.drop.calm);
    }
    // Falling air lifts the film; stopping throws it down.
    const lift = clamp(-vy * 0.03, -0.03, 0.15);
    for (const w of this.wings) { const to = w.to; w.to = to + lift; w.v -= ay * 0.42; w.step(dt); w.to = to; }
    this.ends.to = clamp(-vy * 0.007, 0, 0.03); this.ends.v -= ay * 0.06;
    this.ends.step(dt); this.squash.step(dt); this.bulge.step(dt); this.load.step(dt);
    this.flutter = Math.max(this.flutter * Math.exp(-dt * 4.5), Math.min(0.014, speed * 0.0045));
    return slipping || !(this.flutter < 4e-4 && this.squash.calm && this.bulge.calm && this.load.calm && this.ends.calm && this.wings[0].calm && this.wings[1].calm);
  }
}

/** What the probe needs to know about a piece. Matches the simulation's Piece. */
interface Solid { id: number; kind: Kind; pos: { x: number; y: number; z: number }; rot: Quat; lost: boolean }
export const gap = { below: 0, above: 0, onto: -1 };

const FLAT = {
  pad: { half: (DIM.pad.length / 2) * CM, core: (DIM.pad.core / 2) * CM, side: (DIM.pad.width / 2) * CM, top: DIM.pad.centre * CM, fall: DIM.pad.rise / ((DIM.pad.length - DIM.pad.core) / 2), wing: (DIM.pad.wingLength / 2) * CM, span: (DIM.pad.span / 2) * CM },
  liner: { half: (DIM.liner.length / 2) * CM, core: (DIM.liner.core / 2) * CM, side: (DIM.liner.width / 2) * CM, top: DIM.liner.centre * CM, fall: DIM.liner.rise / ((DIM.liner.length - DIM.liner.core) / 2), wing: 0, span: 0 },
};
const ROD = { half: ((DIM.tampon.barrel + DIM.tampon.plunger) / 2) * CM, r: DIM.tampon.radius * CM };

/** Clear air straight below and above a point, ignoring one piece. Reads positions only; allocates nothing. */
function probe(all: readonly Solid[], x: number, y: number, z: number, self: number, softs: ReadonlyMap<number, Soft>): typeof gap {
  gap.below = Math.abs(x) < BASE.halfWidth && Math.abs(z) < BASE.halfDepth ? Math.max(0, y) : y + BASE.height; gap.above = 9; gap.onto = -1;
  for (const p of all) {
    if (p.id === self) continue;
    const dx = x - p.pos.x, dy = y - p.pos.y, dz = z - p.pos.z;
    if (Math.abs(dx) > 1.3 || Math.abs(dz) > 1.3) continue;
    const { x: a, y: b, z: c, w } = p.rot, uy = 1 - 2 * (a * a + c * c);
    let lo: number, hi: number;                                        // bottom and top of this piece at that column, from the point
    if (p.kind === 'tampon') {
      const ux = 2 * (a * b - w * c), uz = 2 * (b * c + w * a), ex = Math.abs(ux) * ROD.half + ROD.r, ey = Math.abs(uy) * ROD.half + ROD.r * Math.sqrt(Math.max(0, 1 - uy * uy)), ez = Math.abs(uz) * ROD.half + ROD.r;
      if (Math.abs(dx) > ex || Math.abs(dz) > ez) continue;
      lo = -ey - dy; hi = ey - dy;
    } else {
      if (Math.abs(uy) < 0.5) continue;
      const d = FLAT[p.kind], lx = Math.abs((1 - 2 * (b * b + c * c)) * dx + 2 * (a * b + w * c) * dy + 2 * (a * c - w * b) * dz), ly = 2 * (a * b - w * c) * dx + uy * dy + 2 * (b * c + w * a) * dz, zz = 2 * (a * c + w * b) * dx + 2 * (b * c - w * a) * dy + (1 - 2 * (a * a + b * b)) * dz, lz = Math.abs(zz);
      let top: number, bottom = 0;
      if (lx < d.half && lz < d.side) { const drop = Math.max(0, lx - d.core) * d.fall; top = d.top - drop; bottom = Math.min(0, 0.018 - drop); }
      else if (lx < d.wing && lz < d.span) { const t = Math.max(0, (lz - 0.4) / 0.41), hang = (softs.get(p.id)?.wings[zz > 0 ? 0 : 1].x ?? 0) * t * Math.sqrt(t); top = 0.026 + hang; bottom = 0.008 + hang; }
      else continue;
      lo = (uy > 0 ? bottom - ly : ly - top) * Math.abs(uy); hi = (uy > 0 ? top - ly : ly - bottom) * Math.abs(uy);
    }
    if ((lo + hi) / 2 < 0) { if (-hi < gap.below) { gap.below = Math.max(0, -hi); gap.onto = p.id; } } else if (lo < gap.above) gap.above = Math.max(0, lo);
  }
  return gap;
}

/** Looks around one resting piece and tells its film and string how far they may hang. */
export function feel(s: Soft, p: Solid, all: readonly Solid[], softs: ReadonlyMap<number, Soft>): void {
  const { x: a, y: b, z: c, w } = p.rot, { x, y, z } = p.pos;
  if (p.kind === 'tampon') {
    s.drop.to = Math.min(DROP, probe(all, x - 2 * (a * b - w * c) * ROD.half, y - (1 - 2 * (a * a + c * c)) * ROD.half + 0.004, z - 2 * (b * c + w * a) * ROD.half, p.id, softs).below);
    return;
  }
  let above = 0;
  for (const q of all) if (q.id !== p.id && !q.lost && q.pos.y > y + 0.01) above++;
  s.load.to = probe(all, x, y + 0.04, z, p.id, softs).above < 0.06 ? 1 - Math.exp(-0.5 - above * 0.2) : 0;
  if (p.kind !== 'pad') return;
  // Two feelers per wing, half way out and at the tip. A wing something stands on stays flat and carries it.
  const zx = 2 * (a * c + w * b), zy = 2 * (b * c - w * a), zz = 1 - 2 * (a * a + b * b);
  for (let i = 0; i < 2; i++) {
    const wing = s.wings[i as 0 | 1], k = i ? -1 : 1;
    let most = LIMP;
    for (const [out, share] of FEELERS) {
      const g = probe(all, x + zx * out * k, y + zy * out * k + 0.014, z + zz * out * k, p.id, softs);
      if (g.above < 0.045) most = 0;
      most = Math.min(most, Math.max(0, g.below - 0.012) / share);
    }
    wing.to = -most; wing.lo = Math.min(wing.x, -most);
  }
}
const FEELERS = [[0.6, 0.35], [0.79, 0.93]] as const;
