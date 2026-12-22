import * as THREE from 'three';
import { BASE, RULES } from '../sim/params';
import { FRONT } from './fx';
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
const smooth = (k: number): number => k * k * (3 - 2 * k);
/** In and out with a small crouch before the move and a small overshoot after it. */
const crane = (k: number): number => { const c = 0.95; return k < 0.5 ? ((2 * k) ** 2 * ((c + 1) * 2 * k - c)) / 2 : ((2 * k - 2) ** 2 * ((c + 1) * (2 * k - 2) + c) + 2) / 2; };

const HEAD = RULES.hover + 0.95 + 0.1;   // stack top to the crown of the tallest thing that can be held
const CROWN = 0.5;                       // where that crown sits, -1 to 1 up the screen: just under the height readout
const BEAT = 0.34;                       // seconds the frame holds still before the camera goes down with a collapse
const EYE = -2.8, CLEAR = 14;            // title: the camera's own height, about knee high, and the least air around the machine in CSS px
const NEAR = 1.06, WIDE = 3.5;           // at that angle the nearest corner is drawn this much bigger, and the machine is this wide

/** Follows the stack top: a little late, a little past, then still. Sways only when the stack really does. */
export class Rig {
  readonly look = new THREE.Vector3();
  shot: Shot = 'title';
  /** Far edge of the held piece, signed. The view only slides across when that edge would leave the screen. */
  hand = 0;
  private calm = matchMedia('(prefers-reduced-motion: reduce)');
  private now = pose(); private from = pose(); private live = pose();
  private k = 1; private secs = 1; private wait = 0; private t = 0; private seen = 0;
  private top = new Spring(); private wide = new Spring(4.4); private pan = new Spring(); private kick = new Spring(); private swell = new Spring(); private crest = new Spring();
  private tension = 0; private roll = 0; private shake = 0; private shiver = 0;

  /** Where the title machine stands: CSS px per world unit, its crown, its step to the right, and the screen size that was worked out for. */
  private room = { unit: 80, top: 0, shift: 0, w: 0, h: 0 };

  constructor(private stage: Stage) { stage.camera.layers.enable(FRONT); }

  /** Change shot. Whatever is on screen now is the start of the move, so nothing ever jumps. */
  cut(shot: Shot, beat = 0): void {
    Object.assign(this.from, this.now);
    this.secs = shot === 'fall' ? 1.25 : this.shot === 'title' ? 1.1 : 0.85;
    this.k = 0; this.wait = beat * BEAT; this.hand = 0; this.t = shot === 'title' ? 0 : this.t;
    if (shot === 'fall') this.crest.set(this.seen);
    if (shot === 'play') { this.seen = 0; this.top.set(0); this.wide.set(this.spanAt(0)); this.pan.set(0); this.tension = 0; }
    this.shot = shot;
  }
  /** `top` is what to keep in frame: the stack top in play, the highest thing still in the air in a fall. */
  update(dt: number, top: number, danger: number, dir: number): void {
    const s = this.stage, tall = s.height / s.width, still = this.calm.matches ? 0.06 : 1;
    this.t += dt;
    if (this.shot === 'title') this.title(tall, still); else if (this.shot === 'play') this.play(dt, top, still); else this.fall(dt, top, tall);

    const held = Math.min(dt, this.wait);
    this.wait -= held; this.from.w *= Math.exp(-held * 0.09 * still); this.k = Math.min(1, this.k + (dt - held) / this.secs);
    const n = this.now, a = this.from, b = this.live, turn = smooth(this.k), move = still < 1 || this.shot === 'fall' ? turn : crane(this.k);
    n.x = a.x + (b.x - a.x) * turn; n.y = a.y + (b.y - a.y) * move; n.w = a.w + (b.w - a.w) * turn;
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

    const c = s.camera, w = n.w * (1 - this.tension * 0.045 * still - kick * 0.1), yaw = n.yaw + breath * 0.014, cp = Math.cos(n.pitch);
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
    const p = this.live, g = this.fit(), h = this.stage.height, view = h / g.unit, yaw = 0.37;
    p.w = view / tall; p.fov = 24; p.yaw = yaw + Math.sin(this.t * 0.3) * 0.03 * still; p.x = -g.shift / g.unit / Math.cos(yaw);
    p.y = (g.top / h - 0.5) * (view / NEAR);
    p.pitch = Math.asin((EYE - p.y) / (p.w / (2 * Math.tan((p.fov * Math.PI) / 360) * this.stage.camera.aspect)));
    p.y += Math.sin(this.t * 0.4 + 1) * 0.02 * still;
  }
  /** Reads the title's own layout, once it is there and again when the phone changes shape. Offsets, because the words are still sliding in. */
  private fit(): Rig['room'] {
    const g = this.room, { width, height } = this.stage;
    if (g.w === width && g.h === height) return g;
    const find = (s: string): HTMLElement | null => document.querySelector<HTMLElement>(`.title ${s}`), top = find('.top'), head = find('.head'), pill = find('.pill'), low = find('.low');
    const tall = BASE.height * NEAR, foot = (low ? low.offsetTop : height * 0.785) - CLEAR;
    let crown = (top && head ? top.offsetTop + head.offsetTop + head.offsetHeight : height * 0.25) + CLEAR;
    if (head) {
      // Pip stands on the right-hand corner. She fits beside a short last line, but under a long one she needs her own headroom.
      const words = document.createRange(), under = head.getBoundingClientRect().bottom - 20;
      words.selectNodeContents(head);
      for (const r of words.getClientRects()) if (r.right > width * 0.62 && r.bottom > under) { crown += 58; break; }
    }
    // As big as fits, but never so close that it leaves the sides, nor so far back that the top of the wall shows.
    const size = (from: number): number => Math.max(foot / 9.6, Math.min(width / 4.9, (foot - from) / tall));
    g.unit = size(crown); g.shift = 0;
    if (top && pill) {
      // The best score hangs below the headline on the left. Step aside for it if there is room to, otherwise stand below it.
      const side = (width - g.unit * WIDE) / 2;
      g.shift = Math.max(0, top.offsetLeft + pill.offsetLeft + pill.offsetWidth + CLEAR - side);
      if (g.shift > side - CLEAR) { g.shift = 0; crown = top.offsetTop + top.offsetHeight + CLEAR; g.unit = size(crown); }
    }
    g.top = crown + Math.max(0, foot - crown - tall * g.unit) / 2;
    if (top && low) { g.w = width; g.h = height; }
    return g;
  }
  private play(dt: number, top: number, still: number): void {
    // A contact flickering out for a tick is not the stack getting shorter.
    this.seen = top > this.seen ? top : this.seen + (top - this.seen) * ease(dt, 3.5);
    const p = this.live, z = still < 1 ? 1 : 0.7, h = this.top.to(this.seen, dt, 5.4, z), high = 1 - Math.exp(-Math.max(0, h) / 6);
    this.swell.to(0, dt, 2.3, 0.85);
    p.w = this.wide.to(this.spanAt(this.seen), dt, 2.8, 0.9) * (1 + this.swell.x * 0.16 * still);
    // Longer legs, wider lens, a touch more downward: the higher it gets, the further the machine drops away beneath it.
    p.fov = 24 + 9 * high; p.pitch = 0.15 + 0.035 * high; p.yaw = 0.3 - 0.05 * this.tension * high;
    const over = Math.max(0, Math.abs(this.hand) - p.w * 0.47);
    p.x = this.pan.to(Math.sign(this.hand) * over, dt, 7, 1);
    p.y = this.crownAt(h + HEAD, p) + this.swell.x * 0.35 * still;
  }
  /** Pull back until the whole drop fits, then go down with it, late, so the pieces leave the camera behind. */
  private fall(dt: number, top: number, tall: number): void {
    const p = this.live, hi = 0.7 + Math.max(1.4, this.wait > 0 ? this.crest.x : this.crest.to(top, dt, 3.1, 1)), need = (hi + BASE.height + 0.5) / ((1 + CROWN) / 2);
    p.w = Math.min(10.5, Math.max(7.2, need / tall));
    p.fov = 26; p.pitch = 0.1; p.yaw = 0.27; p.x = 0;
    p.y = this.crownAt(hi, p) + Math.max(0, p.w * tall - need) * 0.4;
  }
  private spanAt(top: number): number { return 4.35 + 1.75 * (1 - Math.exp(-top / 7.5)); }
  /** Look height that puts world height `y` exactly at CROWN, perspective included. */
  private crownAt(y: number, p: Pose): number {
    const t = CROWN * Math.tan((p.fov * Math.PI) / 360), dist = p.w / (2 * Math.tan((p.fov * Math.PI) / 360) * this.stage.camera.aspect);
    return y - (t * dist) / (Math.cos(p.pitch) + t * Math.sin(p.pitch));
  }
  /** A landing. 1 is a pad from full height; the frame dips with the stack and comes back. */
  thump(v: number): void { this.kick.v += v * 2.3; }
  rattle(v: number): void { this.shake = Math.max(this.shake, v); }
  /** One slow swell back and up, for the moment the wall ends. */
  lift(): void { this.swell.v += 4.6; }
  /** Finish any move at once. */
  snap(): void { this.k = 1; this.wait = 0; }
  get span(): number { return this.now.w; }
  /** World units along x for one CSS pixel of thumb travel. */
  get perPixel(): number { return this.now.w / this.stage.width / Math.cos(this.now.yaw); }
}
