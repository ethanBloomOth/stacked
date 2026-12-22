import * as THREE from 'three';
import { BASE, PHYS, RULES } from '../sim/params';
import type { Piece } from '../sim/world';
import { FRONT, HOIST } from './fx';
import { letGo } from './room/shared';
import type { Stage } from './stage';

export type Shot = 'title' | 'play' | 'fall';
interface Pose { x: number; y: number; w: number; yaw: number; pitch: number; fov: number }
const pose = (): Pose => ({ x: 0, y: 0, w: 4.4, yaw: 0.3, pitch: 0.15, fov: 24 });

/** A damped spring solved exactly, so 30, 60 and 120 Hz all draw the same curve. */
class Spring {
  v = 0;
  constructor(public x = 0) {}
  to(target: number, dt: number, w: number, z: number): number {
    const d = this.x - target, e = Math.exp(-Math.min(z, 1) * w * dt);
    if (z >= 1) { const b = this.v + w * d; this.x = target + e * (d + b * dt); this.v = e * (b - w * (d + b * dt)); return this.x; }
    const wd = w * Math.sqrt(1 - z * z), b = (this.v + z * w * d) / wd, c = Math.cos(wd * dt), s = Math.sin(wd * dt);
    this.x = target + e * (d * c + b * s);
    this.v = e * ((b * wd - z * w * d) * c - (d * wd + z * w * b) * s);
    return this.x;
  }
  set(x: number): void { this.x = x; this.v = 0; }
}
const ease = (dt: number, rate: number): number => 1 - Math.exp(-dt * rate);
/** On its way down, half a unit a second or more. */
const sinks = (p: Piece): boolean => (p.prevPos.y - p.pos.y) * PHYS.hz > 0.5;
const smooth = (k: number): number => k * k * (3 - 2 * k);
/** In and out with a small crouch before the move and a small overshoot after it. */
const crane = (k: number): number => { const c = 0.95; return k < 0.5 ? ((2 * k) ** 2 * ((c + 1) * 2 * k - c)) / 2 : ((2 * k - 2) ** 2 * ((c + 1) * (2 * k - 2) + c) + 2) / 2; };

const HEAD = RULES.hover + 0.95 + 0.1 + HOIST;   // stack top to the crown of the tallest thing that can be held: a standing tampon
const AIR = 8;                           // CSS px between that crown and the last line of the height readout
const CHASE = 5.4, LEAD = 2 / CHASE;     // how quickly the view goes after the top, and the seconds that trails a steady fall by. It looks that far ahead of a falling pile, so it goes down level with it
const CROWN = 0.5;                       // where the top of a fall sits, -1 to 1 up the screen, unless the readout comes down further than that
const BEAT = 0.34;                       // seconds the frame keeps its size before it opens up on a collapse. It is on its way down from the first of them
const PAD = 1.2;                         // half the longest thing that can be held
const RULER = 56, METER = 24;            // CSS px it stays clear of on the left, for the ruler's figures, and on the right, for the lean meter
const TIGHT = 0.045;                     // how much closer the view comes to a stack that is about to go
const LEAN = 0.09;                       // world units a leaning stack's breathing and tilt can carry the edge of a held piece, at the very most
const STAY = 0.45;                       // seconds after a piece is let go before the view goes home anyway. One that lands sends it home at once
const EYE = -2.8, CLEAR = 14;            // title: the camera's own height, about knee high, and the least air around the machine in CSS px
const NEAR = 1.06, WIDE = 3.5;           // at that angle the nearest corner is drawn this much bigger, and the machine is this wide
const TALL = BASE.height * NEAR, SIGHT = 9.65; // its height on screen, and how far above its foot the wall photo still covers the frame
const YAW = 0.37, PIP = 84, REACH = 28;  // its angle, and the CSS px Pip needs above the crown and to either side of her feet
/** Where Pip stands on the title machine, in the room's own units. */
export const PERCH = new THREE.Vector3(BASE.halfWidth - 0.11, -0.015, BASE.halfDepth - 0.03);
const BESIDE = PERCH.x * Math.cos(YAW) - PERCH.z * Math.sin(YAW) + 0.1;   // how far right of the machine's middle that looks. Near things are drawn bigger

/** Follows the stack top: a little late, a little past, then still. Sways only when the stack really does. */
export class Rig {
  readonly look = new THREE.Vector3();
  shot: Shot = 'title';
  /** Far edge of the held piece, signed. 0 when there is none. The view gives way to it just enough to keep it on screen. */
  hand = 0;
  /** The last line of the height readout, CSS px from the top. */
  foot = 0;
  private calm = matchMedia('(prefers-reduced-motion: reduce)');
  private now = pose(); private from = pose(); private live = pose();
  private k = 1; private secs = 1; private wait = 0; private t = 0; private seen = 0;
  private top = new Spring(); private wide = new Spring(4.4); private home = new Spring(); private kick = new Spring(); private swell = new Spring(); private sink = new Spring();
  private edge = 0; private holding = false; private stay = 0; private crest = 0; private standing = false;
  private tension = 0; private roll = 0; private shake = 0; private shiver = 0;
  private drop = 0; private since = 9; private air = false; private down: Piece | null = null;

  /** Where the title machine stands: CSS px per world unit, its crown, its step to the right, and the screen size that was worked out for. */
  private room = { unit: 80, top: 0, shift: 0, w: 0, h: 0 };

  constructor(private stage: Stage) { stage.camera.layers.enable(FRONT); }

  /** Change shot. Whatever is on screen now is the start of the move, so nothing ever jumps. */
  cut(shot: Shot, beat = 0): void {
    Object.assign(this.from, this.now);
    this.secs = shot === 'fall' ? 1.25 : this.shot === 'title' ? 1.1 : 0.85;
    this.k = 0; this.wait = beat * BEAT; this.hand = 0; this.t = shot === 'title' ? 0 : this.t;
    if (shot === 'fall') { this.crest = this.seen; this.standing = !beat; this.sink.x = this.now.y; this.sink.v = this.top.v; }
    if (shot === 'play') { this.seen = this.drop = 0; this.down = null; this.top.set(0); this.wide.set(this.spanAt(0)); this.home.set(0); this.edge = this.stay = 0; this.tension = 0; }
    this.shot = shot;
  }
  /** `top` is what to keep in frame: the stack top in play, the highest thing still in the air in a fall. `gone`: the piece in the hand has been let go of, and is already falling. */
  update(dt: number, top: number, danger: number, dir: number, pieces?: readonly Piece[], gone = false): void {
    const s = this.stage, tall = s.height / s.width, still = this.calm.matches ? 0.06 : 1;
    const last = pieces?.[pieces.length - 1];
    this.t += dt; this.since += dt;
    if (last && last.landed && last !== this.down) { this.down = last; this.since = this.stay = 0; }
    this.air = gone || (!!last && !last.landed && !last.lost);
    if (this.shot === 'title') this.title(tall, still); else if (this.shot === 'play') this.play(dt, top, still, pieces); else this.fall(top, tall);

    const held = Math.min(dt, this.wait);
    this.wait -= held; this.k = Math.min(1, this.k + (dt - held) / this.secs);
    const n = this.now, a = this.from, b = this.live, turn = smooth(this.k), move = still < 1 ? turn : crane(this.k);
    n.x = a.x + (b.x - a.x) * turn; n.y = this.shot === 'fall' ? this.sink.to(b.y, dt, 4.4, 1) : a.y + (b.y - a.y) * move; n.w = a.w + (b.w - a.w) * turn;
    n.yaw = a.yaw + (b.yaw - a.yaw) * turn; n.pitch = a.pitch + (b.pitch - a.pitch) * turn; n.fov = a.fov + (b.fov - a.fov) * turn;

    // Real instability tips the frame the way the stack is going and lets it breathe. Past critical it shivers.
    const d = Math.max(0, danger - 0.35) / 0.65, u = this.t;
    this.tension += (d - this.tension) * ease(dt, d > this.tension ? 3 : 1.4);
    this.roll += (dir * 0.021 * this.tension - this.roll) * ease(dt, 2.6);
    this.shiver += (Math.max(0, danger - 0.78) * 4.5 - this.shiver) * ease(dt, 7);
    this.shake *= Math.exp(-dt * 4.6);
    const breath = (Math.sin(u * 1.9) * 0.62 + Math.sin(u * 3.3 + 1) * 0.38) * this.tension * still, jolt = (this.shake * 0.075 + this.shiver * 0.011) * still * (n.w / 4.4);
    const jx = (Math.sin(u * 67) + Math.sin(u * 43 + 2)) * 0.5 * jolt, jy = (Math.cos(u * 59) + Math.sin(u * 37 + 1)) * 0.5 * jolt;
    const kick = this.kick.to(0, dt, 21, 0.45) * still * (n.w / 4.4), roll = this.roll * still + breath * 0.015 + jx * 0.06;

    const c = s.camera, w = n.w * (1 - this.tension * TIGHT * still - kick * 0.1), yaw = n.yaw + breath * 0.014, cp = Math.cos(n.pitch);
    const dist = w / (2 * Math.tan((n.fov * Math.PI) / 360) * c.aspect);
    this.look.set(n.x + jx + breath * 0.06, n.y + kick + jy, 0);
    c.position.set(this.look.x + Math.sin(yaw) * cp * dist, this.look.y + Math.sin(n.pitch) * dist, Math.cos(yaw) * cp * dist);
    c.up.set(-Math.sin(roll), Math.cos(roll), 0);
    c.lookAt(this.look);
    c.fov = n.fov; c.far = dist + 40; c.near = Math.max(1, Math.min(9, dist - 14));
    c.updateProjectionMatrix();
  }
  /** The whole machine, foot to crown, standing in whatever room the words leave it. It drifts a hair so the screen is never dead. */
  private title(tall: number, still: number): void {
    const p = this.live, g = this.fit(), h = this.stage.height, view = h / g.unit;
    p.w = view / tall; p.fov = 24; p.yaw = YAW + Math.sin(this.t * 0.3) * 0.03 * still; p.x = -g.shift / g.unit / Math.cos(YAW);
    p.y = (g.top / h - 0.5) * (view / NEAR);
    p.pitch = Math.asin((EYE - p.y) / (p.w / (2 * Math.tan((p.fov * Math.PI) / 360) * this.stage.camera.aspect)));
    p.y += Math.sin(this.t * 0.4 + 1) * 0.02 * still;
  }
  /**
   * Reads the title's own layout, once it is there and again when the phone changes shape, and stands the machine wherever it can be
   * biggest: in the middle, or clear of any of the words on the left. Then it need only fit under and over what is still above and below it.
   */
  private fit(): Rig['room'] {
    const g = this.room, { width, height } = this.stage;
    if (g.w === width && g.h === height) return g;
    const find = (s: string): HTMLElement | null => document.querySelector<HTMLElement>(`.title ${s}`), top = find('.top'), head = find('.head'), low = find('.low'), how = find('.how'), sound = find('.sound');
    if (!top || !head || !low || !how || !sound) return g;
    // Offsets, because the words are still sliding in. Each is how far right the ink reaches, and its edge that faces the machine.
    const over: number[][] = [], under = [[low.offsetLeft + how.offsetLeft + how.offsetWidth, low.offsetTop + how.offsetTop + 5], [width, low.offsetTop + sound.offsetTop + sound.offsetHeight / 2 - 9]];
    const text = document.createTreeWalker(head, NodeFilter.SHOW_TEXT), line = document.createRange(), at = head.getBoundingClientRect(), pill = find('.pill');
    while (text.nextNode()) { line.selectNode(text.currentNode); for (const r of line.getClientRects()) over.push([r.right - r.height * 0.06, r.bottom - r.height * 0.18 - at.top + top.offsetTop + head.offsetTop]); }
    if (pill) over.push([top.offsetLeft + pill.offsetLeft + pill.offsetWidth, top.offsetTop + pill.offsetTop + pill.offsetHeight]);
    // Its far side stands on the button's right-hand edge. The narrowest phones give up some of that margin.
    const right = width - Math.min(low.offsetLeft, (width - 290) * 0.2);
    let best = 0;
    for (const [edge] of [[-CLEAR], ...over, ...under]) {
      const left = edge! + CLEAR, span = right - left;
      if (span < width * 0.3) continue;
      // As wide as it could be here, with all of her on screen, and how far left she would then come.
      const wide = left ? Math.min(span / WIDE, (width - REACH - 10 - left) / (WIDE / 2 + BESIDE)) : width / 4.9;
      let crown = CLEAR, foot = height, fits = wide, unit = wide;
      for (const [r, y] of under) if (r! + CLEAR > left) foot = Math.min(foot, y! - CLEAR);
      // Never so small that the top of the wall comes into view. It may grow a little into the air around it for that; a spot that
      // needs more is the last resort. The middle is worth a tenth.
      // A smaller machine also brings her in from the right, perhaps under one more row, so it is asked once per row.
      for (let i = 0; i < 3; i++) {
        const pip = (left ? left + (unit * WIDE) / 2 : width / 2) + BESIDE * unit - REACH;
        for (const [r, y] of over) if (r! + CLEAR > left) crown = Math.max(crown, y! + (r! > pip ? PIP : CLEAR));
        fits = Math.min(wide, (foot - crown) / TALL); unit = Math.max(fits, crown / (SIGHT - TALL));
      }
      const tall = unit * TALL;
      const score = unit > fits * 1.05 ? fits / unit / 1e3 : left ? fits : fits * 1.1;
      if (score <= best) continue;
      best = score; g.unit = unit; g.top = Math.min(crown + (foot - crown - tall) / 2, unit * SIGHT - tall);
      g.shift = Math.max(0, left + (unit * WIDE) / 2 - width / 2);
    }
    g.w = width; g.h = height;
    return g;
  }
  private play(dt: number, top: number, still: number, pieces?: readonly Piece[]): void {
    this.follow(dt, top, pieces);
    // Whatever comes down ends up on the machine, so it never looks ahead to anywhere lower than that.
    const p = this.live, v = this.drop, ahead = Math.max(Math.min(1, this.seen), this.seen + v * LEAD * Math.min(1, -v / 3));
    const h = this.top.to(ahead, dt, CHASE, still < 1 || v < -1 ? 1 : 0.7), high = 1 - Math.exp(-Math.max(0, h) / 6);
    this.swell.to(0, dt, 2.3, 0.85);
    p.w = this.wide.to(this.spanAt(this.seen), dt, 2.8, 0.9) * (1 + this.swell.x * 0.16 * still);
    // Longer legs, wider lens, a touch more downward: the higher it gets, the further the machine drops away beneath it.
    p.fov = 24 + 9 * high; p.pitch = 0.15 + 0.035 * high; p.yaw = 0.3 - 0.05 * this.tension * high;
    p.x = this.across(dt, p);
    p.y = this.crownAt(h + HEAD, p, this.under()) + this.swell.x * 0.35 * still;
  }
  /**
   * The height the view goes after. Up, only to what has come to rest: a pad on its way over the side stands up on end as it goes, and the tower has
   * not grown. Down, with the pile, judged by its second highest piece, because one can be thrown clear, and never faster than it could fall.
   */
  private follow(dt: number, top: number, pieces?: readonly Piece[]): void {
    let rest = top, second = 0, first: Piece | null = null, next: Piece | null = null;
    if (pieces) {
      rest = 0;
      for (const p of pieces) if (p.landed && !p.lost) {
        if (!first || p.pos.y > first.pos.y) { next = first; first = p; } else if (!next || p.pos.y > next.pos.y) next = p;
        if (p.supported && p.top > rest && this.rests(p)) rest = p.top;
      }
      if (next) second = next.pos.y;
    }
    const was = this.seen, to = rest > was ? rest : Math.min(was, Math.max(rest, second)), g = PHYS.gravity * dt, least = was + (this.drop + g) * dt, going = next && sinks(next);
    this.seen = to > was ? to : going ? Math.max(to, least) : was + (to - was) * ease(dt, 3.5);
    this.drop += going && to < least ? g : ((going ? Math.min(0, (to - was) / dt) : 0) - this.drop) * ease(dt, 30);
  }
  /** Level and not turning, or part of a stack that has gone to sleep however it lies. A tampon counts the moment it stands, and lying down it may roll. */
  private rests(p: Piece): boolean {
    if (sinks(p)) return false;
    const q = p.rot, up = Math.abs(1 - 2 * (q.x * q.x + q.z * q.z));
    return p.kind === 'tampon' ? up > 0.95 || up < 0.3 : Math.abs(p.spin) + 3 * Math.sqrt(Math.max(0, 1 - up * up)) < 0.6 || p.body.isSleeping();
  }
  /**
   * The view moves with the thumb and only with the thumb: next to nothing for a pad near the middle, more the further out it goes.
   * It holds there while the piece falls, and comes home from the moment it is down. If the next one is let go before it is back, it waits for that to land too.
   */
  private across(dt: number, p: Pose): number {
    const h = this.hand, was = this.give(this.edge, p);
    if (h) {
      // A new piece may arrive already off to one side. The way home takes up the difference, so the view never jumps.
      if (this.holding) this.edge += (h - this.edge) * ease(dt, 30); else { this.home.x += was - this.give(h, p); this.edge = h; }      // as closely as the piece itself is drawn after the thumb
      this.stay = STAY;
    } else if (this.edge && (this.stay -= dt) <= 0) { this.home.x += was; this.edge = 0; }
    this.holding = h !== 0;
    if (this.air && this.since > 0.1) this.home.x += (this.home.v *= Math.exp(-dt * 20)) * dt; else this.home.to(0, dt, 7.5, 1);
    return this.give(this.edge, p) + this.home.x;
  }
  /** How far the view slides across for a piece that reaches out to `e`: exactly enough to hold a pad at full reach inside the margin, gently at first, and never so much that the piece stops answering the thumb. */
  private give(e: number, p: Pose): number {
    const out = Math.abs(e) - PAD, side = Math.sign(e);
    if (out <= 0) return 0;
    const half = p.w * (1 - this.tension * TIGHT) * (0.5 - (side > 0 ? METER : RULER) / this.stage.width) - this.tension * LEAN, dist = p.w / (2 * Math.tan((p.fov * Math.PI) / 360) * this.stage.camera.aspect);
    const room = half / (Math.cos(p.yaw) + (side * half * Math.sin(p.yaw)) / dist);           // the camera stands to the right, so that side is nearer and has less of it
    const most = Math.max(0, RULES.reach + PAD - room), slope = (1.35 * most) / RULES.reach, soft = RULES.reach * 2 * (1 - 1 / 1.35);
    return side * slope * (out < soft ? (out * out) / (2 * soft) : out - soft / 2);
  }
  /** Goes down with the pile, from the first instant and at the speed it already had, and opens up until the machine's foot is in view. It never climbs back and never closes in. */
  private fall(top: number, tall: number): void {
    const p = this.live; this.crest = Math.min(this.crest, top);
    const at = Math.min(CROWN, this.under()), hi = 0.7 + Math.max(1.4, this.crest), need = (hi + BASE.height + 0.5) / ((1 + at) / 2);
    p.w = Math.max(p.w, 7.2, this.standing ? Math.min(10.5, need / tall) : 0);
    p.fov = 26; p.pitch = 0.1; p.yaw = 0.27; p.x = 0;
    p.y = this.crownAt(hi, p, at) + Math.max(0, p.w * tall - need) * 0.4;
  }
  private spanAt(top: number): number { return 4.9 + 1.2 * (1 - Math.exp(-top / 7.5)); }
  /** Where the readout ends, -1 to 1 up the screen. */
  private under(): number { return 1 - (2 * (this.foot + AIR)) / this.stage.height; }
  /** Look height that puts world height `y` exactly `at` that far up the screen, perspective included. */
  private crownAt(y: number, p: Pose, at: number): number {
    const t = at * Math.tan((p.fov * Math.PI) / 360), dist = p.w / (2 * Math.tan((p.fov * Math.PI) / 360) * this.stage.camera.aspect);
    return y - (t * dist) / (Math.cos(p.pitch) + t * Math.sin(p.pitch));
  }
  /** A landing. 1 is a pad from full height; the frame dips with the stack and comes back, always by less than the cotton does. */
  thump(v: number): void { this.kick.v += v * 0.8; }
  rattle(v: number): void { this.shake = Math.max(this.shake, v); }
  /** Out of the bathroom: the wall lets go, and the camera swells back and up to take in what was behind it. One call, so it is one moment. */
  lift(): void { this.swell.v += 4.6; letGo(); }
  /** Finish any move at once. */
  snap(): void { this.k = 1; this.wait = 0; }
  get span(): number { return this.now.w; }
  /** World height of the readout's last line as the camera stands now. After a tall landing the camera is still on its way up, and whatever is in the hand has to wait below this. */
  get ceiling(): number { return this.now.y - this.crownAt(0, this.now, this.under()); }
  /** World units along x for one CSS pixel of thumb travel. */
  get perPixel(): number { return this.now.w / this.stage.width / Math.cos(this.now.yaw); }
}
