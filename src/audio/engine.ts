import type { Kind } from '../sim/pieces';
import * as dsp from './dsp';

const KEY = 'stacked.mute';
// Major pentatonic from E5 to B6, so any run of clean placements is a tune. As high as a phone can sing without whistling.
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19], TOP = 8;
/** Each five of a streak climbs five notes, and the next five starts one note higher. Up here it cannot start any higher, so from then on every five has another note under it instead. */
const HIGHEST = TOP - 4, UNDER = [2, 4, 3];
/** Phrases, as steps of the scale. Whatever way round they go, they end on their highest note, and that one rings. */
const FIVES = [[4, 6, 7], [5, 4, 7], [3, 5, 7], [6, 5, 7]], HEROES = [[3, 5, 6, 8], [5, 3, 6, 8], [2, 4, 7, 8], [4, 6, 5, 8]];
const RECORD = [0, 2, 4, 3, 5, 7, 8], BEATEN = [2, 4, 6];
const STEP = 4;                        // creaks in each of three strengths
const WORSE = 0.62;                    // the lean at which the first alarm goes, and so does a creak
const PUSH = 0.34;                     // a sound played at this or louder pushes the creak down while it lasts

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private dry!: GainNode;
  private room!: GainNode;
  private rollGain!: GainNode;
  private rollSrc!: AudioBufferSourceNode;
  private slideGain!: GainNode;
  private strain!: GainNode;           // the creak's own way out, so that anything that matters can push it down
  private spill!: GainNode;            // and that of a landslide, for a warning
  private below!: BiquadFilterNode;    // and what lands on the floor beside the machine: duller, and half as loud
  private bank = new Map<string, AudioBuffer[]>();
  private raw = new Map<string, Float32Array[]>();
  private last = new Map<string, number>();
  private phraseAt = 0;
  private creaked = 0; private breath = 1; private worry = 0; private due = false;      // when the last creak is over, how long the breath after it is beside a usual one, the lean it was last asked about, and whether one is owed
  private air: GainNode | null = null; private slip: GainNode | null = null;
  private knockAt = 0; private knockWas = 0; private heaped = false;
  muted = false;

  constructor() { try { this.muted = localStorage.getItem(KEY) === '1'; } catch { /* private mode: starts with sound on */ } }

  /** Synthesis is split into small jobs so the loading screen never drops a frame. */
  jobs(): Array<() => void> {
    const out: Array<() => void> = [], add = (name: string, ...make: Array<() => Float32Array>): void => void out.push(() => { for (const m of make) this.raw.set(name, [...(this.raw.get(name) ?? []), m()]); });
    const hz = (step: number): number => 659.25 * Math.pow(2, SCALE[step]! / 12);
    for (let i = 0; i < 8; i++) add('thud', () => dsp.thud(i));
    for (let i = 0; i < 6; i++) { add('slap', () => dsp.slap(i)); add('click', () => dsp.click(i)); }
    for (let i = 0; i < 3; i++) add('creak', ...Array.from({ length: STEP }, (_, k) => () => dsp.creak(i * STEP + k, i / 2)));
    for (let i = 0; i < 3; i++) add('chime', ...[0, 1, 2].map((k) => () => dsp.chime(hz(i * 3 + k), 0)));
    add('ring', ...[6, 7, 8].map((k) => () => dsp.chime(hz(k), 1)));
    for (let i = 0; i < 3; i++) add('crack', () => dsp.crack(i));
    add('warn', () => dsp.warn(1), () => dsp.warn(2), () => dsp.warn(3));
    add('roll', dsp.rollLoop); add('slide', dsp.slideLoop); add('whoosh', dsp.whoosh); add('sting', dsp.sting); add('whistle', dsp.whistle); add('cabinet', dsp.cabinet); add('crash', dsp.crash); add('heap', dsp.heap);
    return out;
  }

  /** Must be called from inside a touch. Sound is a bonus: if a phone refuses it, the game carries on silent. */
  unlock(): void { try { this.wake(); } catch { this.ctx = null; } }
  private wake(): void {
    if (this.ctx) { if (this.ctx.state !== 'running') void this.ctx.resume(); return; }
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'ambient';
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.master = new GainNode(ctx, { gain: this.muted ? 0 : 0.9 });
    const limit = new DynamicsCompressorNode(ctx, { threshold: -10, ratio: 12, attack: 0.002, release: 0.16, knee: 6 });
    this.master.connect(limit).connect(ctx.destination);
    this.dry = new GainNode(ctx, { gain: 1 });
    this.dry.connect(this.master);
    // Tiled bathroom: short, bright, fluttery. It fades as the stack climbs out of the room.
    const rate = ctx.sampleRate, ir = ctx.createBuffer(2, Math.floor(rate * 0.9), rate); // a convolver only accepts the context's own rate
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c), rnd = dsp.noiseSource(900 + c);
      for (let i = 0; i < d.length; i++) { const t = i / rate; d[i] = rnd() * Math.exp(-t * 7.5) * (0.55 + 0.45 * Math.cos(t * 6.283 * 58)) * (t < 0.006 ? 0 : 1); }
    }
    const verb = new ConvolverNode(ctx, { buffer: ir });
    this.room = new GainNode(ctx, { gain: 0.32 });
    this.dry.connect(verb).connect(this.room).connect(this.master);
    this.strain = new GainNode(ctx, { gain: 1 }); this.strain.connect(this.dry);
    this.spill = new GainNode(ctx, { gain: 1 }); this.spill.connect(this.dry);
    this.below = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1100, Q: 0.5 }); this.below.connect(new GainNode(ctx, { gain: 0.5 })).connect(this.dry);
    for (const [name, list] of this.raw) {
      this.bank.set(name, list.map((x) => { const b = ctx.createBuffer(1, x.length, dsp.RATE); b.copyToChannel(x as Float32Array<ArrayBuffer>, 0); return b; }));
    }
    this.raw.clear();
    const loop = (name: string, to: AudioNode): [AudioBufferSourceNode, GainNode] => { const g = new GainNode(ctx, { gain: 0 }), src = new AudioBufferSourceNode(ctx, { buffer: this.bank.get(name)![0]!, loop: true }); src.connect(g).connect(to); src.start(); return [src, g]; };
    [this.rollSrc, this.rollGain] = loop('roll', this.dry); [, this.slideGain] = loop('slide', this.spill);
    this.ctx = ctx;
    void ctx.resume();
  }

  /** `into` starts that many seconds into the sound, without a click. Without an `index` it is any one but the last. Returns its own volume, for the few that may be cut short. */
  private play(name: string, gain: number, rate = 1, index?: number, delay = 0, into = 0, to: AudioNode = this.dry): GainNode | null {
    const list = this.bank.get(name);
    if (!this.ctx || !list || this.ctx.state !== 'running') return null;
    const n = list.length, i = index ?? (n > 1 ? ((this.last.get(name) ?? 0) + 1 + Math.floor(Math.random() * (n - 1))) % n : 0), now = this.ctx.currentTime;
    this.last.set(name, i);
    const src = new AudioBufferSourceNode(this.ctx, { buffer: list[i]!, playbackRate: rate });
    const g = new GainNode(this.ctx, { gain });
    src.connect(g).connect(to);
    if (into > 0.02) { g.gain.value = 0; g.gain.setTargetAtTime(gain, now, 0.012); }
    src.start(now + delay, into * rate);
    if (gain >= PUSH && to === this.dry) this.duck(this.strain, 0.3, now + delay, 0.22);
    return g;
  }
  /** Pushes one way out down to `level`, from `at`, and `long` seconds later lets it come back. */
  private duck(way: GainNode, level: number, at: number, long: number): void { const g = way.gain; g.cancelScheduledValues(this.ctx!.currentTime); g.setTargetAtTime(level, at, 0.006); g.setTargetAtTime(1, at + long, 0.09); }
  /** Notes of the scale, one after another. Two rewards for the same piece are one reward: the first phrase wins. */
  private phrase(steps: readonly number[], gain: number, beat: number): void {
    const now = this.ctx?.currentTime ?? 0;
    if (now < this.phraseAt) return;
    this.phraseAt = now + 0.4;
    steps.forEach((n, i) => { const end = i === steps.length - 1; this.play(end ? 'ring' : 'chime', gain * (0.9 + Math.random() * 0.2) * (end ? 1.1 : 1), 1, end ? n - 6 : n, i * beat); });
  }

  /**
   * The loudest thing in an ordinary drop, always. Each product has its own: a soft pad, a dry slap, a hard tick that comes back once, `hop` seconds later. What it comes down `on`
   * is heard under it, and `high`, 0 to 1, is how much stack there is to take the weight: the more, the deeper.
   */
  land(kind: Kind, impact: number, hop: number, on: Kind | null, high: number): void {
    const v = (0.3 + 0.7 * Math.min(1, impact)) * (0.84 + Math.random() * 0.32), r = (1.05 - 0.13 * high) * (0.95 + Math.random() * 0.1);
    if (kind === 'pad') this.play('thud', v, r);
    else if (kind === 'liner') this.play('slap', 0.5 * v, r);
    else { this.play('click', 0.85 * v, r); this.play('thud', 0.3 * v, 1.5 * r); this.play('click', 0.16 * v, 1.12 * r, undefined, hop); }
    const heavy = kind === 'pad' ? 1 : kind === 'tampon' ? 0.6 : 0.25;
    if (!on) this.play('cabinet', 0.38 * v * heavy, r); else if (on === 'tampon') this.play('click', 0.3 * v * heavy, 0.86 * r, undefined, 0.004);
  }
  /** Well under the landing it belongs to. No streak is a nod: the first note, half as loud. A run never sounds lower than it did five ago. */
  clean(streak: number): void {
    if (!streak) { this.play('chime', 0.075, 1, 0); return; }
    const at = (streak - 1) % 5, five = Math.floor((streak - 1) / 5), note = Math.min(HIGHEST, five) + at, v = 0.15 * (1 - 0.035 * note);
    this.play('chime', v, 1, note);
    if (five > HIGHEST) this.play('chime', 0.6 * v, 1, note - UNDER[five % UNDER.length]!, 0.02);
  }
  five(): void { this.phrase(pick(FIVES), 0.15, 0.085); }
  hero(): void { this.phrase(pick(HEROES), 0.16, 0.075); }
  /** Each louder than the last, and the third is the loudest thing before the crash. The limiter leans on a long note, so the steps are bigger here than they come out. */
  strike(n: number): void { const last = n > 2; this.play('warn', last ? 1 : 0.72, 1, last ? 2 : n - 1); if (this.ctx) this.duck(this.spill, 0.35, this.ctx.currentTime, last ? 1 : 0.3); }
  /** Nothing cheers on the heels of this one. */
  alarm(): void { const now = this.ctx?.currentTime ?? 0; this.creaked = Math.max(this.creaked, now + 0.3); this.breath = 0; this.phraseAt = Math.max(this.phraseAt, now + 0.6); this.play('crack', 0.6, 0.96 + Math.random() * 0.08); }
  milestone(): void { this.play('sting', 0.7); }
  /** The tower goes. A crack, and a whistle that falls until something stops it. */
  fall(): void { this.roll(0); this.slide(0); if (this.ctx) this.duck(this.spill, 0, this.ctx.currentTime, 2); this.play('crack', 0.85, 0.8); this.slip = this.play('whistle', 0.36); }
  /** The first real weight to come down is the loudest thing in the game. If as much again comes after it, that is the heap: another sound, darker and longer. There is one of each in a fall, and whatever is heavy after that is a deep thump. */
  crash(first: boolean): void {
    if (!this.ctx) return;
    this.slip?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.008); this.slip = null;
    if (first) this.play('crash', 1.2); else if (!this.heaped) this.play('heap', 0.85); else this.play('thud', 0.9, 0.66);
    this.heaped = !first;
    this.knockAt = this.ctx.currentTime + 0.12;
  }
  /** A good part of the tower comes down and the run goes on. `much`, 0 to 1, is how much: about ten pieces spill, sixty slam, and it is never the crash that ends a run. */
  slam(much: number): void {
    if (!this.ctx) return;
    const r = (1.15 - 0.1 * much) * (0.96 + Math.random() * 0.08);
    this.play('heap', 0.3, r, undefined, 0, 0, this.spill); this.play('crash', 0.55 * much, r, undefined, 0, 0, this.spill);
    this.knockAt = this.ctx.currentTime + 0.12;
  }
  /** One piece hitting something, `force` 0 to 1, on the pile or, `far`, on the floor beside the machine. Twelve a second at most, unless one is plainly harder than the last. The `last` one down always gets a hearing. */
  knock(kind: Kind, force: number, last: boolean, far = false): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime, r = (far ? 0.8 : 1) * (0.92 + Math.random() * 0.16), to = far ? this.below : this.dry;
    if (now < this.knockAt && force < this.knockWas * 1.5 && !last) return;
    this.knockAt = now + 0.083; this.knockWas = force;
    if (kind === 'pad') this.play('thud', 0.12 + 0.6 * force, r, undefined, 0, 0, to); else if (kind === 'liner') this.play('slap', 0.2 + 0.5 * force, r, undefined, 0, 0, to);
    else this.play('click', last ? 0.4 + 0.6 * force : 0.18 + 0.6 * force, last ? 1.15 : r, undefined, 0, 0, to);
  }
  /** Air past a falling piece, `into` seconds after it was let go. Felt more than heard. */
  whoosh(kind: Kind, into: number): void { this.air = this.play('whoosh', kind === 'pad' ? 0.14 : 0.1, (kind === 'pad' ? 0.88 : kind === 'liner' ? 1.05 : 1.35) * (0.96 + Math.random() * 0.08), undefined, 0, into); }
  /** The fall was a turn after all. */
  caught(): void { if (this.ctx) this.air?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.012); this.air = null; }
  tap(): void { this.play('click', 0.28, 1.25); }
  /** The end of a run. The wall meets the floor. */
  wall(): void { this.play('cabinet', 0.8, 0.82); this.play('thud', 0.6, 0.72); }
  /** One figure of the score going by. */
  count(): void { this.play('click', 0.35, 1.5); }
  /** And the last of them: it stops on a note. */
  total(): void { this.play('slap', 0.3, 0.9); this.play('chime', 0.2, 0.75, 0); }
  /** Her best, beaten. A word of it as she passes it, and all of it at the end, when the stamp comes down. */
  record(whole: boolean): void { if (whole) { this.play('thud', 0.7, 0.9, 4); this.phrase(RECORD, 0.27, 0.095); } else this.phrase(BEATEN, 0.16, 0.11); }

  /** speed 0..1. The loop's rib ticks speed up with the tube, which is what makes it frightening. It comes up out of nothing, from half a centimetre a second to two and a half, so there is no edge for a slow one to flicker on. */
  roll(speed: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, s = Math.min(1, speed);
    this.rollGain.gain.setTargetAtTime(Math.min(1, Math.max(0, (s - 0.03) / 0.12)) * (0.18 + 0.62 * s), t, 0.04);
    this.rollSrc.playbackRate.setTargetAtTime(0.55 + 1.15 * s, t, 0.05);
  }

  /** How much of the pile is on its way down, 0 to 1: the rush of cotton under the knocks. Call it every frame. */
  slide(much: number): void { if (this.ctx) this.slideGain.gain.setTargetAtTime(0.6 * much, this.ctx.currentTime, much ? 0.05 : 0.12); }
  /**
   * Call every frame with the live lean, 0..1. Quiet until there is something to worry about. One creak at a time, then a breath, and no two breaths are as long.
   * How long one may be goes by the lean as it is now, not as it was at the last creak: two seconds when it only leans, next to nothing when it is going. And the moment a lean gets worse it says so.
   */
  creak(lean: number): void {
    if (lean > WORSE && this.worry <= WORSE) this.due = true; else if (lean < 0.42) this.due = false;
    this.worry = lean;
    if (!this.ctx || lean < 0.42) return;
    const k = Math.min(1, (lean - 0.42) / 0.58), now = this.ctx.currentTime;
    if (now < this.creaked + (this.due ? 0 : (0.12 + 2.9 * (1 - k) ** 2) * this.breath)) return;
    const tier = Math.min(2, Math.floor(k * 3)), was = this.last.get('creak') ?? 0, i = tier * STEP + ((was + 1 + Math.floor(Math.random() * (STEP - 1))) % STEP), r = 0.92 + 0.14 * k + Math.random() * 0.07;
    this.play('creak', 0.14 + 0.3 * k, r, i, 0, 0, this.strain);
    this.creaked = now + this.bank.get('creak')![i]!.duration / r; this.breath = 0.5 + Math.random(); this.due = false;
  }

  /** 0 inside the bathroom, 1 out in the open. */
  altitude(a: number): void { if (this.ctx) this.room.gain.setTargetAtTime(0.32 * (1 - a) + 0.05, this.ctx.currentTime, 0.6); }

  setMuted(m: boolean): void {
    this.muted = m;
    try { localStorage.setItem(KEY, m ? '1' : '0'); } catch { /* private mode: holds for this visit */ }
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.015);
    if (!m) { this.unlock(); void this.ctx?.resume().then(() => this.play('click', 0.5, 1, undefined, 0.06)); }      // so she knows it worked
  }
  suspend(): void { void this.ctx?.suspend(); }
  resume(): void { void this.ctx?.resume(); }
}
const pick = <T>(from: readonly T[]): T => from[Math.floor(Math.random() * from.length)]!;
