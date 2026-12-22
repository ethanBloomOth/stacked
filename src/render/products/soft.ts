import { BASE, CM } from '../../sim/params';
import { DIM, type Kind, type Quat } from '../../sim/pieces';

const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
/** A steady angle for each piece, so no two flutter or curl alike. Never zero. */
export const turnOf = (id: number): number => { const a = ((id * 0.618) % 1) * 1.6 - 0.8; return a + Math.sign(a || 1) * 0.15; };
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
const WIDE = 1.5;              // wider than any sheet, so a cover that wide leaves no edge bare
const BRISK = 0.5;            // moving faster than this, a sheet no longer seals what it lies on
const DROP = 0.66;                    // enough clear air for the whole string to hang
/** Past its touchdown the string is a chain of short links, each dipping by its own angle, so it can follow any ground. */
export const CORD = { length: 0.68, r: 0.0125, link: 0.064, links: 11 };

/** Everything about one piece that is only for show: how squashed it is, where its wings and string are. */
export class Soft {
  readonly squash = new Spring(420, 15, -0.12, 0.45);
  readonly bulge = new Spring(420, 16, -0.012, 0.035);
  readonly load = new Spring(90, 18, 0, 1);
  readonly wings = [new Spring(300, 15, -LIMP, 0.17), new Spring(300, 15, -LIMP, 0.17)] as const;
  readonly ends = new Spring(420, 20, -0.004, 0.05);
  readonly sway = [new Spring(42, 2.6, -0.9, 0.9), new Spring(42, 2.6, -0.9, 0.9)] as const;
  readonly drop = new Spring(260, 26, -0.03, 1);
  /** Where the string goes once it touches down: its heading, its curl, then the dip of each link. */
  readonly trail = Array.from({ length: 2 + CORD.links }, () => new Spring(160, 24, -8, 8));
  lane = 0;                           // which way of lying it settled on last. It keeps to that while it can
  /** How much cotton is close behind each wing. Film shows what is behind it. */
  readonly back = [new Spring(60, 16, 0, 1), new Spring(60, 16, 0, 1)] as const;
  /** How much of its width has a sheet lying right on top, from this z to that one: first where that starts at the -x end, the middle and the +x end, then where it stops. */
  readonly over = Array.from({ length: 6 }, () => new Spring(90, 18, -WIDE, WIDE));
  /** From where to where along its length that sheet lies, as a share of half the length. The other way round, two sheets leave the stretch between bare. */
  readonly along = [new Spring(90, 18, -WIDE, WIDE), new Spring(90, 18, -WIDE, WIDE)] as const;
  /** How well it is covered: 1 while the sheets on top lie still, nothing once anything slides. */
  sealed = 0; seal = false; speed = 0;
  readonly lids: Soft[] = [];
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
    this.hang(); this.drop.rest(); this.trail[0]!.to = 0.5; this.trail[0]!.rest();
  }
  /** Nothing under the string: it hangs its whole length. */
  hang(): void { this.drop.to = DROP; this.drop.hi = 1; }
  /** Carries the hand's motion over to the piece that was let go. */
  take(o: Soft): void {
    this.wings[0].copy(o.wings[0]); this.wings[1].copy(o.wings[1]); this.ends.copy(o.ends); this.sway[0].copy(o.sway[0]); this.sway[1].copy(o.sway[1]); this.drop.copy(o.drop);
    this.flutter = o.flutter; this.phase = o.phase; this.lx = o.lx; this.ly = o.ly; this.vx = o.vx; this.vy = o.vy;
    this.drop.hi = o.drop.hi; this.lane = o.lane; for (let i = 0; i < this.trail.length; i++) this.trail[i]!.copy(o.trail[i]!);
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
    this.ends.step(dt); this.squash.step(dt); this.bulge.step(dt); this.load.step(dt);
    let calm = true;
    for (const s of this.back) { s.step(dt); calm &&= s.calm; }
    // A new cover is measured before it shades anything, so its shade never slides in from the side.
    for (const s of this.over) { if (this.sealed) s.step(dt); else s.rest(); calm &&= s.calm; }
    for (const s of this.along) { if (this.sealed) s.step(dt); else s.rest(); calm &&= s.calm; }
    this.speed = speed;
    const shut = this.seal && speed < BRISK && this.lids.every((l) => l.speed < BRISK) ? 1 : 0, still = Math.abs(this.sealed - shut) < 0.004;
    this.sealed = still ? shut : shut + (this.sealed - shut) * Math.exp(-dt * (shut ? 14 : 34)); calm &&= still;
    this.flutter = Math.max(this.flutter * Math.exp(-dt * 4.5), Math.min(0.014, speed * 0.0045));
    return slipping || !(calm && this.flutter < 4e-4 && this.squash.calm && this.bulge.calm && this.load.calm && this.ends.calm && this.wings[0].calm && this.wings[1].calm);
  }
}

/** What the probe needs to know about a piece. Matches the simulation's Piece. */
interface Solid { id: number; kind: Kind; pos: { x: number; y: number; z: number }; rot: Quat; lost: boolean }
const gap = { below: 0, above: 0, roof: false, onto: -1, under: -1, film: false };
const near: Solid[] = [];             // what the piece being looked at could touch. Filled once, then probed many times.

export const FLAT = {
  pad: { half: (DIM.pad.length / 2) * CM, core: (DIM.pad.core / 2) * CM, top: DIM.pad.centre * CM, fall: DIM.pad.rise / ((DIM.pad.length - DIM.pad.core) / 2), wing: 0.496, span: (DIM.pad.span / 2) * CM, waist: 0.4, lobe: 0.47, flange: 0.08, shoulder: 0.072, lip: 0.019, sole: 0.018 },
  liner: { half: (DIM.liner.length / 2) * CM, core: (DIM.liner.core / 2) * CM, top: DIM.liner.centre * CM, fall: DIM.liner.rise / ((DIM.liner.length - DIM.liner.core) / 2), wing: 0, span: 0, waist: 0.26, lobe: 0.335, flange: 0.052, shoulder: 0.045, lip: 0.008, sole: 0.004 },
};
const ROD = { half: ((DIM.tampon.barrel + DIM.tampon.plunger) / 2) * CM, r: DIM.tampon.radius * CM };
const PUFF = 0.0075;                  // how far an unloaded cushion stands above its collider
const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** How far a point `x` and `z` from a sheet's middle is inside its drawn outline: waisted, with round ends. */
const inset = (d: (typeof FLAT)['pad' | 'liner'], x: number, z: number): number => {
  const end = x - d.half + d.lobe, side = d.waist + (d.lobe - d.waist) * smooth(0.07, 0.59, x / d.half) - z;
  return end > 0 ? Math.min(side, d.lobe - Math.hypot(end, z)) : side;
};

/**
 * Clear air straight below and above a point, among the pieces in `near`. Only something solid counts as above: film is
 * light enough to rest on film. Reads positions only; allocates nothing.
 */
function probe(x: number, y: number, z: number, softs: ReadonlyMap<number, Soft>): typeof gap {
  gap.below = Math.abs(x) < BASE.halfWidth && Math.abs(z) < BASE.halfDepth ? Math.max(0, y) : y + BASE.height; gap.above = 9; gap.roof = false; gap.onto = -1; gap.film = false;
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
      const d = FLAT[p.kind], lx = Math.abs((1 - 2 * (b * b + c * c)) * dx + 2 * (a * b + w * c) * dy + 2 * (a * c - w * b) * dz), ly = 2 * (a * b - w * c) * dx + uy * dy + 2 * (b * c + w * a) * dz, zz = 2 * (a * c + w * b) * dx + 2 * (b * c - w * a) * dy + (1 - 2 * (a * a + b * b)) * dz, lz = Math.abs(zz), drop = Math.max(0, lx - d.core + 0.04) * d.fall;
      const inside = inset(d, lx, lz), sole = Math.min(0, d.sole - drop), lip = sole + d.lip - (p.kind === 'pad' ? 0.007 * smooth(0.39, 0.56, lx) : 0);
      let top: number, bottom: number;
      if (inside > 0) {
        // The same curve the models are sculpted with: crimped film at the rim, then a shoulder, longer at the ends, up to the face.
        const rise = clamp((inside - d.flange) / (d.shoulder * (1 + 1.7 * smooth(0.68, 0.96, lx / d.half))), 0, 1);
        thin = rise === 0; bottom = thin ? sole - 0.01 : sole; top = lip + (d.top + PUFF - drop - lip) * Math.sqrt(rise * (2 - rise));
      }
      else if (lx < d.wing - 0.26 * lz + 14 * Math.max(0, 0.53 - lz) ** 2 && lz < d.span - 3.3 * lx ** 3) {
        const tip = softs.get(p.id)?.wings[zz > 0 ? 0 : 1].x ?? 0, t = Math.max(0, (lz - 0.4) / 0.41);
        thin = true; sag = tip * t * Math.sqrt(t); top = 0.021 + sag; bottom = 0.002 + sag;
      }
      else continue;
      lo = (uy > 0 ? bottom - ly : ly - top) * Math.abs(uy); hi = (uy > 0 ? top - ly : ly - bottom) * Math.abs(uy);
    }
    // Which of two wings is on top goes by the pads they belong to, not by how low either happens to hang just now.
    if ((lo + hi) / 2 < sag) { if (-hi < gap.below) { gap.below = Math.max(0, -hi); gap.onto = p.id; gap.film = thin; } } else if (!thin && lo < gap.above) { gap.above = Math.max(0, lo); gap.roof = p.kind !== 'tampon'; gap.under = p.id; }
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
  const xx = 1 - 2 * (b * b + c * c), xy = 2 * (a * b + w * c), xz = 2 * (a * c - w * b), zx = 2 * (a * c + w * b), zy = 2 * (b * c - w * a), zz = 1 - 2 * (a * a + b * b);
  const { half, waist } = FLAT[p.kind], side = waist - 0.1;
  const roofed = (u: number, v: number): boolean => {
    const g = probe(x + xx * u + zx * v, y + xy * u + zy * v + 0.03, z + xz * u + zz * v, softs);
    if (!g.roof || g.above >= 0.08) return false;
    const lid = softs.get(g.under);
    if (lid && !s.lids.includes(lid)) s.lids.push(lid);
    return true;
  };
  s.lids.length = 0;
  let kept = -1;
  for (let i = 0; i < 3; i++) {
    // Asked along both sides and down the middle, because what lies on top may be off to one side.
    let from = WIDE, to = -WIDE;
    for (let k = -1; k < 2; k++) if (roofed((i - 1) * 0.7 * half, k * side)) { from = Math.min(from, k < 0 ? -WIDE : (k - 0.5) * side); to = k > 0 ? WIDE : (k + 0.5) * side; }
    if (from > to) continue;
    // Where a sheet stops is asked further down. Until there it is as wide as at the nearest place it was met.
    for (let j = kept + 1; j < 3; j++) { s.over[j]!.to = from; s.over[j + 3]!.to = to; }
    kept = i;
  }
  s.seal = kept >= 0;
  if (s.seal) reach(s, (u) => roofed(u * half, 0) || roofed(u * half, side) || roofed(u * half, -side));
  if (p.kind !== 'pad') return;
  // A wing hangs until any part of it would touch, and lifts a little off whatever it lies on. One that something stands on stays flat and carries it.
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
const STEPS = 9, FAR = 0.84;          // how many places along a sheet are asked for a cover, out to where its end starts to round off
/** Finds where along a sheet its cover starts and stops, to a few millimetres. */
function reach(s: Soft, roofed: (u: number) => boolean): void {
  const at = (n: number): number => (n / (STEPS - 1)) * 2 * FAR - FAR;
  const edge = (yes: number, no: number): number => { for (let i = 0; i < 3; i++) { const mid = (yes + no) / 2; if (roofed(mid)) yes = mid; else no = mid; } return yes; };
  let first = -1, last = -1, open = -1, shut = -1;                       // the first and last place covered, and the bare stretch between them
  for (let n = 0; n < STEPS; n++) {
    if (!roofed(at(n))) { if (first >= 0 && open < 0) open = n; continue; }
    if (first < 0) first = n; else if (open > 0 && shut < 0) shut = n;
    last = n;
  }
  if (first < 0) { s.seal = false; return; }
  const [from, to] = s.along;
  if (shut > 0 && first === 0 && last === STEPS - 1) { to.to = edge(at(open - 1), at(open)); from.to = edge(at(shut), at(shut - 1)); }
  else { from.to = first ? edge(at(first), at(first - 1)) : -WIDE; to.to = last < STEPS - 1 ? edge(at(last), at(last + 1)) : WIDE; }
}
/** Ways the string may lie, most wanted first: which way it sets off, as an angle from the viewer round to +x, and how tightly it curls. */
const LANES = [[0.5, 0], [0.1, 0], [-0.35, 0], [0.9, 0], [-0.8, 0], [1.35, -1.2], [-1.35, 1.2], [0.9, 2.2]] as const;
const AIR = 0.03;                     // the ground is looked for from this far above it
const SIDES = [-0.016, 0.016];        // both edges of the string: running aslant over something, the first side to meet it holds it up
const FINE = 0.025;                   // how often the ground is looked at along the way
const CLIMB = -0.7;                   // the steepest rise a string is laid up
const start = { x: 0, y: 0, z: 0 };
const ground = new Float32Array(Math.ceil((CORD.link * CORD.links) / FINE) + 2), dips = new Float32Array(CORD.links);

/** Fills `ground` with how far below the string's first level things are along one way of lying. Something standing in the way counts as a wall. */
function survey(way: number, curl: number, reach: number, softs: ReadonlyMap<number, Soft>): void {
  const sin = Math.sin(way), cos = Math.cos(way);
  let before = 0, film = false;
  for (let i = 0; i < ground.length; i++) {
    const d = i * FINE, a = curl * d, wave = 0.013 * Math.sin(d * 17) * Math.min(1, d * 5);
    let top = 9, thin = false;
    if (d <= reach + FINE) for (const side of SIDES) {
      const on = (curl ? Math.sin(a) / curl : d) - Math.sin(a) * (side + wave), aside = (curl ? (1 - Math.cos(a)) / curl : 0) + Math.cos(a) * (side + wave);
      const g = probe(start.x + sin * on - cos * aside, start.y, start.z + cos * on + sin * aside, softs);
      thin ||= g.film; top = Math.min(top, g.above < 0.02 || !g.below ? -1 : g.below - AIR);
    } else top = before;
    // A cliff is held one step longer, so a string rounding it passes outside the edge and never through it.
    ground[i] = top - before > (film ? 0.015 : 0.045) ? before : top;
    before = top; film = thin;
  }
}
/** Would a link leaving (d, h) at this dip stay above the ground? */
function clears(d: number, h: number, dip: number): boolean {
  const on = Math.cos(dip) * CORD.link, down = Math.sin(dip) * CORD.link;
  // The curve through the joints bows out a little where the string bends, so a link's middle may cut a corner by that much.
  for (let k = 1; k <= 3; k++) {
    const at = (d + (on * k) / 3) / FINE, i = Math.floor(at), a = ground[i]!, b = ground[i + 1]!;
    if (h + (down * k) / 3 > a + (b - a) * (at - i) + (k < 3 ? 0.007 : 0.001)) return false;
  }
  return true;
}
const BEND = 0.8;                     // how much further down than the last one a link may dip: cotton rounds a corner, wire folds at it
/** Lets the string down link by link, each as steeply as the ground and its own stiffness allow. Returns how much of its `reach` lies well: less if it
 * came up against something, and a little less if its end is left sticking out over an edge, neither lying nor hanging. */
function drape(reach: number): number {
  const end = Math.min(CORD.links, Math.ceil(reach / CORD.link)) - 1;
  let d = 0, h = 0, last = 0, juts = 0;
  for (let i = 0; i < CORD.links; i++) {
    const most = Math.min(Math.PI / 2, last + BEND);
    let dip = most;
    while (dip > CLIMB && !clears(d, h, dip)) dip -= 0.12;
    if (dip <= CLIMB) { dips.fill(0, i); return i * CORD.link; }
    for (let step = 0.06; step > 0.005; step /= 2) if (clears(d, h, dip + step)) dip += step;
    dips[i] = last = dip = Math.min(dip, most); d += Math.cos(dip) * CORD.link; h += Math.sin(dip) * CORD.link;
    if (i === end && dip < BEND && ground[Math.min(ground.length - 1, Math.round(d / FINE))]! - h > 0.03) juts = 0.1;
  }
  return reach - juts;
}
/** Lays the string out from the plunger's open end, which points along (ox, oy, oz). Of the ways it could go, it takes the first with nothing standing in it. */
function lay(s: Soft, x: number, y: number, z: number, ox: number, oy: number, oz: number, softs: ReadonlyMap<number, Soft>): void {
  const flat = Math.hypot(ox, oz) > 0.5, mouth = y + oy * ROD.half + 0.004;
  start.x = x + ox * (ROD.half + 0.045); start.z = z + oz * (ROD.half + 0.045);
  const down = probe(start.x, mouth, start.z, softs), below = down.below - 0.004;
  start.y = mouth - 0.004 - below + AIR;
  s.drop.to = Math.min(DROP, below - CORD.r);
  s.drop.hi = Math.max(s.drop.to, s.drop.x - 0.2);                              // ground coming up folds the string at once, or it would dive through
  const spare = CORD.length - Math.max(0, below) - (flat ? 0.055 : 0), was = s.lane, hand = s.phase < 0 ? -1 : 1, bow = Math.sin(s.phase * 23);
  if (spare < 0.12) return;
  for (let k = -1, best = -1; k < LANES.length && best < spare; k++) {
    if (k === was) continue;
    const lane = k < 0 ? was : k, side = flat ? (ox < 0 ? 1 : -1) : hand, turn = LANES[lane]![0] * side + s.phase * (flat ? 0.2 : 0.4), curl = LANES[lane]![1] * side + bow;
    // A tampon lying down lets its string out along the ground, so there the angle is measured from the plunger, round towards the viewer.
    // Standing, half of them favour the left and half the right. Each bows its own way, so a tower's strings never fall in step.
    const way = flat ? Math.atan2(ox, oz) + turn : turn;
    survey(way, curl, spare, softs);
    const laid = drape(spare);
    if (laid <= best) continue;
    best = laid; s.lane = lane; s.trail[0]!.to = way; s.trail[1]!.to = curl;
    for (let i = 0; i < CORD.links; i++) s.trail[i + 2]!.to = dips[i]!;
  }
}
