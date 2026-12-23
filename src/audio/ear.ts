import type { Kind } from '../sim/pieces';
import type { Piece, StackSim } from '../sim/world';

const LEAST = 2.5;                    // units a second. Slower than this, a stop makes no sound
const FORGET = 9;                     // a second. A piece in the air slows gently and is forgotten faster than that, so only something in its way counts as a stop
const OWN = 0.06;                     // seconds after its landing in which a piece has already been heard
const FEW = 5, MOST = 60;             // this many on the move at once are still single pieces, and this many are as loud as a landslide gets
const LOT = 0.3;                      // less of a landslide than this, about ten pieces, comes down as knocks and never as a slam
const FADE = 14, OVER = 0.3;          // a hit counts towards a slam for about a tenth of a second, and one slam is over when no more than a pad at a time has come down for this many seconds

/**
 * Listens to the pile while a run is on. The simulation only reports knocks once it is over, but a slab that slides off in play hits things too. This looks at how far
 * each piece went in the last tick, and never touches one: whoever went fast and now does not has hit something.
 */
export class Ear {
  private speed = new Float32Array(256);
  private at = 0; private din = 0; private next = 0; private due = 0;
  /** How much of a landslide there is, 0 to 1. It grows as the noise of so many things does: four times as many are twice as loud. */
  rush = 0;
  /** Call once a tick. `hit` gets the piece, how hard, 0 to 1, and whether it was the floor. */
  listen(sim: StackSim, hit: (kind: Kind, force: number, floor: boolean) => void): void {
    const { pieces, tick, P: { hz } } = sim;
    if (tick < this.at) { this.speed.fill(0); this.rush = this.din = this.next = this.due = 0; }
    this.at = tick; this.din *= 1 - FADE / hz;
    if (pieces.length > this.speed.length) { const more = new Float32Array(this.speed.length * 2); more.set(this.speed); this.speed = more; }
    let going = 0;
    for (const p of pieces) {
      const { pos: a, prevPos: b, id } = p, v = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * hz, was = this.speed[id]!;
      if (!p.lost && (!p.landed || tick - p.landedAt < OWN * hz)) { this.speed[id] = v; continue; }
      if (v > LEAST) going++;
      if (was > LEAST && v < was * 0.6) { const force = Math.min(1, ((was - v) * p.spec.mass) / 12); this.din += force; hit(p.kind, force, a.y < -3.5); this.speed[id] = v; } else this.speed[id] = Math.max(v, was * (1 - FORGET / hz));
    }
    this.rush += (Math.sqrt(Math.max(0, Math.min(1, (going - FEW) / (MOST - FEW)))) - this.rush) * 0.08;
  }
  /**
   * Has a good part of a landslide just come down all at once? How much of one, once, or 0. The more there is of it, the more that takes, and whatever goes on coming down
   * after it belongs to the same slam. One that comes while the air has to be kept clear is `held`, and let go as soon as it is not. Call once a tick.
   */
  slam(hz: number, held: boolean): number {
    const during = this.at < this.next;
    if (during ? this.din >= 1 : this.rush >= LOT && this.din >= 1 + 2 * this.rush) { this.next = this.at + OVER * hz; if (!during) this.due = this.rush; }
    const much = held ? 0 : this.due; if (much) this.due = 0;
    return much;
  }
  /** Something had to be heard over the last slam. It is due again. */
  again(much: number): void { this.due = Math.max(this.due, much); }
}

/** What a piece came down on, going by the height at which they touched: null is the machine itself. */
export function met(pieces: readonly Piece[], p: Piece, x: number, y: number): Kind | null {
  if (y < 0.03) return null;
  let best = Infinity, on: Kind | null = null;
  for (const q of pieces) {
    if (q === p || !q.landed || q.lost) continue;
    const d = Math.abs(q.pos.y - y) + Math.max(0, Math.abs(q.pos.x - x) - q.spec.reach);
    if (d < best) { best = d; on = q.kind; }
  }
  return on;
}
