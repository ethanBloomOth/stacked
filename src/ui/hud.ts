import type { Kind } from '../sim/pieces';
import { BASELINE, Digits, widest } from './digits';
import { play, reduced } from './motion';
import { SHUT } from './pip';

const SEGMENTS = 21, DANGER = 13, HOT = 0.62, CRITICAL = 0.84;               // 13 / 21 is the 0.62 line
const TICKS = 16;
const MARGIN = 20, TOP = 13, CARD = 98, HANG = 16;                           // where the number starts, and the room the next card takes, CSS px
const UNDER = 20, ROW = 27;                                                  // the air under the number, and the row that hangs there
const TAG = 13;                                                              // half the height of the record's tag, which stands on its line
const BESIDE = 155;                                                          // clear of the third strike, from the margin
const CROSS = 'M12 8.6 17.9 2.7 21.3 6.1 15.4 12 21.3 17.9 17.9 21.3 12 15.4 6.1 21.3 2.7 17.9 8.6 12 2.7 6.1 6.1 2.7Z';
const SHOCK = Array.from({ length: 8 }, (_, i) => { const a = ((i + 0.5) * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a); return `M${12 + c * 15} ${12 + s * 15}L${12 + c * 24} ${12 + s * 24}`; }).join('');

const share = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
/** How far a line at `y` is above or below the nearer of the piece in the hand and its outline, CSS px. Under 0 it crosses one. */
const apart = (y: number, over: readonly number[]): number => Math.min(Math.max(over[1]! - y, y - over[2]!), Math.max(over[3]! - y, y - over[4]!));

interface Tick { el: HTMLElement; num: Text; n: number; seen: number; y: number }

/** Everything typographic during a run. DOM, so the type is always crisp and the hexes are always exact. */
export class Hud {
  readonly el = document.createElement('div');
  /** Pictures of the pieces, supplied by the renderer. Until they exist the card stays empty. */
  thumbs: ((kind: Kind, pose: number) => string) | null = null;
  /** Whoever does the talking. */
  voice: { say(line: string, ms?: number): void; clear(s: number): boolean; thud(): void; seat(on: boolean): void; ledge: number; roof: number; bump: ((px: number) => void) | null } | null = null;
  /** The lowest line of the readout, CSS px from the top, with the number at its biggest. Whatever is in the hand belongs below it. */
  foot = 0;

  private digits = new Digits();
  private num: HTMLElement; private under: HTMLElement; private plus: HTMLElement; private marks: HTMLElement; private mark: SVGElement[];
  private card: HTMLElement; private shown: HTMLImageElement; private spare: HTMLImageElement;
  private meter: HTMLElement; private seg: HTMLElement[]; private dir: HTMLElement;
  private frame: HTMLElement; private line: HTMLElement; private best: HTMLElement; private dash: NodeListOf<HTMLElement>;
  private ticks: Tick[] = [];

  private W = 0; private H = 0; private top = 0; private bottom = 0; private size = 0; private meterHeight = 0;
  private scale = 1; private scaleTo = 1; private kick = 0; private vkick = 0; private awake = true;
  private taken = 0; private lit = 0; private mood = 0; private danger = -1; private inOpacity = -1; private floor = 0; private beside = 0; private hung = 0; private ledge = 0; private roof = 0;
  private bestCm = 0; private bestSeen: boolean | null = null; private beaten = false;
  // The record gives way to the piece in the hand: whether its tag has to go and how much of it still shows, how far the line has parted and where, and the seconds before either may come back.
  private shy = false; private tag = 1; private tagLeft = 0; private gap = 0; private mid = 0; private half = 0; private cut = 0; private rest = 0; private dt = 0;

  constructor(host: HTMLElement) {
    this.el.className = 'hud off';
    this.el.innerHTML = `
      <div class="ruler">${'<div class="tick"><i></i><span></span></div>'.repeat(TICKS)}</div>
      <div class="best"><i class="l"></i><i class="r"></i><span class="pill"></span></div>
      <div class="inset"></div>
      <div class="read"><div class="num"></div><span class="plus"></span>
        <div class="under"><span class="cm">cm</span><div class="marks">${`<svg class="mark" viewBox="0 0 24 24"><path class="shock" d="${SHOCK}"/><path class="x" d="${CROSS}"/></svg>`.repeat(3)}</div></div></div>
      <div class="next"><span>Next</span><div class="slot"><img alt=""><img alt=""></div></div>
      <div class="ledge"></div>
      <div class="lean"><div class="col">${'<i></i>'.repeat(SEGMENTS)}</div><div class="dir"><b></b></div></div>
      <div class="edge"></div>`;
    const $ = <T extends Element = HTMLElement>(s: string): T => this.el.querySelector<T>(s)!;
    this.num = $('.num'); this.under = $('.under'); this.plus = $('.plus'); this.marks = $('.marks'); this.mark = [...this.el.querySelectorAll<SVGElement>('.mark')];
    this.card = $('.next'); [this.shown, this.spare] = this.el.querySelectorAll<HTMLImageElement>('.slot img') as unknown as [HTMLImageElement, HTMLImageElement];
    this.meter = $('.lean'); this.seg = [...this.meter.querySelectorAll<HTMLElement>('.col i')].reverse(); this.dir = $('.dir');
    this.frame = $('.inset'); this.line = $('.best'); this.best = $('.best .pill'); this.dash = this.line.querySelectorAll('i');
    this.seg.forEach((s, i) => { if (i >= DANGER) s.className = 'red'; });
    for (const el of this.el.querySelectorAll<HTMLElement>('.tick')) { const num = document.createTextNode(''); el.lastElementChild!.append(num); this.ticks.push({ el, num, n: 0, seen: 0, y: -1 }); }
    this.num.append(this.digits.el);
    host.appendChild(this.el);
    this.fit();
    addEventListener('resize', () => this.fit());
  }

  /** Every size that depends on the phone, worked out once per resize so no frame ever reads layout. */
  private fit(): void {
    const s = getComputedStyle(this.el);
    this.W = innerWidth; this.H = innerHeight; this.top = parseFloat(s.paddingTop) || 0; this.bottom = parseFloat(s.paddingBottom) || 0;
    // As wide as the row allows, until the readout and everything above it would take more than 28% of the screen from the stack.
    this.size = Math.floor(Math.min(this.room / widest(199), (this.H * 0.28 - this.top - TOP - UNDER - ROW) / BASELINE));
    this.num.style.fontSize = `${this.size}px`; this.foot = this.top + TOP + this.size * BASELINE + UNDER + ROW;
    // Pip's ledge is level with the foot of the readout. The card over her head gives her what she needs, and on the shortest phones the ledge gives the rest.
    const pip = Math.min(83, this.W * 0.22) * 0.667 + 9, tall = Math.max(60, Math.min(82, this.foot - this.top - HANG - pip));
    this.roof = this.top + HANG + tall; this.ledge = Math.round(Math.max(this.foot, this.roof + pip));
    this.el.style.setProperty('--next', `${tall.toFixed(1)}px`); this.el.style.setProperty('--ledge', `${this.ledge}px`); this.house();
    this.meterHeight = this.meter.offsetHeight;
    this.refit(); this.scale = this.scaleTo; this.awake = true; this.tagLeft = this.best.offsetLeft;
  }
  /** Tells Pip where she lives. */
  private house(): void { if (this.voice) { this.voice.ledge = this.ledge; this.voice.roof = this.roof; this.voice.bump = (px) => { this.card.style.translate = px ? `0 ${(-px).toFixed(1)}px` : ''; }; } }
  /** From the margin to a clear gutter before the card. */
  private get room(): number { return this.W - MARGIN - CARD - 16; }
  /** Sized so the hundreds fit from the start: passing a metre makes the number bigger, never smaller. Only from 200 up does it give. */
  private refit(): void { this.scaleTo = Math.min(1, this.room / (widest(this.digits.value) * this.size)); }

  height(cm: number): void {
    if (cm < this.digits.value || reduced()) this.digits.jump(cm); else this.digits.set(cm);
    this.refit(); this.awake = true;
    if (this.bestCm && !this.beaten && cm > this.bestCm) { this.beaten = true; this.best.textContent = 'New best'; this.line.className = 'best snapped'; this.tag = 1; this.best.style.opacity = ''; }
  }
  /** Something extra, on the house. */
  bonus(cm: number): void {
    this.vkick += 3.4; this.awake = true;
    this.plus.textContent = `+${cm}`;
    this.beside = 0;
    this.hung = widest(this.digits.value) * this.size * this.scaleTo + 9 + MARGIN + 44 > this.W - CARD ? 1 : 0;
    // Beside the strikes is where Pip's words go. They are out of the way first, it does not keep her waiting, and it leaves upwards, because on its left is the third strike.
    const life = this.hung ? 900 : 1100, wait = this.hung && this.voice?.clear(life / 1000) ? SHUT : 0;
    play(this.plus, [{ opacity: 0, transform: 'translateY(14px) scale(.6)' }, { opacity: 1, transform: 'translateY(-1px) scale(1.12)', offset: 0.16 }, { opacity: 1, transform: 'none', offset: 0.26 }, { opacity: 1, transform: 'none', offset: 0.7 }, { opacity: 0, transform: `translate(${this.hung ? '0,-14px' : '-26px,0'}) scale(.7)` }], life, 'linear', wait);
  }
  /** The next one comes out as the last one lands, and she is right underneath. */
  next(kind: Kind, pose: number): void {
    this.voice?.thud();
    const src = this.thumbs?.(kind, pose);
    if (!src) return;
    const out = this.shown, inn = this.spare;
    inn.src = src; inn.className = 'on'; out.className = '';
    this.shown = inn; this.spare = out;
    // Vends: the old one drops out of the bottom, the new one falls in behind it.
    if (out.src) play(out, [{ opacity: 1, transform: 'none' }, { opacity: 1, transform: 'translateY(-5px)', offset: 0.3 }, { opacity: 1, transform: 'translateY(110%)' }], 210, 'ease-in');
    play(inn, [{ transform: 'translateY(-110%)' }, { transform: 'translateY(0) scale(1.1,.86)', offset: 0.5 }, { transform: 'translateY(-4%) scale(.97,1.04)', offset: 0.72 }, { transform: 'none' }], 380, 'ease-out', 130);
    play(this.card, [{ transform: 'none' }, { transform: 'translateY(4px)' }, { transform: 'none' }], 220, 'ease-out', 300);
  }
  strikes(n: number): void {
    this.mark.forEach((m, i) => m.classList.toggle('used', i < n));
    if (n > this.taken) {
      const m = this.mark[n - 1]!, last = n === 3;
      // The last one comes down three times the size, stands there long enough to be read, and only then takes its place.
      play(m.lastElementChild!, last ? [{ opacity: 0, transform: 'scale(8) rotate(-26deg)' }, { opacity: 1, transform: 'scale(7) rotate(-22deg)', offset: 0.05 }, { opacity: 1, transform: 'scale(2.6) rotate(5deg)', offset: 0.17 }, { opacity: 1, transform: 'scale(3.2) rotate(-3deg)', offset: 0.26 }, { opacity: 1, transform: 'scale(3)', offset: 0.34 }, { opacity: 1, transform: 'scale(3)', offset: 0.74 }, { opacity: 1, transform: 'scale(.8)', offset: 0.9 }, { opacity: 1, transform: 'none' }]
        : [{ opacity: 0, transform: 'scale(4.6) rotate(-26deg)' }, { opacity: 1, transform: 'scale(4) rotate(-22deg)', offset: 0.08 }, { opacity: 1, transform: 'scale(.72) rotate(6deg)', offset: 0.34 }, { opacity: 1, transform: 'scale(1.26) rotate(-4deg)', offset: 0.55 }, { opacity: 1, transform: 'none' }], last ? 1000 : 460, 'cubic-bezier(.5,0,.6,1)');
      play(m.firstElementChild!, [{ opacity: 0, transform: 'scale(.5)' }, { opacity: 1, transform: 'scale(.7)', offset: 0.05 }, { opacity: 0, transform: 'scale(1.5)' }], 420, 'cubic-bezier(.1,.7,.3,1)', 150);
      play(this.marks, [0, -9, 8, -6, 4, -2, 0].map((x) => ({ translate: `${x}px 0` })), 340, 'linear', 140);
      this.vkick -= last ? 4.4 : 3; this.awake = true;
    }
    this.taken = n;
  }
  /** `lost`: that was the last warning, and nothing about it blinks any more. */
  lean(danger: number, dir: number, lost = false): void {
    if (Math.abs(danger - this.danger) < 0.002 && lost === (this.mood > 3)) return;
    this.danger = danger;
    const lit = Math.max(1, Math.min(SEGMENTS, Math.floor(danger * SEGMENTS + 0.02)));      // the lowest one is always lit, so there is a meter to look at before there is anything to see on it
    for (; this.lit < lit; this.lit++) this.seg[this.lit]!.classList.add('on');
    for (; this.lit > lit; this.lit--) this.seg[this.lit - 1]!.classList.remove('on');
    const slack = 0.03, now = this.mood;
    const mood = lost ? 4 : danger > CRITICAL - (now > 2 ? slack * 3 : 0) ? 3 : danger > HOT - (now > 1 ? slack : 0) ? 2 : danger > 0.2 - (now ? slack : 0) ? 1 : 0;
    if (mood !== now) { this.mood = mood; this.el.dataset.lean = String(mood); }
    this.dir.style.transform = `translateY(${(-danger * this.meterHeight).toFixed(1)}px)`;
    const way = dir < 0 ? 'left' : 'right';
    if (this.dir.dataset.way !== way) this.dir.dataset.way = way;
  }
  say(line: string, ms?: number): void { this.voice?.say(line, ms); }

  /** The hairline round the little view of the base. 0 when the base is still on screen. */
  inset(opacity: number): void {
    if (Math.abs(opacity - this.inOpacity) < 0.01) return;
    this.inOpacity = opacity; this.frame.style.opacity = opacity.toFixed(2);
  }
  /** The height to beat. 0 hides the line. */
  record(cm: number): void {
    this.bestCm = cm; this.beaten = false; this.bestSeen = null; this.best.textContent = `Best ${cm}`; this.line.className = cm ? 'best' : 'best none'; this.tagLeft = this.best.offsetLeft; this.shy = false; this.tag = 1; this.gap = 0; this.best.style.opacity = '';
  }
  /**
   * Called every frame with a function from centimetres to screen y. Rules the left edge and marks the record.
   * `over`: how far left the piece in the hand reaches, the top and bottom of it and of its outline, and how far right. Whatever is level with either steps aside.
   */
  world(yOf: (cm: number) => number, over?: readonly number[]): void {
    const zero = yOf(0), pitch = zero - yOf(10), first = Math.max(1, Math.ceil((zero - this.H) / pitch)), low = this.H - this.bottom - 106 - (this.H < 700 ? 16 : 110) * Math.min(1, Math.max(0, this.inOpacity) * 5);
    // The record's line is wholly there or wholly not, with a little slack so it cannot flicker, and the figure it would strike out steps aside.
    const record = this.bestCm ? yOf(this.bestCm) : -1e3, slack = this.bestSeen ? 0 : 8, lit = record - this.floor > 14 + slack && this.H - record > 14 + slack;
    for (let k = 0; k < TICKS; k++) {
      const n = first + k, t = this.ticks[n % TICKS]!, y = yOf(n * 10), seen = Math.max(0, Math.min(1, (y - this.floor - 12) / 40, (low - y) / 40, lit && !this.beaten ? (Math.abs(y - record) - 10) / 4 : 1, over ? Math.max((over[0]! - 60) / 14, apart(y, over) / 12 - 1) : 1));
      if (seen !== t.seen) { t.seen = seen; t.el.style.opacity = seen.toFixed(2); }
      if (!seen) continue;
      if (t.n !== n) { t.n = n; t.num.data = String(n * 10); t.el.classList.toggle('major', n % 5 === 0); }
      if (Math.abs(y - t.y) > 0.05) { t.y = y; t.el.style.transform = `translateY(${y.toFixed(1)}px)`; }
    }
    if (!this.bestCm) return;
    if (lit !== this.bestSeen) { this.bestSeen = lit; this.line.style.opacity = lit ? '1' : '0'; }
    this.line.style.transform = `translateY(${record.toFixed(1)}px)`;
    this.part(record, over);
  }
  /**
   * Nothing lies over the piece in the hand. The record's tag goes when that piece or its outline comes near, and the line parts round them.
   * Both go in a blink, and come back slower, once a piece that has been let go is down and the next one is somewhere else. The tag never stops half way: faint lime is mud.
   */
  private part(y: number, over?: readonly number[]): void {
    let gap = 0;
    if (this.beaten) this.shy = false;
    else if (over) {
      const off = apart(y, over), right = over[5]!;                         // the corner of a box, which no rounded piece quite fills: sideways 6 px less will do
      this.shy = Math.max(off - TAG, this.tagLeft - right + 6) < (this.shy ? 22 : 14); gap = share((16 - off) / 12);
      this.mid = (over[0]! + right) / 2; this.half = (right - over[0]!) / 2 + 8; this.rest = 0.45;
    } else if ((this.rest -= this.dt) > 0) gap = this.gap; else this.shy = false;
    const tag = share(this.tag + (this.shy ? -this.dt / 0.07 : this.dt / 0.15));
    if (tag !== this.tag) { this.tag = tag; this.best.style.opacity = tag.toFixed(2); }
    this.gap = Math.max(this.gap - this.dt / 0.15, Math.min(this.gap + this.dt / 0.07, gap));
    const l = Math.round(this.mid - this.half * this.gap), to = Math.round(this.mid + this.half * this.gap), stub = this.tagLeft - to;
    const r = tag && stub > 0 && stub < 13 ? this.tagLeft : to, cut = this.gap ? l * 1e4 + r : 0;      // less than a dash and its gap is a crumb beside the tag, not a line
    if (cut === this.cut) return;
    this.cut = cut;
    this.dash[0]!.style.clipPath = cut ? `inset(0 ${this.W - l}px 0 0)` : ''; this.dash[1]!.style.clipPath = cut ? `inset(0 0 0 ${r}px)` : '';
  }
  show(on: boolean): void { this.el.classList.toggle('off', !on); this.house(); this.voice?.seat(on); }

  update(dt: number): void {
    this.dt = dt;
    if (!this.awake) return;
    const rolling = this.digits.step(dt);
    this.vkick += (-this.kick * 340 - this.vkick * 17) * dt; this.kick += this.vkick * dt;
    this.scale += (this.scaleTo - this.scale) * (1 - Math.exp(-dt * 16));
    if (!rolling && Math.abs(this.kick) + Math.abs(this.vkick) * 0.05 < 0.0006 && Math.abs(this.scaleTo - this.scale) < 0.0004) { this.awake = false; this.kick = this.vkick = 0; this.scale = this.scaleTo; }
    // However hard it is kicked, and whatever is still rolling, it stops short of the card.
    const px = this.size, s = Math.min(this.scale * (1 + this.kick), (this.room + 10) / (this.digits.right * px)), foot = this.scale * px * BASELINE;
    this.num.style.transform = `translateY(${(foot - s * px * BASELINE).toFixed(2)}px) scale(${s.toFixed(4)})`;
    this.under.style.transform = `translateY(${(foot + UNDER).toFixed(2)}px)`;
    // The bonus rides the last figure, on the number's own baseline: pushed out at once by anything that widens the number,
    // eased back in as it narrows. While there is no room for it there, it hangs beside the strikes.
    const edge = this.digits.right * px * s + 9, ease = this.awake ? 1 - Math.exp(-dt * 22) : 1;
    this.beside += (edge - this.beside) * (edge > this.beside ? 1 : ease);
    this.plus.style.translate = `${(this.beside + (BESIDE - this.beside) * this.hung).toFixed(2)}px ${(foot + this.hung * (UNDER + ROW - 3)).toFixed(2)}px`;
    this.floor = this.top + TOP + foot + UNDER + ROW + 11;
  }
  reset(): void { this.taken = 0; this.kick = this.vkick = 0; this.height(0); this.strikes(0); this.lean(0, 1); }
}
