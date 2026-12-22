/**
 * One thumb. Drag anywhere to slide, let go to drop, double tap or a second finger to turn.
 * Every lift is reported the instant it happens. After a quick still tap there is a beat before it is final, because a
 * second tap turns the piece instead; the game starts the fall straight away and a second tap catches it.
 */
export interface Hands {
  grab(): void; slide(dxPixels: number): void; turn(): void;
  /** The finger has just left. `release` follows, at once or after the beat, unless `turn` gets there first. */
  lift(): void; release(): void;
  /** A tap that was taken for the tail of a double one, and does nothing. */
  miss(): void;
  /** The last piece is down and there is a new one to let go of. With `seen`, it is on screen too. */
  ready(seen: boolean): boolean;
}
const TAP_MS = 210, DOUBLE_MS = 220, SLOP = 9;
const LATE_MS = 300;                  // a still tap this soon after letting go may be a double tap that came late. If it began before that piece landed, or ended before the next one had been seen, it was: it never drops a piece unseen
const RUN_MS = 450;                   // presses that keep coming at least this quickly are a steady beat, wobble and all, and every tap of a beat after the second is meant

export class Input {
  enabled = false;
  private id: number | null = null;
  private x = 0; private x0 = 0; private y0 = 0; private t0 = 0; private left = -1e9;
  private moved = false; private turned = false;
  private run = false; private late = false; private blind = false;      // `run`: this press kept up with the one before
  private pending: ReturnType<typeof setTimeout> | null = null;

  constructor(el: HTMLElement, private hands: Hands) {
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    el.addEventListener('pointerup', (e) => this.up(e));
    el.addEventListener('pointercancel', (e) => { if (e.pointerId === this.id) this.id = null; });
  }
  cancel(): void { this.id = null; if (this.pending) { clearTimeout(this.pending); this.pending = null; } }
  private down(e: PointerEvent): void {
    if (!this.enabled || (e.target as Element).closest?.('button')) return;
    if (this.id !== null) { this.turned = true; this.hands.turn(); return; }
    this.id = e.pointerId; this.x = this.x0 = e.clientX; this.y0 = e.clientY; this.t0 = e.timeStamp; this.moved = false; this.turned = false;
    try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* the finger already left */ }
    const gap = e.timeStamp - this.left;
    this.late = gap < LATE_MS && !this.run; this.run = gap < RUN_MS; this.blind = !this.hands.ready(false);
    if (this.pending) { clearTimeout(this.pending); this.pending = null; this.turned = true; this.left = -1e9; this.run = false; this.hands.turn(); } else this.hands.grab();
  }
  private move(e: PointerEvent): void {
    if (e.pointerId !== this.id || !this.enabled) return;
    if (!this.moved && Math.hypot(e.clientX - this.x0, e.clientY - this.y0) < SLOP) return;
    if (!this.moved) { this.moved = true; this.x = e.clientX; return; }
    this.hands.slide(e.clientX - this.x); this.x = e.clientX;
  }
  private up(e: PointerEvent): void {
    if (e.pointerId !== this.id) return;
    this.id = null;
    if (!this.enabled) return;
    if (this.turned && !this.moved) return;                 // that press was a turn, not a drop
    const quick = e.timeStamp - this.t0 < TAP_MS && !this.moved, late = quick && this.late && (this.blind || !this.hands.ready(true));
    this.left = e.timeStamp;
    if (late) this.hands.miss(); else this.hands.lift();
    if (!quick) { this.hands.release(); return; }
    this.pending = setTimeout(() => { this.pending = null; if (this.enabled && !late) this.hands.release(); }, DOUBLE_MS);
  }
}
