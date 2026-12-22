/**
 * One thumb. Drag anywhere to slide, let go to drop, double tap or a second finger to turn.
 * Every lift is reported the instant it happens. After a quick tap there is a beat before it is final, because a second
 * tap turns the piece instead; the game starts to let go straight away and a second tap catches it.
 */
export interface Hands {
  grab(): void; turn(): void;
  /** Where the piece is aimed. `slide` moves that by so many pixels of thumb and `aim` puts it somewhere exactly. */
  at(): number; slide(dxPixels: number): number; aim(x: number): void;
  /** The finger has just left. `release` follows, at once or after the beat, unless `turn` gets there first. */
  lift(): void; release(): void;
  /** A tap that was taken for the tail of a double one, and does nothing. */
  miss(): void;
  /** The last piece is down and there is a new one to let go of. With `seen`, it is on screen too. */
  ready(seen: boolean): boolean;
}
const TAP_MS = 200, SMUDGE = 20;      // a press shorter than this that strays less than this many px is a tap, however smudged, and a tap never aims
const DOUBLE_MS = 300;                // from the end of one tap to the start of the next. The piece is still in the air for all of it
const LATE_MS = 400;                  // a tap this soon after letting go may be a double tap that came late. If it began before that piece landed, or ended before the next one had been seen, it was: it never drops a piece unseen
const RUN_MS = 450;                   // presses that keep coming at least this quickly are a steady beat, wobble and all, and every tap of a beat after the second is meant
const SLOP = 6, PAYBACK = 0.2;        // px before a press becomes a drag. They are not lost: the piece makes them up at this rate, so where it ends up never depends on how fast the thumb went
const STILL_MS = 50, STILL = 1.5;     // a thumb that moves less than this many px in this long is resting
const ROLL_MS = 100, ROLL = 14;       // and what it does between its last rest and leaving the glass, if it is this brief and this small, is only the thumb rolling off
const GRIP_MS = 250;                  // a finger still down this long after a second one turned the piece is holding it again, so its lift lets go
const RIM = 14;                       // px. What touches the very edge of the glass and stays there is the hand round the phone
const KEEP = 24;

/** One finger on the glass. `spent`: it is not a tap that could still turn the piece. `turned`: when the piece was turned under it. */
interface Touch { id: number; x: number; y: number; x0: number; y0: number; t0: number; far: number; owed: number; from: number; moved: boolean; spent: boolean; turned: number }

export class Input {
  enabled = false;
  private touches: Touch[] = []; private lead: Touch | null = null;      // the one that holds the piece: the first down, until another one drags
  private left = -1e9; private last = -1e9;                              // when the piece was last let go of, and when the lead last moved
  private run = false; private late = false; private blind = false;      // `run`: this press kept up with the one before
  private pending: ReturnType<typeof setTimeout> | null = null; private real = false;      // a tap that is not final yet, and whether it will let go of anything
  private t = new Float64Array(KEEP); private px = new Float64Array(KEEP); private aims = new Float64Array(KEEP); private n = 0;      // where the lead has just been

  constructor(el: HTMLElement, private hands: Hands) {
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    el.addEventListener('pointerup', (e) => this.up(e));
    el.addEventListener('pointercancel', (e) => this.lose(e.pointerId));
  }
  cancel(): void { this.touches.length = 0; this.lead = null; this.settle(); }

  private down(e: PointerEvent): void {
    if (!this.enabled || (e.target as Element).closest?.('button')) return;
    if (e.isPrimary) { this.touches.length = 0; this.lead = null; }      // the only finger there is, so any other has left without saying so
    this.lose(e.pointerId);
    const now = e.timeStamp, first = this.lead;
    const f: Touch = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: now, far: 0, owed: 0, from: 0, moved: false, spent: e.clientX < RIM || e.clientX > innerWidth - RIM, turned: -1 };
    this.touches.push(f);
    try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* the finger already left */ }
    if (f.spent) return;
    if (first) {
      // While the first is on the move a second can only mean a turn. Otherwise it may be the thumb that is about to drag, so it has to prove itself a tap.
      if (first.moved && now - this.last < GRIP_MS) { f.spent = true; first.turned = now; this.hands.turn(); }
      return;
    }
    const gap = now - this.left, waiting = this.pending !== null, real = this.settle();
    this.lead = f;
    if (waiting && gap <= DOUBLE_MS) { f.turned = Infinity; this.left = -1e9; this.run = false; this.hands.turn(); }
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
      if (far < SLOP || (f !== this.lead && far < SMUDGE && now - f.t0 < TAP_MS)) return;
      if (f !== this.lead) {
        // Whichever finger drags has the piece. The one that had it is resting, and has to drag again to get it back.
        const was = this.lead;
        if (was) { was.spent = true; was.moved = false; was.far = 0; was.x0 = was.x; was.y0 = was.y; }
        if (this.settle()) this.hands.release();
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
    if (f !== first) { if (this.taps(f, now) && first) { first.turned = now; this.hands.turn(); } return; }
    for (const o of this.touches) { if (this.taps(o, now)) { f.turned = now; this.hands.turn(); } o.spent = true; }      // both together, and this one happened to leave first
    const age = now - f.t0, tap = age < TAP_MS && f.far < SMUDGE;
    // A press that turned the piece lets go of it only if it went on to drag it, and clearly so.
    const dragged = f.moved && (f.turned === Infinity ? age >= (f.far < SMUDGE ? 2 * TAP_MS : TAP_MS) : !tap);
    if (f.moved && !dragged) this.hands.aim(f.from);
    if (!dragged && now - f.turned < GRIP_MS && f.turned >= 0) return;
    if (dragged) this.unroll(now);
    const late = tap && this.late && (this.blind || !this.hands.ready(true));
    this.left = now;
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
  /** Is this second finger tapping? */
  private taps(f: Touch, now: number): boolean { return !f.spent && f.far < SMUDGE && now - f.t0 < 2 * TAP_MS; }
  /** The wait after a tap is over. Was there anything to let go of? */
  private settle(): boolean { if (this.pending === null) return false; clearTimeout(this.pending); this.pending = null; return this.real; }
  private hold(f: Touch, now: number): void { this.n = 0; f.from = this.hands.at(); this.note(now, f.x, f.from); }
  private note(t: number, x: number, aim: number): void { const i = this.n++ % KEEP; this.t[i] = t; this.px[i] = x; this.aims[i] = aim; }
  /** The thumb rolls as it leaves. If it was resting until just before, that is where it was aiming. */
  private unroll(now: number): void {
    const { t, px, aims, n } = this, end = (n - 1) % KEEP, old = Math.max(0, n - KEEP);
    for (let i = n - 1, until = now; i >= old && now - until < ROLL_MS; until = t[i-- % KEEP]!) {
      let j = i;
      while (j > old && t[j % KEEP]! > until - STILL_MS) j--;
      const x = px[i % KEEP]!;
      if (Math.abs(x - px[j % KEEP]!) >= STILL) continue;
      if (i < n - 1 && Math.abs(px[end]! - x) < ROLL) this.hands.aim(aims[i % KEEP]!);
      return;
    }
  }
}
