// The numerals. Helvetica's figures all share one width, so a count never shifts sideways. Each column is a window
// holding two figures and rolls by transform, so the number passes through everything on the way and lands with weight.
const COLUMNS = 5, PITCH = 0.92, STEP = 0.518;                               // em. STEP is the 0.556 advance, tracked in
const LEFT = [0.037, 0.101, 0.026, 0.034, 0.025, 0.032, 0.038, 0.037, 0.038, 0.042];
const RIGHT = [0.519, 0.359, 0.507, 0.522, 0.523, 0.514, 0.518, 0.523, 0.517, 0.514];
const PLACE = [1, 10, 100, 1000, 10000];
/** Height of a figure, top of ink to baseline, and where that baseline sits in the box. In em. */
export const CAP = 0.703, BASELINE = 0.721;

export const count = (n: number): number => (n >= 10000 ? 5 : n >= 1000 ? 4 : n >= 100 ? 3 : n >= 10 ? 2 : 1);
export const widest = (figures: number): number => (figures - 1) * STEP + 0.486;
/** A 1 is a thin stroke in a wide cell. Without this it drifts away from its neighbours at display size. */
const kern = (before: number, d: number): number => (before === 1 ? -0.118 : 0) + (d === 1 ? -0.056 : 0);

/** Where each figure of `n` sits at rest, in em from the optical left edge. Shared with the share card. */
export function lay(n: number): { x: number[]; width: number } {
  const x: number[] = [], figures = [...String(n)].map(Number);
  figures.forEach((d, i) => x.push(i ? x[i - 1]! + STEP + kern(figures[i - 1]!, d) : -LEFT[d]!));
  return { x, width: x.at(-1)! + RIGHT[figures.at(-1)!]! };
}

/**
 * Chrome on a Mac pads the ascent of anything called Helvetica, phones do not. Ask the browser what it really uses and
 * publish the surplus, so numerals and pills sit in the same place everywhere.
 */
let checked = false;
function level(): void {
  if (checked) return;
  checked = true;
  const g = document.createElement('canvas').getContext('2d')!;
  g.font = "400 1000px 'Helvetica Roman'";
  document.documentElement.style.setProperty('--over', `${(g.measureText('0').fontBoundingBoxAscent / 1000 - 0.718).toFixed(4)}em`);
}

interface Column { el: HTMLElement; roll: HTMLElement; now: Text; next: Text; a: number; b: number; x: number }

export class Digits {
  readonly el = document.createElement('span');
  /** Right edge of the ink, em. Eased, so whatever sits beside the number travels with it. */
  width = 0.486;
  value = 0;
  private v = 0; private speed = 0;
  private cols: Column[] = [];

  constructor() {
    level();
    this.el.className = 'digits';
    for (let i = 0; i < COLUMNS; i++) {
      const el = document.createElement('span'), roll = document.createElement('span'), a = document.createElement('i'), b = document.createElement('i');
      const now = document.createTextNode(''), next = document.createTextNode('');
      a.append(now); b.append(next); roll.append(b, a); el.append(roll); this.el.append(el);
      this.cols.push({ el, roll, now, next, a: -2, b: -2, x: 0 });
    }
    this.jump(0);
  }
  /** Count up to `n`. */
  set(n: number): void { this.value = n; this.el.setAttribute('aria-label', String(n)); }
  /** Be `n`, now. */
  jump(n: number): void { this.set(n); this.v = n; this.speed = 0; this.draw(1e3); }

  /** Returns false once everything has come to rest. */
  step(dt: number): boolean {
    let d = this.value - this.v;
    if (Math.abs(d) < 0.004 && Math.abs(this.speed) < 0.05) { this.v = this.value; this.speed = 0; } else {
      const n = Math.ceil(dt / 0.009), h = dt / n;
      for (let i = 0; i < n; i++) {
        d = this.value - this.v;
        // A soft pull on the way up, a hard stop once it arrives: the reels carry a fraction past the number and drop back.
        this.speed += (d * (d > 0 ? 62 : 820) - this.speed * (d > 0 ? 12.5 : 24)) * h;
        this.v += this.speed * h;
      }
    }
    return this.draw(dt) || this.v !== this.value;
  }

  private draw(dt: number): boolean {
    const v = this.v, to = this.value, n = Math.max(count(to), count(Math.floor(v))), ease = 1 - Math.exp(-dt * 17);
    let x = 0, before = -1, home = true, moving = false;
    for (let c = COLUMNS - 1; c >= 0; c--) {
      const col = this.cols[c]!, p = PLACE[c]!, base = Math.floor(v / p + 1e-6);
      const turn = Math.max(0, Math.min(1, c ? v - (base + 1) * p + 1 : v - base));   // a column only turns while the one beside it goes 9 to 0
      const a = base || !c ? base % 10 : -1, b = (base + 1) % 10;
      if (a !== col.a) { col.a = a; col.now.data = a < 0 ? '' : String(a); }
      if (b !== col.b) { col.b = b; col.next.data = String(b); }
      col.roll.style.transform = `translateY(${(turn * PITCH).toFixed(4)}em)`;
      if (c >= n) continue;
      // Kerning belongs to a number that has arrived. While a figure is still turning it keeps its plain tabular cell.
      const goal = Math.floor(to / p) % 10;
      home &&= a === goal && turn < 0.3;
      const d = home ? goal : -1;
      x = c === n - 1 ? -(d < 0 ? 0.035 : LEFT[d]!) : x + STEP + kern(before, d);
      before = d;
      if (Math.abs(x - col.x) > 0.0005) { col.x += (x - col.x) * ease; moving = true; } else col.x = x;
      col.el.style.transform = `translateX(${col.x.toFixed(4)}em)`;
      if (!c) this.width += (x + (d < 0 ? 0.52 : RIGHT[d]!) - this.width) * ease;
    }
    return moving;
  }
}
