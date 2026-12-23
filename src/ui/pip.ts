import src from '../assets/pip.png';
import { CRITICAL, HERO, HIDING, NERVOUS, STREAK, deal } from './copy';
import { play, reduced } from './motion';
import type { Beat } from './screens';

export type Mood = 'idle' | 'watching' | 'nervous' | 'braced' | 'delighted' | 'unimpressed' | 'milestone' | 'collapse' | 'record';

/** [ms, x, y, tilt, scaleX, scaleY, how she gets there]. Offsets are CSS px at her drawn size, set out for the right-hand side of the screen and mirrored on the left. Up is negative, and below 0 is over the edge of her ledge. */
type Key = readonly [number, number, number, number, number, number, Ease?];
type Ease = 'out' | 'in' | 'cut';
interface Move { keys: readonly Key[]; loop?: number }
/** How the Pip on another screen is standing at one instant: feet on the floor at x, y, `up` px off it, drawn w by h. All in CSS px. `el` is her, and goes when this one steps in. */
export interface Stance { el: HTMLElement; x: number; y: number; up: number; tilt: number; w: number; h: number }

const TALL = 0.667, GIVE = 14;                                               // her height as part of her picture, and the px the thing over her head can be pushed
/** 0 upright, 1 upside down. */
const spin = (r: number): number => (1 - Math.cos((r * Math.PI) / 180)) / 2;
const END = 8;                                                               // how far apart the two places she hides behind the ledge are
const RUN = 186;                                                             // how far out that is: clear of the pill she has just been given
const PEAK = 1.2;                                                            // furthest any pose stretches. Sizing is built on it
/** One shape and one path each, so any of them can be named from her outline alone. */
const MOVES: Record<Mood, Move> = {
  // Weight on one hip, breathe, get bored, change hips.
  idle: { loop: 0, keys: [
    [0, 0, 0, -4, 1, 1], [620, 0, 0, -4.8, 1.03, .965], [1240, 0, 0, -4, 1, 1], [1860, 0, 0, -4.8, 1.03, .965], [2300, 0, 0, -4, 1, 1],
    [2390, 0, 0, -5, 1.09, .9], [2500, 1.5, -6, 1, .95, 1.07, 'out'], [2600, 3, 0, 7, 1.08, .92, 'in'], [2740, 3, 0, 4, .985, 1.02], [2880, 3, 0, 4.6, 1, 1],
    [3500, 3, 0, 5.2, 1.03, .965], [4120, 3, 0, 4.6, 1, 1], [4300, 3, -2.5, 4, 1, 1.02, 'out'], [4390, 3, 0, 5, 1.03, .97, 'in'], [4480, 3, -2.5, 4, 1, 1.02, 'out'], [4570, 3, 0, 5, 1.03, .97, 'in'],
    [5000, 3, 0, 4.6, 1, 1], [5090, 3, 0, 5.6, 1.09, .9], [5200, 1.5, -6, 0, .95, 1.07, 'out'], [5300, 0, 0, -7, 1.08, .92, 'in'], [5440, 0, 0, -3.4, .985, 1.02], [5600, 0, 0, -4, 1, 1]] },
  // Tall. Up on her toes with her head right back, cranes a bit higher, drops onto her heels and goes up again.
  watching: { loop: 320, keys: [
    [0, 0, 0, 0, 1.1, .87], [170, 0, -4, 22, .85, 1.2, 'out'], [320, 0, 0, 15, .9, 1.14], [1100, 0, -1, 18, .87, 1.185], [2000, 0, 0, 16, .885, 1.16], [2110, 0, 0, 9, 1.08, .91, 'in'], [2290, 0, -2, 19, .86, 1.19, 'out'], [2480, 0, 0, 15, .9, 1.14]] },
  // Paces, crouched. Four quick steps one way, a look, four quick steps back. She turns short of her own words.
  nervous: { loop: 90, keys: [
    [0, 0, 0, 0, 1, 1], [90, 14, 0, 3, 1.12, .84], [160, 10, -5, -12, 1, .96, 'out'], [230, 8, 0, -9, 1.1, .85, 'in'], [300, 5, -5, -13, 1, .96, 'out'], [370, 3, 0, -9, 1.1, .85, 'in'], [440, 0, -5, -12, 1, .96, 'out'], [510, -1, 0, -4, 1.15, .78, 'in'],
    [610, -2, 0, -7, 1.03, .93, 'out'], [860, -2, 0, -7, 1.06, .89], [950, -2, 0, -6, 1.12, .84], [1020, 0, -5, 11, 1, .96, 'out'], [1090, 2, 0, 7, 1.1, .85, 'in'], [1160, 5, -5, 13, 1, .96, 'out'], [1230, 7, 0, 7, 1.1, .85, 'in'], [1300, 10, -5, 10, 1, .96, 'out'], [1370, 13, 0, 0, 1.15, .78, 'in'],
    [1470, 13, 0, -12, 1.03, .93, 'out'], [1720, 13, 0, -10, 1.06, .89], [1810, 14, 0, 3, 1.12, .84]] },
  // Sees it and gets down behind her ledge, flat. Then, for as long as it lasts: eyes over the top, a slow look, straight back down, and a scurry to the other end to try from there. She never comes out from behind it.
  braced: { loop: 300, keys: [
    [0, 0, 0, 0, 1, 1], [80, 0, -7, 5, .89, 1.15, 'out'], [200, 0, 22, -3, 1.2, .72, 'in'], [300, 0, 15, 0, 1.15, .82], [560, 0, 17, 0, 1.18, .78], [820, 0, 15, 0, 1.15, .82],
    [980, 0, 19, 0, 1.2, .74], [1540, 0, 14.5, 0, .89, 1.17], [1700, 0, 16, 0, .93, 1.11], [2200, 0, 15, 0, .9, 1.15], [2290, 0, 14, 0, .87, 1.19, 'out'], [2390, 0, 25, 0, 1.2, .72, 'in'], [2500, 0, 15, 0, 1.14, .84],
    [2580, 2, 20, 7, 1.12, .8], [2660, 4, 15, -3, 1.13, .84], [2740, 6, 20, 7, 1.12, .8], [2840, END, 15, 0, 1.15, .82]] },
  // Twice, the second one smaller, and lands it.
  delighted: { keys: [
    [0, 0, 0, 0, 1, 1], [110, 0, 0, 3, 1.17, .79], [170, 0, -8, -4, .87, 1.18, 'out'], [330, 0, -34, -13, .98, 1.03, 'out'], [420, 0, -35, 9, 1, 1], [590, 0, 0, 2, .9, 1.13, 'in'], [640, 0, 0, 0, 1.18, .8, 'cut'],
    [730, 0, -8, 5, .9, 1.13, 'out'], [860, 0, -20, 13, 1, 1.02, 'out'], [1010, 0, 0, 1, .94, 1.08, 'in'], [1060, 0, 0, 0, 1.13, .86, 'cut'], [1190, 0, 0, -2, .97, 1.04], [1310, 0, 0, 0, 1.01, .99], [1500, 0, 0, 0, 1, 1]] },
  // The air goes out of her and she slumps against the side of the phone. Stays there. One long sigh.
  unimpressed: { keys: [
    [0, 0, 0, 0, 1, 1], [120, -1, -3, -6, .95, 1.08, 'out'], [330, 7, 0, 27, 1.14, .82, 'in'], [440, 4, 0, 20, 1.03, .95], [580, 6, 0, 24, 1.1, .86], [1250, 6, 0, 24, 1.1, .86], [1650, 5, 0, 21, 1.02, .94], [2050, 7, 0, 26, 1.15, .8], [2700, 6, 0, 24, 1.1, .86], [3400, 6, 0, 24.6, 1.12, .84]] },
  // Only ever on the end screen, where the empty half is beside her: a cartwheel out into it, one big jump where there is nothing over her head, and a cartwheel home, chest out.
  record: { keys: [
    [0, 0, 0, 0, 1, 1], [80, 4, 0, 9, 1.17, .78], [330, -RUN, 0, -352, .98, 1.04], [390, -RUN, 0, -360, 1.2, .74, 'cut'],
    [430, -RUN, -9, -360, .87, 1.18, 'out'], [570, -RUN, -50, -374, .98, 1.04, 'out'], [640, -RUN, -51, -368, 1, 1], [760, -RUN, 0, -361, .91, 1.12, 'in'], [810, -RUN, 0, -360, 1.19, .75, 'cut'],
    [860, -RUN, 0, -352, 1.1, .85], [1070, 0, 0, -4, .98, 1.04], [1120, 0, 0, 0, 1.17, .78, 'cut'], [1230, 0, -5, 0, .93, 1.1, 'out'], [1330, 0, 0, -3, 1.06, .93, 'in'], [1470, 0, 0, -6, .93, 1.1], [2300, 0, 0, -6, .95, 1.07]] },
  // Out the top of the room, so: a full backflip.
  milestone: { keys: [
    [0, 0, 0, 0, 1, 1], [190, 3, 0, 7, 1.19, .74], [250, 5.5, -14, 0, .88, 1.14, 'out'], [540, 3, -60, -170, 1, .96, 'out'], [620, 3, -62, -215, 1, .96], [870, 1, -8, -352, .92, 1.1, 'in'], [920, 0, 0, -360, 1.2, .74, 'cut'], [1060, 0, -4, -366, .93, 1.09], [1190, 0, 0, -358, 1.05, .95],
    [1320, 0, 0, -360, 1, 1], [1430, 0, 0, -356, 1.14, .84], [1480, 0, -8, -362, .9, 1.14, 'out'], [1620, 0, -26, -371, 1, 1, 'out'], [1780, 0, 0, -359, .94, 1.08, 'in'], [1830, 0, 0, -360, 1.14, .85, 'cut'], [1980, 0, 0, -361, .98, 1.02], [2130, 0, 0, -360, 1, 1]] },
  // Jolts, hangs there a beat too long, and is gone over the edge. Two eyes over the top come next, and those are `braced`.
  collapse: { keys: [
    [0, 0, 0, 0, 1, 1], [60, 0, 0, 0, 1.08, .9], [180, 0, -30, 9, .88, 1.18, 'out'], [340, 0, -34, 12, .9, 1.14], [510, 0, 76, 0, .92, 1.12, 'in']] },
};

/** A piece is on its way down: nothing of her but the roof. */
const FLINCH: Move = { keys: [[0, 0, 15, 0, 1.15, .82], [110, 0, 31, 0, 1.1, .78, 'in'], [640, 0, 31, 0, 1.1, .78], [800, 0, 15, 0, 1.15, .82]] };
/** It is down. She feels it, slips along to the other end, and up she pops to see what is left. */
const LOOK: Move = { keys: [
  [0, 0, 31, 0, 1.1, .78], [60, 0, 34, 0, 1.14, .72, 'out'], [140, END, 31, 0, 1.1, .78], [290, END, 12, 0, .85, 1.2, 'out'], [410, END, 17, 0, .99, 1.02], [520, END, 15, 0, .92, 1.12], [900, END, 16, 0, .93, 1.11],
  [1010, END, 22, 0, 1.17, .73, 'in'], [1120, END, 15, 0, 1.15, .82]] };

/** Seconds a line is up at least. Any less and nobody has read it. */
const READ = 0.9;
/** Milliseconds her card takes to go. */
export const SHUT = 110;
const praise = (line: string): boolean => HERO.includes(line) || STREAK.includes(line);
/** Seconds each mood is hers before anything smaller may take it off her. A fright cuts a reaction off on its landing, and once she is pacing she gets to the end of the ledge. */
const HOLD: Record<Mood, number> = { idle: 0, watching: 0, nervous: 0.9, braced: 0.8, delighted: 0.64, unimpressed: 0.75, milestone: 1.32, collapse: 9, record: 1.5 };
const DOOR = 0.3;                                                            // seconds until the end screen's wall is down. `shutter` in app.css

const LIME = '#C0FF71', RED = '#ED3F21';
const AIR = 320, STROKES = 36;                                               // the canvas she makes a scene in, CSS px
interface Stroke { x: number; y: number; vx: number; vy: number; angle: number; length: number; width: number; life: number; ttl: number; red: boolean }

/** Pip: one supplied sprite, animated whole. Never redrawn, never past her native 300 device pixels. */
export class Pip {
  readonly el = document.createElement('div');
  /** The most device pixels she has ever been drawn at. Has to stay at or under 300. */
  peak = 0;
  /** The shelf she stands on for the whole run, screen y in CSS px, and the lowest a thing hanging over her head comes. */
  ledge = 0; roof = 0;
  /** Called with how many px that thing has to give when she comes up under it. */
  bump: ((px: number) => void) | null = null;
  private cast = document.createElement('div'); private cut = -1; private shoved = 0;      // her, her shadow and her marks: all of it stops at the edge she ducks behind
  private img = new Image(300, 300);
  private shadow = document.createElement('div');
  private air = document.createElement('canvas'); private ink = this.air.getContext('2d')!; private dirty = false;
  private strokes: Stroke[] = Array.from({ length: STROKES }, () => ({ x: 0, y: 0, vx: 0, vy: 0, angle: 0, length: 0, width: 0, life: 0, ttl: 0, red: false }));
  private cursor = 0; private beat = 0;
  private sayer = document.createElement('div'); private card = document.createElement('p'); private hush = 0; private quiet = 9; private cry = false;
  private busy = -9; private rush = false;                                    // seconds something else still hangs where her words go, and whether such things come faster than she can talk
  private cardX = 0; private cardW = 0; private tail = 0;                       // the card: where its left edge is, how wide it is and its pointer
  private next: { line: string; ms: number; wait: number } | null = null;

  private W = 1; private H = 1; private native = 100; private size = 83; private unit = 1;
  private on = false; private seated = false; private behind = 0; private way = 1; private tight = false;
  private counting = false;                                                    // the end screen's number is still going up, and she has not made up her mind
  private now: Mood = 'idle'; private left = 0; private t = 0; private fired = 0;
  private bit: Move | null = null; private from = 0; private far = false;      // the small thing she is doing without leaving her mood, when it began, and which end of the ledge she is hiding at
  private pose = new Float32Array([0, 0, 0, 1, 1]); private was = new Float32Array(5); private blend = 1;
  private ax = 0; private ay = 0; private x = 0; private y = 0;
  private hop = 0; private hopTime = 0; private hx = 0; private hy = 0; private crouch = 0; private flip = 0;
  private tilt = 0; private swing = 0; private eye = 0; private thumb = 0; private other: HTMLElement | undefined;
  private r = 0; private sx = 1; private sy = 1;                             // as she was last drawn
  private r0 = 0; private sx0 = 1; private sy0 = 1; private up0 = 0;         // and as she was when this hop began

  constructor(host: HTMLElement) {
    this.el.className = 'stagepip off';
    this.img.src = src; this.img.alt = ''; this.img.decoding = 'sync';
    this.shadow.className = 'shadow'; this.sayer.className = 'sayer'; this.card.className = 'say';
    this.sayer.append(this.card);
    this.cast.className = 'cast'; this.cast.append(this.shadow, this.air, this.img);
    this.el.append(this.cast, this.sayer);                                      // her words are never behind anything
    host.appendChild(this.el);
    this.fit();
    addEventListener('resize', () => this.fit());
    host.addEventListener('stacked:beat', (e) => {
      const { what, mood } = (e as CustomEvent<Beat>).detail;
      if (what === 'land') this.counting = false;
      if (what === (mood === 'record' ? 'best' : 'land') && mood) this.mood(mood, 3400);
    });
    // She watches the thumb, which is to say the piece: it goes where the thumb goes, and starts again from the middle each time.
    host.addEventListener('pointerdown', (e) => { if (e.isPrimary) this.thumb = e.clientX; });
    host.addEventListener('pointermove', (e) => { if (!e.isPrimary) return; this.eye = Math.max(-1, Math.min(1, this.eye + ((e.clientX - this.thumb) / this.W) * 3)); this.thumb = e.clientX; });
  }
  private fit(): void {
    const ratio = devicePixelRatio || 1, crisp = Math.min(2, ratio);
    this.W = innerWidth; this.H = innerHeight;
    this.native = 300 / ratio;                                               // drawn at 1:1 and only ever scaled down from there
    this.size = Math.min(this.native / PEAK, 94, this.W * 0.22);             // no bigger beside a small screen than beside a large one
    this.unit = this.size / 83;
    this.img.style.width = this.img.style.height = `${this.native}px`;
    this.air.width = this.air.height = AIR * crisp; this.air.style.width = this.air.style.height = `${AIR}px`;
    this.ink.setTransform(crisp, 0, 0, crisp, (AIR / 2) * crisp, (AIR / 2) * crisp);
  }

  /** A reaction. In the middle of a hop it keeps until she has landed, and is played once. */
  mood(m: Mood, ms = 1500): void {
    if (this.counting) return;
    if (this.now === 'milestone' && this.left && this.t < 2 && (m === 'delighted' || m === 'watching')) return;      // once a run. A bonus in the same breath does not cut it short
    if (m === 'watching') this.eye = 0;                                      // that one has been let go, and the next starts in the middle
    if (m === 'watching' || m === 'nervous' || m === 'braced') {
      if (this.scared) { if (m === 'watching') this.act(FLINCH); if (m !== 'braced') return; }      // nobody stands up to watch a piece fall while the tower is going
      else if (this.left && this.t < HOLD[this.now]) { this.left = HOLD[this.now] - this.t; return; }
    }
    this.left = ms / 1000;
    if (m === 'collapse') { this.quiet = 0; if (this.hush > 0) this.shush(); }      // she is about to be somewhere else, and what she says to pass the time there is for a tower that still stands
    if (m === this.now && (this.t < 0.3 || this.scared)) return;             // she does not get up to duck again
    this.start(m);
  }
  private get scared(): boolean { return this.now === 'braced' || this.now === 'nervous'; }
  private start(m: Mood): void { this.now = m; this.t = 0; this.turn(null, 0); this.was[2] = ((((this.was[2]! + 180) % 360) + 360) % 360) - 180; }
  /** Something else from here, starting `ms` into it, at whichever end of the ledge she is nearer. */
  private turn(bit: Move | null, ms: number): void { this.bit = bit; this.from = this.t - ms / 1000; this.fired = 0; this.far = this.pose[0]! > END / 2; this.was.set(this.pose); this.blend = 0; }
  /** Only once she is down behind her ledge, and only there. */
  private act(bit: Move): void { if (this.now === 'braced' && this.t > 0.3 && !this.hop && !reduced()) this.turn(bit, 0); }
  /** A piece has come down on the pile. */
  thud(): void { this.act(LOOK); }

  /**
   * A bonus is about to hang where her words go, for `s` seconds. She takes hers down for it, and news that nobody can have read yet she
   * says again afterwards. When they come so fast that the next would cut her off as well, she has nothing to say about any of them.
   * True if there was anything to take down.
   */
  clear(s: number): boolean {
    const up = this.hush > 0, line = this.card.textContent!;
    this.rush = this.busy > -READ; this.busy = up ? s + SHUT / 1000 : s;
    if (this.next && praise(this.next.line)) this.next = null;
    if (!up) return false;
    if (!this.next && !this.cry && !praise(line) && this.quiet < READ) this.next = { line, ms: (this.hush + this.quiet) * 1000, wait: this.busy };
    this.shush();
    return true;
  }
  /** Nothing to say is said with nothing. `wait` holds it back that many seconds, and it always waits for the line before it to have been read. */
  say(line: string, ms = Math.max(1500, 700 + line.length * 42), wait = 0): void {
    if (this.rush && praise(line)) return;
    this.next = null;
    if (!line) return;
    wait = Math.max(wait, this.busy, this.hush > 0 ? READ - this.quiet : 0);
    if (wait > 0) { this.next = { line, ms, wait }; return; }
    const c = this.card, w = this.W;
    for (const a of c.getAnimations()) a.cancel();
    c.textContent = line; c.className = this.seated ? 'say on over' : 'say on'; this.quiet = 0; this.cry = NERVOUS.includes(line) || CRITICAL.includes(line) || HIDING.includes(line);
    // During a run it stands to her left, under the number and beside the strikes. On the title it hangs under her feet.
    this.cardW = c.offsetWidth;
    this.cardX = (this.seated ? w - 84 * this.unit : w - 36) - this.cardW;
    c.style.left = `${this.cardX.toFixed(1)}px`; this.tail = 0; this.hush = ms / 1000;
    play(c, [{ opacity: 0, transform: 'scale(.5)' }, { opacity: 1, transform: 'scale(1.08)', offset: 0.45 }, { transform: 'scale(.98)', offset: 0.72 }, { opacity: 1, transform: 'none' }], 260, 'ease-out');
  }
  /** Only if she has been quiet a while, and nothing worse comes up in the next breath. For remarks that are not news. */
  mutter(line: string): void { if (this.quiet > 4) this.say(line, undefined, 0.2); }
  private shush(): void {
    this.hush = 0; this.card.classList.remove('on');
    for (const a of this.card.getAnimations()) a.cancel();                   // or an entrance still under way would bring it back
    play(this.card, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.86)' }], SHUT, 'ease-in');
  }

  /**
   * For as long as a run lasts she stands on a ledge up on the right, over the lean meter: no thumb covers it, nothing can be
   * dropped there, and what she is drawn looking at is the game. Whatever she was saying ends with the run,
   * and she stays put while the end screen's wall comes down in front of her.
   */
  seat(on: boolean): void {
    this.busy = -9; this.rush = false; if (!on) { this.next = null; if (this.hush > 0) this.shush(); }
    this.behind = !on && this.seated && !reduced() ? DOOR : 0; this.el.classList.toggle('behind', this.behind > 0);
    if ((this.counting = !on && this.seated)) { this.start('watching'); this.left = 9; }      // what she thinks of it she thinks once she has seen the number
    this.seated = on; this.eye = 0;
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

  /** Where she is put on the title and the end screen, in screen px, and how the stack is standing. `high` once it is tall enough to crane at. */
  update(dt: number, x: number, y: number, lean: number, dir: number, high: boolean): void {
    if (!this.on) return;
    const u = this.unit;
    if (this.behind > 0) {
      if ((this.behind -= dt) > 0) return;
      this.el.classList.remove('behind'); this.leap(-this.size / 2, y, x, y); this.ax = x; this.ay = y;      // and round the side of it she comes, up to her words
    }
    if (this.seated) { x = this.W - 46 * u; y = this.ledge; }
    this.way = x > this.W / 2 ? 1 : -1; this.tight = !this.seated && this.way < 0;      // the end screen: the record is right above her and the verdict right beside her
    if (this.ax < 0) {
      this.x = x; this.y = y; this.leap(this.hx < 0 ? x : this.hx, this.hy, x, y);
      this.el.classList.remove('off'); this.other?.remove(); this.other = undefined;     // seen only once she has been placed, in the same breath as the other one goes
    }
    else if (Math.hypot(x - this.ax, y - this.ay) > 60) this.leap(this.x, this.y, x, y);
    this.ax = x; this.ay = y;

    this.quiet += dt; this.busy -= dt;
    if (this.next && (this.next.wait -= dt) <= 0) this.say(this.next.line, this.next.ms);
    // A fright lasts as long as the danger does. The slack is what stops her flickering on the line.
    const now = this.now, scared = this.scared, calm = lean > (now === 'braced' ? 0.75 : 0.84) ? 'braced' : lean > (scared ? 0.57 : 0.62) ? 'nervous' : high ? 'watching' : 'idle';
    if (!this.hop) {
      this.t += dt; this.left = Math.max(0, this.left - dt);
      const fright = calm === 'braced' || (calm === 'nervous' && now === 'watching');
      if (now !== calm && (scared || fright ? this.t >= HOLD[now] || (scared && fright) : !this.left)) { this.left = 0; this.start(calm); }
      this.blend = Math.min(1, this.blend + dt * 11);
      this.sample();
    }
    // A fright is over when she says so: what she cried out goes as soon as it has been read.
    if (this.hush > 0 && ((this.hush -= dt) <= 0 || (this.cry && this.quiet > 1.1 && !this.scared))) this.shush();

    // And in a long one she does not go quiet. She would rather say it with her head up.
    if (this.now === 'braced' && this.t > 1 && this.quiet > (this.pose[4]! > 1 ? 6.5 : 9)) this.say(deal(HIDING));

    // With the stack, and after the piece in the hand. On a spring, so she swings past and settles. Her words are on her left: she stands up straight to say them. Behind her ledge she lies flat, and leans out to look.
    const lean0 = Math.max(this.hush > 0 ? 0 : -6, dir * Math.min(1, lean) * 9 * (now === 'braced' ? Math.max(0.3, Math.min(1.2, (this.pose[4]! - 0.7) * 2.6)) : 1) + (this.seated && !scared ? this.eye * 9 : 0));
    this.swing += ((lean0 - this.tilt) * 130 - this.swing * 13) * dt; this.tilt += this.swing * dt;
    const p = this.pose, way = this.way, low = this.tight && now !== 'record';
    // On her ledge a jump is as high as the room over her head, and what hangs there gives a little when she hits it.
    const spring = this.seated ? Math.min(1, (y - this.roof + GIVE - TALL * this.size) / (62 * u)) : low ? 0.4 : 1;
    let px = x + p[0]! * u * way + this.tilt * 0.35, py = y + p[1]! * u * (p[1]! < 0 || low ? spring : 1), r = p[2]! * (low && now === 'watching' ? 1 : way) + this.tilt, sx = p[3]!, sy = p[4]!, ground = y;
    if (this.hop > 0) {
      this.hop += dt;
      const t = (this.hop - this.crouch) / this.hopTime;
      if (t < 0) { const c = Math.sin((this.hop / this.crouch) * Math.PI * 0.5); px = this.hx; py = this.hy - this.up0 * (1 - c); ground = this.hy; if (this.cut > 0) { py += (Math.min(this.hy, this.cut) - py) * c; ground = this.cut; } sx = this.sx0 + (1.17 - this.sx0) * c; sy = this.sy0 + (0.78 - this.sy0) * c; r = this.r0 + (this.tilt - this.r0) * c; }
      else if (t < 1) {
        this.up0 = 0;
        const side = Math.sign(x - this.hx) || 1, arc = Math.abs(y - this.hy) * 0.25 + (this.tight ? 18 : 44) * u;
        px = this.hx + (x - this.hx) * t * (this.tight ? 1 : 2 - t); py = this.hy + (y - this.hy) * t - arc * 4 * t * (1 - t); ground = this.H * 2;
        const v = Math.abs(1 - 2 * t); sx = 1.03 - 0.13 * v; sy = 0.97 + 0.18 * v;
        r = this.flip ? -this.flip * 360 * t * t * (3 - 2 * t) : side * 15 * Math.sin(t * Math.PI * 2);
        if (t < (this.tight ? 0.4 : 0.7)) this.trail(dt, x - this.hx, y - this.hy);
      } else { this.hop = 0; this.land(); this.sample(); }
    }
    const b = this.size / this.native, top = Math.max(sx, sy) * this.size * (devicePixelRatio || 1);
    if (top > this.peak) this.peak = top;
    if ((import.meta.env.DEV || import.meta.env.VITE_LAB) && top > 300.01) throw new Error(`Pip at ${top.toFixed(1)} device px. 300 is the law.`);
    this.x = px; this.y = py; this.r = r; this.sx = sx; this.sy = sy;
    this.edge(this.hop > this.crouch ? -1 : this.seated && !this.hop ? y : this.cut);
    const push = this.seated && !this.hop ? Math.max(0, Math.min(GIVE, this.roof + 3 - py + TALL * this.size * (1 - spin(r) * 0.12) * (spin(r) > 0.3 ? 1 : sy * Math.cos((r * Math.PI) / 180)))) : 0;
    if (push !== this.shoved) this.bump?.(this.shoved = push);
    // Small tilts pivot on her feet. A somersault has to turn about her middle, or she swings like a gate.
    const a = (((((r + 180) % 360) + 360) % 360) - 180) * (Math.PI / 180), about = Math.max(0, Math.min(1, (Math.abs(a) - 0.4) / 0.9)) * this.size * 0.36;
    px -= about * Math.sin(a); py -= about * (1 - Math.cos(a));
    const n = this.native;
    this.img.style.transform = `translate(${(px - n * 0.54).toFixed(2)}px,${(py - n * 0.85).toFixed(2)}px) rotate(${r.toFixed(2)}deg) scale(${(sx * b).toFixed(4)},${(sy * b).toFixed(4)})`;
    const lift = Math.max(0, Math.min(1, (ground - this.y) / 70)), sunk = Math.max(0, Math.min(1, (this.y - ground) / 12));
    this.shadow.style.opacity = ((1 - lift * 0.85) * (1 - sunk)).toFixed(2);
    this.shadow.style.transform = `translate(${this.x.toFixed(1)}px,${ground.toFixed(1)}px) scale(${(u * sx * (1 - lift * 0.45)).toFixed(3)})`;
    if (this.hush > 0) this.place(x, y);
    this.energy(dt, this.x, (this.now === 'braced' && !this.hop ? ground : this.y) - this.size * 0.36);
  }

  /** Nothing of her shows below this line. Under 0 there is no line. */
  private edge(y: number): void { if (y !== this.cut) { this.cut = y; this.cast.style.clipPath = y < 0 ? '' : `inset(-200px -200px ${(this.H - y).toFixed(1)}px -200px)`; } }

  private leap(fromX: number, fromY: number, x: number, y: number): void {
    const far = Math.hypot(x - fromX, y - fromY);
    this.r0 = ((((this.r + 180) % 360) + 360) % 360) - 180; this.sx0 = this.sx; this.sy0 = this.sy;
    this.hx = fromX; this.hy = fromY; this.crouch = fromY > this.H || fromX < 0 ? 0.01 : 0.13; this.hop = 1e-4;
    this.hopTime = 0.3 + Math.min(0.24, far / 1900); this.flip = far > 250 && fromY < this.H ? 1 : 0;
    if (this.hush > 0) this.shush();
    if (reduced()) { this.hop = 0; this.edge(-1); }                          // straight there, and out from behind the ledge
  }
  private land(): void {
    this.shadow.style.visibility = '';
    this.start(this.left ? this.now : 'idle');
    this.was.set([0, 0, 0, 1.18, 0.78]);
    this.blend = -0.6;
    for (let s = -1; s <= (this.tight ? -1 : 1); s += 2) for (let i = 0; i < 2; i++) this.stroke(s * (22 + i * 4) * this.unit, 27 * this.unit, s > 0 ? -0.1 - i * 0.45 : Math.PI + 0.1 + i * 0.45, 24 - i * 7, 6.5, 120, 0.26);
  }
  private place(x: number, y: number): void {
    // As high as it goes without the number's feet on it, however hard they come down.
    if (this.seated) { this.sayer.style.transform = `translateY(${y - 37}px)`; return; }
    y += 13;
    const tail = Math.round(Math.max(13, Math.min(this.cardW - 13, x - this.cardX)));
    if (tail !== this.tail) { this.tail = tail; this.card.style.setProperty('--tail', `${tail}px`); }
    this.sayer.style.transform = `translateY(${y.toFixed(1)}px)`;
  }

  // ---- the pose ------------------------------------------------------------------------------------------------
  private sample(): void {
    const p = this.pose;
    if (reduced()) { p.fill(0); p[2] = this.now === 'watching' ? 8 : 0; p[3] = p[4] = 1; return; }
    let { keys, loop } = this.bit ?? MOVES[this.now], ms = (this.t - this.from) * 1000, end = keys.at(-1)![0];
    if (ms > end && this.now === 'braced') { this.turn(null, ms = MOVES.braced.loop!); keys = MOVES.braced.keys; }      // and again, from the end she has got to
    else if (ms > end) ms = loop === undefined ? end : loop + ((ms - loop) % (end - loop));
    let i = 1;
    while (i < keys.length - 1 && ms > keys[i]![0]) i++;
    const a = keys[i - 1]!, b = keys[i]!, k = Math.max(0, Math.min(1, (ms - a[0]) / (b[0] - a[0]))), how = b[6];
    const e = how === 'out' ? 1 - (1 - k) * (1 - k) : how === 'in' ? k * k : how === 'cut' ? 1 - (1 - k) ** 3 : k * k * (3 - 2 * k);
    for (let c = 0; c < 5; c++) p[c] = (a[c + 1] as number) + ((b[c + 1] as number) - (a[c + 1] as number)) * e;
    if (this.now === 'braced' && this.far) { p[0] = END - p[0]!; p[2] = -p[2]!; }
    if (this.blend < 1) {                                                     // out of one pose and into the next, never a cut
      const w = Math.max(0, this.blend);
      for (let c = 0; c < 5; c++) p[c] = this.was[c]! + (p[c]! - this.was[c]!) * w;
    }
    this.cues(ms);
  }

  // ---- the energy around her -----------------------------------------------------------------------------------
  /** Marks land on the beat of the move, once per pass. */
  private cues(ms: number): void {
    const at = this.now === 'delighted' ? 330 : this.now === 'milestone' ? 540 : this.now === 'record' ? 570 : this.now === 'collapse' ? 180 : this.now !== 'braced' ? 0 : this.bit ? (this.bit === LOOK ? 60 : 0) : ms < 300 ? 200 : 2390;
    if (!at) return;
    if (ms < at) this.fired = 0;
    else if (!this.fired) {
      this.fired = 1;
      if (this.now === 'delighted') { if (!this.tight) this.burst(30, 90, 0.38, false); }      // by the verdict there is a word on every side of her
      else if (this.now === 'record') this.burst(38, 120, 0.42, false);
      else if (this.now === 'milestone') this.burst(44, 110, 0.5, false);
      else if (this.now === 'collapse') this.burst(30, 70, 0.34, true);
      // Up off the edge she has just gone down behind. The steep ones stop short of the card over her head, and none goes where her words are.
      else for (const s of [-1, 1]) for (let i = s < 0 && this.hush > 0 ? 1 : 0; i < 3; i++) { const a = 0.18 + i * 0.44 + (Math.random() - 0.5) * 0.14, d = 33 * this.unit; this.stroke(s * Math.cos(a) * d, (10 - Math.sin(a) * 33) * this.unit, s > 0 ? -a : Math.PI + a, 24 - i * 5, 7, 46, 0.3, true); }
    }
  }
  /** Out of both sides of her during a run, shoulders to feet, because over her head is the next piece. There is less room on the side of the phone's edge, so those are smaller and stay by her. At the end of the run, away from the pill and into the empty side. */
  private burst(length: number, speed: number, ttl: number, red: boolean): void {
    for (let i = 0; i < (this.seated ? 6 : 5); i++) {
      const row = (i % 3) - 1, near = this.seated && i > 2 ? 0.45 : 1, short = this.seated ? row : i % 2, tilt = row * 0.5 + 0.12;
      const a = (!this.seated ? (this.now === 'record' ? -0.42 : -0.7) + i * 0.3 : i > 2 ? tilt : Math.PI - tilt) + (Math.random() - 0.5) * 0.1, d = (!this.seated ? 40 : i > 2 ? 30 : 34) * this.unit;
      this.stroke(Math.cos(a) * d, Math.sin(a) * d * 1.08, a, length * (short ? 0.58 : 1) * (near + 1) / 2, short ? 6 : 8.5, speed * (short ? 0.8 : 1) * near * near, ttl, red);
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
    if (this.now === 'nervous' && !this.hop && (this.beat -= dt) <= 0) {
      this.beat = 0.36;
      for (let i = -1; i <= 1; i += 2) { const a = -Math.PI / 2 + i * 0.8; this.stroke(Math.cos(a) * 40 * this.unit, Math.sin(a) * 40 * this.unit, a, 18, 6.5, 14, 0.26); }      // off her corners, clear of the card over her head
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
