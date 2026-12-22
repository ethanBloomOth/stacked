// The numerals. Helvetica's figures all share one width, so a count never shifts sideways. Each column is a window
// holding two figures and rolls by transform, so the number passes through everything on the way and lands with weight.
const COLUMNS = 5, PITCH = 0.92, STEP = 0.518;                               // em. STEP is the 0.556 advance, tracked in
const LEFT = [0.037, 0.101, 0.026, 0.034, 0.025, 0.032, 0.038, 0.037, 0.038, 0.042];
const RIGHT = [0.519, 0.359, 0.507, 0.522, 0.523, 0.514, 0.518, 0.523, 0.517, 0.514];
const PLACE = [1, 10, 100, 1000, 10000];
/** Height of a figure, top of ink to baseline, and where that baseline sits in the box. In em. */
export const CAP = 0.703, BASELINE = 0.721;

const count = (n: number): number => (n >= 10000 ? 5 : n >= 1000 ? 4 : n >= 100 ? 3 : n >= 10 ? 2 : 1);
/** A 1 is a thin stroke in a wide cell. Without this it drifts away from its neighbours at display size. */
const kern = (before: number, d: number): number => (before === 1 ? -0.118 : 0) + (d === 1 ? -0.056 : 0);
/** The widest any number as long as `n` gets, still or turning, em. One that opens with a 1 is a good deal narrower. */
export const widest = (n: number): number => (count(n) - 1) * STEP + 0.486 - (String(n)[0] === '1' && n > 9 ? 0.184 : 0);

/** Where each figure of `n` sits at rest, in em from the optical left edge. Shared with the share card. */
export function lay(n: number): { x: number[]; width: number } {
  const x: number[] = [], figures = [...String(n)].map(Number);
  figures.forEach((d, i) => x.push(i ? x[i - 1]! + STEP + kern(figures[i - 1]!, d) : -LEFT[d]!));
  return { x, width: x.at(-1)! + RIGHT[figures.at(-1)!]! };
}

interface Column { el: HTMLElement; roll: HTMLElement; now: Text; next: Text; a: number; b: number; x: number; home: boolean }

export class Digits {
  readonly el = document.createElement('span');
  /** Right edge of the ink as it is this frame, em. */
  right = 0.486;
  value = 0;
  /** It has got there. */
  landed = true;
  private v = 0; private speed = 0;
  private cols: Column[] = [];

  /** `dead`: it stops dead on the number, and never shows one that is past it. Otherwise it goes over by a fraction and comes back. */
  constructor(private dead = false) {
    this.el.className = 'digits';
    for (let i = 0; i < COLUMNS; i++) {
      const el = document.createElement('span'), roll = document.createElement('span'), a = document.createElement('i'), b = document.createElement('i');
      const now = document.createTextNode(''), next = document.createTextNode('');
      a.append(now); b.append(next); roll.append(b, a); el.append(roll); this.el.append(el);
      this.cols.push({ el, roll, now, next, a: -1, b: -1, x: -LEFT[1]!, home: true });
    }
    this.jump(0);
  }
  /** The whole number it is showing. */
  get now(): number { return Math.floor(this.v + 1e-6); }
  /** Count up to `n`. */
  set(n: number): void {
    if (n !== this.value) { this.landed = false; for (const col of this.cols) col.home = false; }
    this.value = n; this.el.setAttribute('aria-label', String(n));
  }
  /** Be `n`, now. */
  jump(n: number): void { this.set(n); this.landed = true; this.v = n; this.speed = 0; this.draw(1e3); this.draw(1e3); }

  /** Returns false once everything has come to rest. */
  step(dt: number): boolean {
    let d = this.value - this.v;
    if (Math.abs(d) < 0.004 && Math.abs(this.speed) < 0.05) { this.v = this.value; this.speed = 0; } else {
      const n = Math.ceil(dt / 0.009), h = dt / n;
      for (let i = 0; i < n; i++) {
        d = this.value - this.v;
        // A soft pull on the way up. Once it arrives the stop is hard from both sides: a fraction past, back, and still on the baseline.
        this.landed ||= d <= 0;
        if (this.landed && this.dead) { this.v = this.value; this.speed = 0; break; }
        this.speed += (this.landed ? d * 820 - this.speed * 34 : d * 62 - this.speed * 12.5) * h;
        this.v += this.speed * h;
      }
    }
    return this.draw(dt) || this.v !== this.value;
  }

  private draw(dt: number): boolean {
    const v = this.v, to = this.value, n = Math.min(count(to), count(Math.ceil(v - 1e-6))), ease = this.dead && this.landed ? 1 : 1 - Math.exp(-dt * (this.dead ? 40 + Math.abs(this.speed) * 2 : 40));      // in a fast count a figure is gone before a slow one could get into place
    let x = 0, before = -1, moving = false;
    for (let c = COLUMNS - 1; c >= 0; c--) {
      const col = this.cols[c]!, p = PLACE[c]!, base = Math.floor(v / p + 1e-6), open = c < n;
      const turn = Math.max(0, Math.min(1, c ? v - (base + 1) * p + 1 : v - base));   // a column only turns while the one beside it goes 9 to 0
      const a = open && (base || !c) ? base % 10 : -1, b = open ? (base + 1) % 10 : -1;
      if (a !== col.a) { col.a = a; col.now.data = a < 0 ? '' : String(a); }
      if (b !== col.b) { col.b = b; col.next.data = b < 0 ? '' : String(b); }
      if (!open) { col.x = -LEFT[1]!; continue; }
      // Kerning belongs to a figure that has arrived, and once it has it stays: the bounce at the end must not undo it.
      // Until then a slow column is set as the figure it shows, and the units, all blur, keep a plain tabular cell.
      const goal = Math.floor(to / p);
      col.home ||= v > goal * p - 0.3;
      const d = col.home ? goal % 10 : !c ? -1 : a < 0 || (a === 1 && turn > 0) ? b : a, first = c === n - 1;
      x = first ? -(d < 0 ? 0.035 : LEFT[d]!) : x + STEP + kern(before, d);
      before = d;
      if (Math.abs(x - col.x) > 0.0005) { col.x += (x - col.x) * ease; moving = true; } else col.x = x;
      // A new leading 1 comes down only as fast as the others make room for it.
      const room = first && c ? Math.max(0, Math.min(1, (this.cols[c - 1]!.x - col.x - 0.26) / 0.08)) : 1;
      col.roll.style.transform = `translateY(${((a < 0 ? Math.min(turn, room) : turn + room - 1) * PITCH).toFixed(4)}em)`;
      col.el.style.transform = `translateX(${col.x.toFixed(4)}em)`;
      if (!c) this.right = col.x + (d < 0 ? 0.523 : RIGHT[d]!);
    }
    return moving;
  }
}
