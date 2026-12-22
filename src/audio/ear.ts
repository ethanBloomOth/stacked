import type { Kind } from '../sim/pieces';
import type { Piece, StackSim } from '../sim/world';

const LEAST = 2.5;                    // units a second. Slower than this, a stop makes no sound
const FORGET = 9;                     // a second. A piece in the air slows gently and is forgotten faster than that, so only something in its way counts as a stop
const OWN = 0.06;                     // seconds after its landing in which a piece has already been heard
const FEW = 5, MANY = 16;             // this many on the move at once are still single pieces, and this many are a landslide

/**
 * Listens to the pile while a run is on. The simulation only reports knocks once it is over, but a slab that slides off in play hits things too. This looks at how far
 * each piece went in the last tick, and never touches one: whoever went fast and now does not has hit something.
 */
export class Ear {
  private speed = new Float32Array(256);
  private at = 0;
  /** How much of a landslide there is, 0 to 1. */
  rush = 0;
  /** Call once a tick. `hit` gets the piece, how hard, 0 to 1, and whether it was the floor. */
  listen(sim: StackSim, hit: (kind: Kind, force: number, floor: boolean) => void): void {
    const { pieces, tick, P: { hz } } = sim;
    if (tick < this.at) { this.speed.fill(0); this.rush = 0; }
    this.at = tick;
    if (pieces.length > this.speed.length) { const more = new Float32Array(this.speed.length * 2); more.set(this.speed); this.speed = more; }
    let going = 0;
    for (const p of pieces) {
      const { pos: a, prevPos: b, id } = p, v = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * hz, was = this.speed[id]!;
      if (!p.lost && (!p.landed || tick - p.landedAt < OWN * hz)) { this.speed[id] = v; continue; }
      if (v > LEAST) going++;
      if (was > LEAST && v < was * 0.6) { hit(p.kind, Math.min(1, ((was - v) * p.spec.mass) / 12), a.y < -3.5); this.speed[id] = v; } else this.speed[id] = Math.max(v, was * (1 - FORGET / hz));
    }
    this.rush += (Math.max(0, Math.min(1, (going - FEW) / (MANY - FEW))) - this.rush) * 0.08;
  }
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
