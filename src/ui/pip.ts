import src from '../assets/pip.png';
import { play, reduced } from './motion';

export type Mood = 'idle' | 'watching' | 'nervous' | 'braced' | 'delighted' | 'unimpressed' | 'milestone' | 'collapse';

/** [ms, x, y, tilt, scaleX, scaleY, how she gets there]. Offsets are CSS px at her drawn size. Up is negative. */
type Key = readonly [number, number, number, number, number, number, Ease?];
type Ease = 'out' | 'in' | 'cut';
interface Move { keys: readonly Key[]; loop?: number }
/** How the Pip on another screen is standing at one instant: feet on the floor at x, y, `up` px off it, drawn w by h. All in CSS px. `el` is her, and goes when this one steps in. */
export interface Stance { el: HTMLElement; x: number; y: number; up: number; tilt: number; w: number; h: number }

const PEAK = 1.2;                                                            // furthest any pose stretches. Sizing is built on it
const MOVES: Record<Mood, Move> = {
  // Weight on one hip, breathe, get bored, change hips.
  idle: { loop: 0, keys: [
    [0, 0, 0, -4, 1, 1], [620, 0, 0, -4.8, 1.03, .965], [1240, 0, 0, -4, 1, 1], [1860, 0, 0, -4.8, 1.03, .965], [2300, 0, 0, -4, 1, 1],
    [2390, 0, 0, -5, 1.09, .9], [2500, 1.5, -6, 1, .95, 1.07, 'out'], [2600, 3, 0, 7, 1.08, .92, 'in'], [2740, 3, 0, 4, .985, 1.02], [2880, 3, 0, 4.6, 1, 1],
    [3500, 3, 0, 5.2, 1.03, .965], [4120, 3, 0, 4.6, 1, 1], [4300, 3, -2.5, 4, 1, 1.02, 'out'], [4390, 3, 0, 5, 1.03, .97, 'in'], [4480, 3, -2.5, 4, 1, 1.02, 'out'], [4570, 3, 0, 5, 1.03, .97, 'in'],
    [5000, 3, 0, 4.6, 1, 1], [5090, 3, 0, 5.6, 1.09, .9], [5200, 1.5, -6, 0, .95, 1.07, 'out'], [5300, 0, 0, -7, 1.08, .92, 'in'], [5440, 0, 0, -3.4, .985, 1.02], [5600, 0, 0, -4, 1, 1]] },
  // Tips right back to see the top of it. Up on her toes, holds, drops onto her heels.
  watching: { loop: 260, keys: [
    [0, 0, 0, 0, 1.05, .95], [160, 0, -1, 11, .95, 1.07, 'out'], [260, 0, 0, 8, 1, 1], [1000, .5, -1, 10, .97, 1.045], [1900, 0, -1, 9, .98, 1.035], [2000, 0, 0, 7, 1.05, .945, 'in'], [2160, 0, 0, 8.4, .99, 1.015], [2700, 0, 0, 8, 1, 1]] },
  // Needs the bathroom. Quick feet, then a freeze.
  nervous: { loop: 120, keys: [
    [0, 0, 0, 0, 1, 1], [120, 0, 0, 2, 1.07, .93], [190, -2, -4, -5, .96, 1.05, 'out'], [260, -3, 0, -4, 1.06, .94, 'in'], [330, 0, -4, 3, .96, 1.05, 'out'], [400, 2, 0, 5, 1.06, .94, 'in'], [470, 0, -4, -3, .96, 1.05, 'out'], [540, -2, 0, -5, 1.06, .94, 'in'],
    [610, 0, -4, 3, .96, 1.05, 'out'], [680, 1, 0, 4, 1.06, .94, 'in'], [760, 1, 0, 6, .95, 1.06], [1180, 1, 0, 6.6, .95, 1.065], [1280, 0, 0, 2, 1.07, .93, 'in']] },
  // Sees it, drops, holds on.
  braced: { loop: 230, keys: [
    [0, 0, 0, 0, 1, 1], [70, 0, -5, 5, .91, 1.13, 'out'], [150, 0, 0, -3, 1.18, .76, 'in'], [230, 0, 0, -2, 1.12, .84], [600, 0, 0, -2.6, 1.13, .825], [980, 0, 0, -2, 1.12, .84]] },
  delighted: { loop: 0, keys: [
    [0, 0, 0, 0, 1, 1], [110, 0, 0, 3, 1.17, .79], [170, 0, -8, -4, .87, 1.18, 'out'], [330, 0, -34, -13, .98, 1.03, 'out'], [420, 0, -35, 9, 1, 1], [590, 0, 0, 2, .9, 1.13, 'in'], [640, 0, 0, 0, 1.18, .8, 'cut'],
    [730, 0, -8, 5, .9, 1.13, 'out'], [860, 0, -20, 13, 1, 1.02, 'out'], [1010, 0, 0, 1, .94, 1.08, 'in'], [1060, 0, 0, 0, 1.13, .86, 'cut'], [1190, 0, 0, -2, .97, 1.04], [1310, 0, 0, 0, 1.01, .99], [1500, 0, 0, 0, 1, 1]] },
  // The air goes out of her. Long look. One slow shake of the head.
  unimpressed: { keys: [
    [0, 0, 0, 0, 1, 1], [90, 0, -2, 2, .97, 1.05, 'out'], [260, 0, 0, 12, 1.09, .87, 'in'], [400, 0, 0, 9, 1.05, .925], [1050, 0, 0, 9, 1.055, .915], [1220, 0, 0, 5, 1.045, .93], [1420, 0, 0, 11, 1.045, .93], [1620, 0, 0, 5, 1.045, .93], [1840, 0, 0, 9.5, 1.055, .915], [2600, 0, 0, 9.5, 1.075, .89], [3300, 0, 0, 9, 1.055, .915]] },
  // Out the top of the room, so: a full backflip.
  milestone: { keys: [
    [0, 0, 0, 0, 1, 1], [190, 0, 0, 7, 1.19, .74], [250, 0, -14, 0, .85, 1.2, 'out'], [560, 0, -78, -170, 1.02, .98, 'out'], [640, 0, -80, -215, 1.02, .98], [890, 0, -8, -352, .92, 1.1, 'in'], [940, 0, 0, -360, 1.2, .74, 'cut'], [1080, 0, -4, -366, .93, 1.09], [1210, 0, 0, -358, 1.05, .95],
    [1340, 0, 0, -360, 1, 1], [1450, 0, 0, -356, 1.14, .84], [1500, 0, -8, -362, .9, 1.14, 'out'], [1640, 0, -26, -371, 1, 1, 'out'], [1800, 0, 0, -359, .94, 1.08, 'in'], [1850, 0, 0, -360, 1.14, .85, 'cut'], [2000, 0, 0, -361, .98, 1.02], [2150, 0, 0, -360, 1, 1]] },
  // Jolts, hangs there a beat too long, goes flat. Then one eye over the top.
  collapse: { keys: [
    [0, 0, 0, 0, 1, 1], [60, 0, 0, 0, 1.08, .9], [180, 0, -30, 9, .88, 1.18, 'out'], [330, 0, -33, 11, .9, 1.14], [470, 0, 0, 0, .95, 1.08, 'in'], [520, 0, 0, -4, 1.2, .68, 'cut'], [650, 0, 0, -3, 1.17, .73], [1500, 0, 0, -3, 1.18, .72], [1760, 0, 0, 3, 1.02, .95], [1900, 0, 0, 5, .98, 1.02], [2500, 0, 0, 6, .98, 1.02],
    [2700, 0, 0, 10, 1.08, .87], [3300, 0, 0, 9.5, 1.06, .905]] },
};

const LIME = '#C0FF71', RED = '#ED3F21';
const AIR = 320, STROKES = 36;                                               // the canvas she makes a scene in, CSS px
interface Stroke { x: number; y: number; vx: number; vy: number; angle: number; length: number; width: number; life: number; ttl: number; red: boolean }

/** Pip: one supplied sprite, animated whole. Never redrawn, never past her native 300 device pixels. */
export class Pip {
  readonly el = document.createElement('div');
  /** The most device pixels she has ever been drawn at. Has to stay at or under 300. */
  peak = 0;
  private img = new Image(300, 300);
  private shadow = document.createElement('div');
  private air = document.createElement('canvas'); private ink = this.air.getContext('2d')!; private dirty = false;
  private strokes: Stroke[] = Array.from({ length: STROKES }, () => ({ x: 0, y: 0, vx: 0, vy: 0, angle: 0, length: 0, width: 0, life: 0, ttl: 0, red: false }));
  private cursor = 0; private beat = 0;
  private sayer = document.createElement('div'); private card = document.createElement('p'); private words = document.createRange(); private hush = 0; private quiet = 9; private tail = 0;

  private W = 1; private H = 1; private safe = 0; private native = 100; private size = 83; private unit = 1;
  private on = false; private ledge = false;
  private now: Mood = 'idle'; private left = 0; private t = 0; private fired = 0;
  private pose = new Float32Array([0, 0, 0, 1, 1]); private was = new Float32Array(5); private blend = 1;
  private ax = 0; private ay = 0; private x = 0; private y = 0;
  private hop = 0; private hopTime = 0; private hx = 0; private hy = 0; private crouch = 0; private flip = 0;
  private tilt = 0; private other: HTMLElement | undefined;
  private r = 0; private sx = 1; private sy = 1;                             // as she was last drawn
  private r0 = 0; private sx0 = 1; private sy0 = 1; private up0 = 0;         // and as she was when this hop began

  constructor(host: HTMLElement) {
    this.el.className = 'stagepip off';
    this.img.src = src; this.img.alt = ''; this.img.decoding = 'sync';
    this.shadow.className = 'shadow'; this.sayer.className = 'sayer'; this.card.className = 'say';
    this.sayer.append(this.card);
    this.el.append(this.shadow, this.sayer, this.air, this.img);
    host.appendChild(this.el);
    this.fit();
    addEventListener('resize', () => this.fit());
  }
  private fit(): void {
    const ratio = devicePixelRatio || 1, crisp = Math.min(2, ratio);
    this.W = innerWidth; this.H = innerHeight;
    this.safe = parseFloat(getComputedStyle(this.el).paddingBottom) || 0;
    this.native = 300 / ratio;                                               // drawn at 1:1 and only ever scaled down from there
    this.size = Math.min(this.native / PEAK, 94, this.W * 0.22);             // no bigger beside a small screen than beside a large one
    this.unit = this.size / 83;
    this.img.style.width = this.img.style.height = `${this.native}px`;
    this.air.width = this.air.height = AIR * crisp; this.air.style.width = this.air.style.height = `${AIR}px`;
    this.ink.setTransform(crisp, 0, 0, crisp, (AIR / 2) * crisp, (AIR / 2) * crisp);
  }

  mood(m: Mood, ms = 1500): void {
    this.left = ms / 1000;
    if (m === this.now && this.t < 0.3) return;
    this.start(m);
  }
  private start(m: Mood): void { this.now = m; this.t = 0; this.fired = 0; this.was.set(this.pose); this.was[2] = ((((this.was[2]! + 180) % 360) + 360) % 360) - 180; this.blend = 0; }

  say(line: string, ms = Math.max(1500, 700 + line.length * 42)): void {
    this.card.textContent = line; this.card.classList.add('on'); this.hush = ms / 1000; this.quiet = 0;
    // A balanced paragraph keeps its full width. Close the card up around the words themselves, measured at rest.
    for (const a of this.card.getAnimations()) a.cancel();
    this.card.style.width = ''; this.words.selectNodeContents(this.card); this.card.style.width = `${Math.ceil(this.words.getBoundingClientRect().width) + 27}px`;
    play(this.card, [{ opacity: 0, transform: 'scale(.5)' }, { opacity: 1, transform: 'scale(1.08)', offset: 0.45 }, { transform: 'scale(.98)', offset: 0.72 }, { opacity: 1, transform: 'none' }], 260, 'ease-out');
  }
  /** Only if she has been quiet a while. For remarks that are not news. */
  mutter(line: string): void { if (this.quiet > 4) this.say(line); }
  private shush(): void {
    this.hush = 0; this.card.classList.remove('on');
    play(this.card, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.86)' }], 110, 'ease-in');
  }

  /** `from` is how she is already standing somewhere, for her to leap from. Without one she comes up from below the screen. */
  show(on: boolean, from?: Stance): void {
    if (on === this.on) return;
    this.on = on; if (!on) this.el.classList.add('off');
    if (on) { this.ax = -1; this.hx = from?.x ?? -1; this.hy = from?.y ?? this.H + 90; this.start('idle'); this.left = 0; } else this.shush();
    if (from && !reduced()) { this.r = from.tilt; this.sx = from.w / this.size; this.sy = from.h / this.size; this.up0 = from.up; this.shadow.style.visibility = 'hidden'; }      // a loading bar takes no shadow
    this.other = from?.el;
  }

  /** Her spot is about to move a short way: she hops there from wherever she is standing, instead of sliding. */
  move(): void { if (this.on) { this.ax = -1; this.hx = this.x; this.hy = this.y; } }

  /** Her spot on the machine (or wherever she is put) in screen px, and how far she leans with the stack. */
  update(dt: number, x: number, y: number, lean: number, dir: number, ledge: boolean): void {
    if (!this.on) return;
    // She rides the machine down the screen. As it sinks out of sight the little view of the base opens, and she hops up onto its frame.
    this.ledge = ledge;
    // On its right-hand half: the ruler's figures run down the left.
    if (ledge) { x = 14 + 58; y = this.H - this.safe - 96 - 112; }
    if (this.ax < 0) {
      this.x = x; this.y = y; this.leap(this.hx < 0 ? x : this.hx, this.hy, x, y);
      this.el.classList.remove('off'); this.other?.remove(); this.other = undefined;     // seen only once she has been placed, in the same breath as the other one goes
    }
    else if (Math.hypot(x - this.ax, y - this.ay) > 60) this.leap(this.x, this.y, x, y);
    this.ax = x; this.ay = y;

    this.t += dt; this.quiet += dt;
    if (this.left > 0 && (this.left -= dt) <= 0) this.left = 0;
    const calm = lean > 0.84 ? 'braced' : lean > 0.62 ? 'nervous' : this.ledge ? 'watching' : 'idle';
    if (!this.left && this.now !== calm && !this.hop) this.start(calm);
    if (this.hush > 0 && (this.hush -= dt) <= 0) this.shush();

    this.tilt += (dir * Math.min(1, lean) * 9 - this.tilt) * Math.min(1, dt * 7);
    this.blend = Math.min(1, this.blend + dt * 13);
    this.sample();
    const u = this.unit, p = this.pose;
    let px = x + p[0]! * u + this.tilt * 0.35, py = y + p[1]! * u, r = p[2]! + this.tilt, sx = p[3]!, sy = p[4]!, ground = y;
    if (this.hop > 0) {
      this.hop += dt;
      const t = (this.hop - this.crouch) / this.hopTime;
      if (t < 0) { const c = Math.sin((this.hop / this.crouch) * Math.PI * 0.5); px = this.hx; py = this.hy - this.up0 * (1 - c); ground = this.hy; sx = this.sx0 + (1.17 - this.sx0) * c; sy = this.sy0 + (0.78 - this.sy0) * c; r = this.r0 + (this.tilt - this.r0) * c; }
      else if (t < 1) {
        this.up0 = 0;
        const side = Math.sign(x - this.hx) || 1, arc = Math.abs(y - this.hy) * 0.25 + 44 * u;
        px = this.hx + (x - this.hx) * t; py = this.hy + (y - this.hy) * t - arc * 4 * t * (1 - t); ground = this.H * 2;
        const v = Math.abs(1 - 2 * t); sx = 1.03 - 0.13 * v; sy = 0.97 + 0.18 * v;
        r = this.flip ? -this.flip * 360 * t * t * (3 - 2 * t) : side * 15 * Math.sin(t * Math.PI * 2);
        if (t < 0.7) this.trail(dt, x - this.hx, y - this.hy);
      } else { this.hop = 0; this.land(); this.sample(); }
    }
    const b = this.size / this.native, top = Math.max(sx, sy) * this.size * (devicePixelRatio || 1);
    if (top > this.peak) this.peak = top;
    if ((import.meta.env.DEV || import.meta.env.VITE_LAB) && top > 300.01) throw new Error(`Pip at ${top.toFixed(1)} device px. 300 is the law.`);
    this.x = px; this.y = py; this.r = r; this.sx = sx; this.sy = sy;
    // Small tilts pivot on her feet. A somersault has to turn about her middle, or she swings like a gate.
    const a = (((((r + 180) % 360) + 360) % 360) - 180) * (Math.PI / 180), about = Math.max(0, Math.min(1, (Math.abs(a) - 0.4) / 0.9)) * this.size * 0.36;
    px -= about * Math.sin(a); py -= about * (1 - Math.cos(a));
    const n = this.native;
    this.img.style.transform = `translate(${(px - n * 0.54).toFixed(2)}px,${(py - n * 0.85).toFixed(2)}px) rotate(${r.toFixed(2)}deg) scale(${(sx * b).toFixed(4)},${(sy * b).toFixed(4)})`;
    const lift = Math.max(0, Math.min(1, (ground - this.y) / 70));
    this.shadow.style.opacity = (1 - lift * 0.85).toFixed(2);
    this.shadow.style.transform = `translate(${this.x.toFixed(1)}px,${ground.toFixed(1)}px) scale(${(u * sx * (1 - lift * 0.45)).toFixed(3)})`;
    if (this.hush > 0) this.place(x, ledge ? y + 112 : y);
    this.energy(dt, this.x, this.y - this.size * 0.36);
  }

  private leap(fromX: number, fromY: number, x: number, y: number): void {
    const far = Math.hypot(x - fromX, y - fromY);
    this.r0 = ((((this.r + 180) % 360) + 360) % 360) - 180; this.sx0 = this.sx; this.sy0 = this.sy;
    this.hx = fromX; this.hy = fromY; this.crouch = fromY > this.H ? 0.01 : 0.13; this.hop = 1e-4;
    this.hopTime = 0.3 + Math.min(0.24, far / 1900); this.flip = far > 250 && fromY < this.H ? 1 : 0;
    if (this.hush > 0) this.shush();
    if (reduced()) this.hop = 0;
  }
  private land(): void {
    this.shadow.style.visibility = '';
    this.start(this.left ? this.now : 'idle');
    this.was.set([0, 0, 0, 1.18, 0.78]);
    this.blend = -0.6;
    for (const s of [-1, 1]) for (let i = 0; i < 2; i++) this.stroke(s * (22 + i * 4) * this.unit, 27 * this.unit, s > 0 ? -0.1 - i * 0.45 : Math.PI + 0.1 + i * 0.45, 24 - i * 7, 6.5, 120, 0.26);
  }
  private place(x: number, y: number): void {
    // Under her feet, hung from whichever side of the screen she is on, so it never lands on the stack.
    const right = x > this.W / 2, side = right ? 'say on from-right' : 'say on from-left';
    if (this.card.className !== side) this.card.className = side;
    const tail = Math.round(right ? this.W - 36 - x : x - 14);
    if (tail !== this.tail) { this.tail = tail; this.card.style.setProperty('--tail', `${tail}px`); }
    this.sayer.style.transform = `translate(${right ? -36 : 14}px,${(y + 13).toFixed(1)}px)`;
  }

  // ---- the pose ------------------------------------------------------------------------------------------------
  private sample(): void {
    const { keys, loop } = MOVES[this.now], p = this.pose, end = keys.at(-1)![0];
    if (reduced()) { p.fill(0); p[2] = this.now === 'watching' ? 8 : 0; p[3] = p[4] = 1; return; }
    let ms = this.t * 1000;
    if (ms > end) ms = loop === undefined ? end : loop + ((ms - loop) % (end - loop));
    let i = 1;
    while (i < keys.length - 1 && ms > keys[i]![0]) i++;
    const a = keys[i - 1]!, b = keys[i]!, k = Math.max(0, Math.min(1, (ms - a[0]) / (b[0] - a[0]))), how = b[6];
    const e = how === 'out' ? 1 - (1 - k) * (1 - k) : how === 'in' ? k * k : how === 'cut' ? 1 - (1 - k) ** 3 : k * k * (3 - 2 * k);
    for (let c = 0; c < 5; c++) p[c] = (a[c + 1] as number) + ((b[c + 1] as number) - (a[c + 1] as number)) * e;
    if (this.blend < 1) {                                                     // out of one pose and into the next, never a cut
      const w = Math.max(0, this.blend);
      for (let c = 0; c < 5; c++) p[c] = this.was[c]! + (p[c]! - this.was[c]!) * w;
    }
    this.cues(ms);
  }

  // ---- the energy around her -----------------------------------------------------------------------------------
  /** Marks land on the beat of the move, once per pass. */
  private cues(ms: number): void {
    const at = this.now === 'delighted' ? 330 : this.now === 'milestone' ? 560 : this.now === 'collapse' ? 180 : this.now === 'unimpressed' ? 400 : 0;
    if (!at) return;
    if (ms < at) this.fired = 0;
    else if (!this.fired) {
      this.fired = 1;
      if (this.now === 'delighted') this.burst(9, 40, 30, 120, 0.4, false);
      else if (this.now === 'milestone') this.burst(15, 40, 46, 150, 0.56, false);
      else if (this.now === 'collapse') this.burst(11, 42, 30, 70, 0.34, true);
      else for (let i = 0; i < 2; i++) this.stroke((-10 - i * 15) * this.unit, (-45 + i * 5) * this.unit, -1.75 - i * 0.4, 18 - i * 4, 6.5, 8, 0.6);
    }
  }
  private burst(n: number, r: number, length: number, speed: number, ttl: number, red: boolean): void {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI * 1.18 + ((i + 0.5) / n) * Math.PI * 1.36 + (Math.random() - 0.5) * 0.12, d = r * this.unit;
      this.stroke(Math.cos(a) * d, Math.sin(a) * d * 1.08, a, length * (i % 2 ? 0.58 : 1), i % 2 ? 6 : 8.5, speed * (i % 2 ? 0.8 : 1), ttl, red);
    }
  }
  private trail(dt: number, dx: number, dy: number): void {
    if ((this.beat -= dt) > 0) return;
    this.beat = 0.035;
    const a = Math.atan2(-dy, -dx), off = (Math.random() - 0.5) * 44 * this.unit;
    this.stroke(Math.cos(a) * 34 - Math.sin(a) * off, Math.sin(a) * 34 + Math.cos(a) * off, a, 40 + Math.random() * 26, 5, 60, 0.2);
  }
  private stroke(x: number, y: number, angle: number, length: number, width: number, speed: number, ttl: number, red = false): void {
    if (reduced()) return;
    const s = this.strokes[this.cursor = (this.cursor + 1) % STROKES]!;
    s.x = x; s.y = y; s.angle = angle; s.length = length * this.unit; s.width = width * this.unit; s.vx = Math.cos(angle) * speed; s.vy = Math.sin(angle) * speed; s.life = s.ttl = ttl; s.red = red;
  }
  private energy(dt: number, x: number, y: number): void {
    // Held on fours, not smooth: it reads as drawn, not simulated.
    if (this.now === 'braced' && !this.hop && (this.beat -= dt) <= 0) {
      this.beat = 0.075;
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const a = (i - 1) * 0.42 + (Math.random() - 0.5) * 0.2, d = (36 + Math.random() * 4) * this.unit; this.stroke(s * Math.cos(a) * d, Math.sin(a) * d * 1.1 - 2, s > 0 ? a : Math.PI - a, 15 + Math.random() * 14, 6.5, 0, 0.074, true); }
    } else if (this.now === 'nervous' && !this.hop && (this.beat -= dt) <= 0) {
      this.beat = 0.36;
      for (let i = -1; i <= 1; i++) { const a = -Math.PI / 2 + i * 0.5; this.stroke(Math.cos(a) * 42 * this.unit, Math.sin(a) * 44 * this.unit, a, i ? 16 : 22, 6.5, 14, 0.26); }
    }
    let live = false;
    for (const s of this.strokes) if (s.life > 0) { live = true; break; }
    if (!live && !this.dirty) return;
    const g = this.ink, h = AIR / 2;
    g.clearRect(-h, -h, AIR, AIR);
    this.dirty = live;
    this.air.style.transform = `translate(${(x - h).toFixed(1)}px,${(y - h).toFixed(1)}px)`;
    for (const s of this.strokes) {
      if (s.life <= 0) continue;
      const k = 1 - s.life / s.ttl, from = s.length * k * k, to = s.length * Math.min(1, k * 4 + 0.45), c = Math.cos(s.angle), n = Math.sin(s.angle), w = (s.width / 2) * (1 - k * 0.6), mid = from + (to - from) * 0.62;
      g.fillStyle = s.red ? RED : LIME;
      g.beginPath();
      g.moveTo(s.x + c * from, s.y + n * from); g.lineTo(s.x + c * mid - n * w, s.y + n * mid + c * w); g.lineTo(s.x + c * to, s.y + n * to); g.lineTo(s.x + c * mid + n * w, s.y + n * mid - c * w);
      g.fill();
      s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt;
    }
  }
}
