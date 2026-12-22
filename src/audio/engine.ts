import type { Kind } from '../sim/pieces';
import * as dsp from './dsp';

const KEY = 'stacked.mute';
// Major pentatonic from E5, so any run of clean placements is a tune. The top four are kept for every fifth.
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19], HIGH = 5;
/** What a long run hums between its fives. Middle notes only, and a different turn each time round. */
const VERSES = [[2, 4, 3, 1], [0, 3, 4, 2], [4, 2, 1, 3], [3, 1, 2, 0]];

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private dry!: GainNode;
  private room!: GainNode;
  private rollGain!: GainNode;
  private rollSrc!: AudioBufferSourceNode;
  private bank = new Map<string, AudioBuffer[]>();
  private raw = new Map<string, Float32Array[]>();
  private creakAt = 0;
  private turn = 0;
  private air: GainNode | null = null; private slide: GainNode | null = null;
  private knockAt = 0; private knockWas = 0;
  muted = false;

  constructor() { try { this.muted = localStorage.getItem(KEY) === '1'; } catch { /* private mode: starts with sound on */ } }

  /** Synthesis is split into small jobs so the loading screen never drops a frame. */
  jobs(): Array<() => void> {
    const add = (name: string, make: () => Float32Array) => () => {
      const list = this.raw.get(name) ?? [];
      list.push(make());
      this.raw.set(name, list);
    };
    const out: Array<() => void> = [];
    for (let i = 0; i < 5; i++) { out.push(add('thud', () => dsp.thud(11 + i * 7))); out.push(add('slap', () => dsp.slap(12 + i * 7))); out.push(add('click', () => dsp.click(23 + i * 5))); }
    for (let i = 0; i < 8; i++) out.push(add('creak', () => dsp.creak(41 + i * 3, i / 7)));
    SCALE.forEach((s, i) => out.push(add('chime', () => dsp.chime(659.25 * Math.pow(2, s / 12), i >= HIGH ? 1 : 0))));
    for (let i = 1; i <= 3; i++) out.push(add('warn', () => dsp.warn(i)));
    out.push(add('roll', dsp.rollLoop), add('whoosh', dsp.whoosh), add('sting', dsp.sting), add('whistle', dsp.whistle), add('crash', dsp.crash));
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
    for (const [name, list] of this.raw) {
      this.bank.set(name, list.map((x) => { const b = ctx.createBuffer(1, x.length, dsp.RATE); b.copyToChannel(x as Float32Array<ArrayBuffer>, 0); return b; }));
    }
    this.raw.clear();
    this.rollGain = new GainNode(ctx, { gain: 0 });
    this.rollSrc = new AudioBufferSourceNode(ctx, { buffer: this.bank.get('roll')![0]!, loop: true });
    this.rollSrc.connect(this.rollGain).connect(this.dry);
    this.rollSrc.start();
    this.ctx = ctx;
    void ctx.resume();
  }

  /** `into` starts that many seconds into the sound, without a click. Returns its own volume, for the few that may be cut short. */
  private play(name: string, gain: number, rate = 1, index?: number, delay = 0, into = 0): GainNode | null {
    const list = this.bank.get(name);
    if (!this.ctx || !list?.length || this.ctx.state !== 'running') return null;
    const src = new AudioBufferSourceNode(this.ctx, { buffer: list[index ?? this.turn++ % list.length]!, playbackRate: rate });
    const g = new GainNode(this.ctx, { gain });
    src.connect(g).connect(this.dry);
    if (into > 0.02) { g.gain.value = 0; g.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.012); }
    src.start(this.ctx.currentTime + delay, into * rate);
    return g;
  }

  /** The loudest thing in an ordinary drop, always. Each product has its own: a deep pad, a dry slap, a hard tick that comes back once, `hop` seconds later. */
  land(kind: Kind, impact: number, hop: number): void {
    const v = 0.3 + 0.7 * Math.min(1, impact), r = 0.95 + Math.random() * 0.1;
    if (kind === 'pad') this.play('thud', v, r);
    else if (kind === 'liner') this.play('slap', 0.5 * v, r);
    else { this.play('click', 0.85 * v, r); this.play('thud', 0.3 * v, 1.5 * r); this.play('click', 0.16 * v, 1.12 * r, undefined, hop); }
  }
  /** Well under the landing it belongs to. A nod is the first note, half as loud. The first five climb; after that a run hums in the middle and only every fifth goes up. */
  clean(streak: number): void {
    if (!streak) { this.play('chime', 0.075, 1, 0); return; }
    const at = (streak - 1) % 5, verse = Math.floor((streak - 1) / 5);
    const note = !verse ? at : at === 4 ? HIGH : VERSES[(verse - 1) % VERSES.length]![at]!;
    this.play('chime', verse && at < 4 ? 0.11 : 0.15, 1, note);
  }
  five(): void { [HIGH, HIGH + 2, HIGH + 3].forEach((n, i) => this.play('chime', 0.2, 1, n, i * 0.085)); }
  hero(): void { [3, 5, 7, 8].forEach((n, i) => this.play('chime', 0.24, 1, n, i * 0.075)); }
  /** Each louder than the last, and the third is the loudest thing before the crash. The limiter leans on a long note, so the steps are bigger here than they come out. */
  strike(n: number): void { const last = n > 2; this.play('warn', last ? 1 : 0.72, 1, last ? 2 : n - 1); }
  alarm(): void { this.play('creak', 0.7, 0.9, 7); }
  milestone(): void { this.play('sting', 0.7); }
  /** The tower goes. A creak, and a whistle that falls until something stops it. */
  fall(): void { this.roll(0); this.play('creak', 0.75, 0.95, 7); this.slide = this.play('whistle', 0.36); }
  /** The first real weight to come down. The loudest thing in the game. */
  crash(power: number): void { if (this.ctx) this.slide?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.008); this.slide = null; this.play('crash', power, 1.14 - 0.14 * power); this.knockAt = (this.ctx?.currentTime ?? 0) + 0.12; }
  /** One piece of the pile hitting something, `force` 0 to 1. Twelve a second at most, unless one is plainly harder than the last. The `last` one down always gets a hearing. */
  knock(kind: Kind, force: number, last: boolean): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime, r = 0.92 + Math.random() * 0.16;
    if (now < this.knockAt && force < this.knockWas * 1.5 && !last) return;
    this.knockAt = now + 0.083; this.knockWas = force;
    if (kind === 'pad') this.play('thud', 0.12 + 0.6 * force, r); else if (kind === 'liner') this.play('slap', 0.2 + 0.5 * force, r);
    else this.play('click', last ? 0.4 + 0.6 * force : 0.18 + 0.6 * force, last ? 1.15 : r);
  }
  /** Air past a falling piece, `into` seconds after it was let go. Felt more than heard. */
  whoosh(kind: Kind, into: number): void { this.air = this.play('whoosh', kind === 'pad' ? 0.14 : 0.1, (kind === 'pad' ? 0.88 : kind === 'liner' ? 1.05 : 1.35) * (0.96 + Math.random() * 0.08), undefined, 0, into); }
  /** The fall was a turn after all. */
  caught(): void { if (this.ctx) this.air?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.012); this.air = null; }
  tap(): void { this.play('click', 0.28, 1.25); }

  /** speed 0..1. The loop's rib ticks speed up with the tube, which is what makes it frightening. */
  roll(speed: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, s = Math.min(1, speed);
    this.rollGain.gain.setTargetAtTime(s < 0.02 ? 0 : 0.18 + 0.62 * s, t, 0.04);
    this.rollSrc.playbackRate.setTargetAtTime(0.55 + 1.15 * s, t, 0.05);
  }

  /** Call every frame with the live lean, 0..1. Quiet until there is something to worry about. */
  creak(lean: number): void {
    if (!this.ctx || lean < 0.42) return;
    const now = this.ctx.currentTime;
    if (now < this.creakAt) return;
    const k = Math.min(1, (lean - 0.42) / 0.58);
    this.play('creak', 0.12 + 0.62 * k * k, 0.86 + 0.3 * k + Math.random() * 0.08, Math.min(7, Math.floor(k * 7 + Math.random() * 1.5)));
    this.creakAt = now + (1.7 - 1.42 * k) * (0.75 + Math.random() * 0.5);
  }

  /** 0 inside the bathroom, 1 out in the open. */
  altitude(a: number): void { if (this.ctx) this.room.gain.setTargetAtTime(0.32 * (1 - a) + 0.05, this.ctx.currentTime, 0.6); }

  setMuted(m: boolean): void {
    this.muted = m;
    try { localStorage.setItem(KEY, m ? '1' : '0'); } catch { /* private mode: holds for this visit */ }
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.015);
  }
  suspend(): void { void this.ctx?.suspend(); }
  resume(): void { void this.ctx?.resume(); }
}
