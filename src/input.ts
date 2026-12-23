/**
 * One thumb. Drag anywhere to slide, let go to drop, double tap or a second finger to turn.
 * Every lift is reported the instant it happens. After a quick tap there is a beat before it is final, because a second
 * tap turns the piece instead; the game starts to let go straight away and a second tap catches it.
 */
export interface Hands {
  grab(): void;
  /** If this is the second tap of a double one, `back` is where the piece was aimed before the first. */
  turn(back?: number): void;
  /** Takes the last turn back. Nobody asked for it. */
  unturn(): void;
  /** Where the piece is aimed. `slide` moves that by so many pixels of thumb and `aim` puts it somewhere exactly. */
  at(): number; slide(dxPixels: number): number; aim(x: number): void;
  /** The finger has just left. `release` follows, at once or after the beat, unless `turn` gets there first. */
  lift(): void; release(): void;
  /** A tap that was taken for the tail of a double one, and does nothing. */
  miss(): void;
  /** The last piece is down and there is a new one to let go of. With `seen`, it is on screen too. */
  ready(seen: boolean): boolean;
}
const TAP_MS = 200, SMUDGE = 20;      // a press shorter than this that strays less than this many px is a tap, however smudged. It lands where its outline was left, and if it turns out to be half of a double tap it never moved anything
const DOUBLE_MS = 300;                // from the end of one tap to the start of the next. The piece is still in the air for all of it
const LATE_MS = 400;                  // a tap this soon after letting go may be a double tap that came late. If it began before that piece landed, or ended before the next one had been seen, it was: it never drops a piece unseen
const START_MS = 450;                 // a tap this soon after a run began is the other half of a double tap on the button that began it
const RUN_MS = 450;                   // presses that keep coming at least this quickly are a steady beat, wobble and all, and every tap of a beat after the second is meant
const SLOP = 6, PAYBACK = 0.2;        // px before a press becomes a drag. They are not lost: the piece makes them up at this rate, so where it ends up never depends on how fast the thumb went
const STILL_MS = 50, STILL = 1.5;     // a thumb that moves less than this many px in this long is resting
const ROLL_MS = 60, ROLL = 14;        // and what it does between its last rest and leaving the glass, if it is this brief and this small, may only be the thumb rolling off
const GONE_MS = 25, SLOWING = 0.75;   // if it is, it goes at its fastest. A thumb that has stopped for this long, or slowed to this share of its best, was putting the aim right, and that stands
const GRIP_MS = 250;                  // a finger still down this long after a second one turned the piece is holding it again, so its lift lets go
const HOLD_MS = 450;                  // and so is the second tap of a double one if it stays this long. Any shorter is only a lazy tap
const STAY_MS = 120;                  // a second finger that has not stirred for this long is not about to drag, so it turns the piece without waiting to be lifted
const RIM = 14;                       // px. What touches the very edge of the glass and stays there is the hand round the phone
const KEEP = 24;
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** One finger on the glass. `spent`: it is not a tap that could still turn the piece. `turned`: when it last turned the piece, or had it turned under it. `guess`: it did that by keeping still, over a finger that has never moved, and may yet turn out to be the thumb. */
interface Touch { id: number; x: number; y: number; x0: number; y0: number; t0: number; far: number; owed: number; from: number; moved: boolean; spent: boolean; turned: number; guess: boolean }

export class Input {
  enabled = false;
  private touches: Touch[] = []; private lead: Touch | null = null;      // the one that holds the piece: the first down, until another one drags
  private left = -1e9; private last = -1e9; private begun = -1e9;        // when the piece was last let go of, when the lead last moved, and when the run began
  private run = false; private late = false; private blind = false;      // `run`: this press kept up with the one before
  private pending: ReturnType<typeof setTimeout> | null = null; private real = false; private back = 0;      // a tap that is not final yet, whether it will let go of anything, and where the piece was aimed before it
  private t = new Float64Array(KEEP); private px = new Float64Array(KEEP); private aims = new Float64Array(KEEP); private n = 0;      // where the lead has just been

  constructor(el: HTMLElement, private hands: Hands) {
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    el.addEventListener('pointerup', (e) => this.up(e));
    el.addEventListener('pointercancel', (e) => this.lose(e.pointerId));
  }
  /** A run begins, now, on the tap of a button. */
  start(): void { this.enabled = true; this.begun = performance.now(); }
  cancel(): void { this.touches.length = 0; this.lead = null; this.settle(); }

  private down(e: PointerEvent): void {
    if (!this.enabled || (e.target as Element).closest?.('button')) return;
    if (e.isPrimary) { this.touches.length = 0; this.lead = null; }      // the only finger there is, so any other has left without saying so
    this.lose(e.pointerId);
    const now = e.timeStamp, first = this.lead;
    const f: Touch = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: now, far: 0, owed: 0, from: 0, moved: false, spent: e.clientX < RIM || e.clientX > innerWidth - RIM, turned: -1e9, guess: false };
    this.touches.push(f);
    try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* the finger already left */ }
    if (f.spent) return;
    if (first) {
      // While the first is on the move a second can only mean a turn. Otherwise it may be the thumb that is about to drag, so it has to lift or keep still for a moment first.
      if (first.moved && now - this.last < GRIP_MS) this.turn(f, first, now);
      else setTimeout(() => { if (this.enabled && this.lead === first && this.touches.includes(f) && !f.spent && f.far < SLOP) { this.turn(f, first, now + STAY_MS); f.guess = first.far < SLOP; } }, STAY_MS);
      return;
    }
    const gap = now - this.left, waiting = this.pending !== null, real = this.settle();
    this.lead = f;
    if (waiting && gap <= DOUBLE_MS) { f.turned = now; this.left = -1e9; this.run = false; this.hands.turn(this.back); }
    else {
      if (real) this.hands.release();
      this.late = gap < LATE_MS && !this.run; this.run = gap < RUN_MS; this.blind = !this.hands.ready(false);
      this.hands.grab();
    }
    this.hold(f, now);
  }
  private move(e: PointerEvent): void {
    let f: Touch | null = null;
    for (const q of this.touches) if (q.id === e.pointerId) f = q;
    if (!f || !this.enabled) return;
    const now = e.timeStamp, dx = e.clientX - f.x0, far = Math.hypot(dx, e.clientY - f.y0);
    f.far = Math.max(f.far, far); f.y = e.clientY;
    if (!f.moved) {
      if (far < SLOP || (f !== this.lead && far < SMUDGE && (f.turned > 0 || now - f.t0 < TAP_MS))) return;
      if (f !== this.lead) {
        // Whichever finger drags has the piece. The one that had it is resting, and has to drag again to get it back.
        const was = this.lead;
        if (was) { was.spent = true; was.moved = false; was.far = 0; was.x0 = was.x; was.y0 = was.y; }
        if (this.settle()) this.hands.release();
        if (f.guess) { this.hands.unturn(); f.guess = false; f.turned = -1e9; }
        this.lead = f; f.spent = true; this.hold(f, now);
      }
      f.moved = true; f.owed = (dx * SLOP) / far; f.x = f.x0 + f.owed;
    }
    if (f !== this.lead) return;
    const d = e.clientX - f.x, back = d * f.owed > 0 ? Math.sign(d) * Math.min(Math.abs(f.owed), Math.abs(d) * PAYBACK) : 0;
    f.x = e.clientX; f.owed -= back; this.last = now;
    this.note(now, f.x, this.hands.slide(d + back));
  }
  private up(e: PointerEvent): void {
    const first = this.lead, f = this.lose(e.pointerId), now = e.timeStamp;
    if (!f || !this.enabled) return;
    if (f !== first) { if (this.taps(f) && first) this.turn(f, first, now); return; }
    for (const o of this.touches) { if (this.taps(o)) this.turn(o, f, now); o.spent = true; }      // both together, and this one happened to leave first
    const age = now - f.t0, tap = age < TAP_MS && f.far < SMUDGE;
    const idle = f.turned === f.t0 ? age < (f.far < SMUDGE ? HOLD_MS : TAP_MS)      // the second tap of a double one, unless it went on to hold the piece or drag it
      : now - f.turned < GRIP_MS ? tap || !f.moved : tap && f.t0 - this.begun < START_MS;
    const late = tap && this.late && (this.blind || !this.hands.ready(true));
    if (f.moved) { if (idle || late) this.hands.aim(f.from); else this.unroll(now); }
    if (idle) return;
    this.left = now; this.back = f.from;
    if (late) this.hands.miss(); else this.hands.lift();
    if (!tap) { this.hands.release(); return; }
    this.real = !late; this.pending = setTimeout(() => { if (this.settle() && this.enabled) this.hands.release(); }, DOUBLE_MS + 16);      // the touch that beats it by a hair may be heard a frame later
  }

  /** Off the glass, or gone for good. */
  private lose(id: number): Touch | undefined {
    const i = this.touches.findIndex((q) => q.id === id), f = this.touches[i];
    if (f) { this.touches.splice(i, 1); if (f === this.lead) this.lead = null; }
    return f;
  }
  /** Would this second finger turn the piece if it left now? */
  private taps(f: Touch): boolean { return !f.spent && f.far < SMUDGE; }
  /** The second finger, `f`, turns the piece under the first. */
  private turn(f: Touch, first: Touch, now: number): void { f.spent = true; f.turned = first.turned = now; this.hands.turn(); }
  /** The wait after a tap is over. Was there anything to let go of? */
  private settle(): boolean { if (this.pending === null) return false; clearTimeout(this.pending); this.pending = null; return this.real; }
  private hold(f: Touch, now: number): void { this.n = 0; f.from = this.hands.at(); this.note(now, f.x, f.from); }
  private note(t: number, x: number, aim: number): void { const i = this.n++ % KEEP; this.t[i] = t; this.px[i] = x; this.aims[i] = aim; }
  /** How fast the lead was going as it got to this note. It may have rested before it set off. */
  private pace(i: number): number { const a = i % KEEP, b = (i - 1) % KEEP; return Math.abs(this.px[a]! - this.px[b]!) / clamp(this.t[a]! - this.t[b]!, 6, 17); }
  /** The thumb rolls as it leaves. If it was resting until just before, and has not slowed down since, that is where it was aiming. */
  private unroll(now: number): void {
    const { t, px, aims, n } = this, end = n - 1, old = Math.max(0, n - KEEP);
    if (now - t[end % KEEP]! > GONE_MS) return;
    let best = 0;
    for (let i = end, until = now; i >= old && now - until < ROLL_MS; until = t[i-- % KEEP]!) {
      let j = i;
      while (j > old && t[j % KEEP]! > until - STILL_MS) j--;
      const x = px[i % KEEP]!;
      if (Math.abs(x - px[j % KEEP]!) >= STILL) { best = Math.max(best, this.pace(i)); continue; }
      if (i < end && Math.abs(px[end % KEEP]! - x) < ROLL && this.pace(end) >= best * SLOWING) this.hands.aim(aims[i % KEEP]!);
      return;
    }
  }
}
