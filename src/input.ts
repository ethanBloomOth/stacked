/**
 * One thumb. Drag anywhere to slide, let go to drop, double tap or a second finger to turn.
 * A quick tap waits a beat before it counts as "let go", so a double tap can never drop by accident.
 */
export interface Hands { slide(dxPixels: number): void; turn(): void; release(): void; grab(): void }
const TAP_MS = 210, DOUBLE_MS = 270, SLOP = 9;

export class Input {
  enabled = false;
  private id: number | null = null;
  private x = 0; private x0 = 0; private y0 = 0; private t0 = 0;
  private moved = false; private turned = false;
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
    if (this.pending) { clearTimeout(this.pending); this.pending = null; this.turned = true; this.hands.turn(); } else this.hands.grab();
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
    const quick = e.timeStamp - this.t0 < TAP_MS && !this.moved;
    if (this.turned && !this.moved) return;                 // that press was a turn, not a drop
    if (!quick) { this.hands.release(); return; }
    this.pending = setTimeout(() => { this.pending = null; if (this.enabled) this.hands.release(); }, DOUBLE_MS);
  }
}
