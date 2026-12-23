// What has the player been told? Counted from what is on the screen, never by asking the game, and by the rule the game goes by. Every bench that has an opinion on it counts here.
//
// Alarms and crosses less than 2.5 s apart are one scare, whatever their number. A scare counts if it began over 1.2 s before the fall did and could not be missed before then: a cross, a red meter, or a meter
// swollen for 0.8 s by something the pile did. Without a cross it counts for 12 s. The once-only swell of a pile at rest on the brink is a careful now. It never counts, however long it lasts, and no scare
// begins with it: what comes after it has to give her its own 1.2 s.
import type { SimEvent, StackSim } from '../../src/sim/world';
export interface Scare { t: number; last: number; plain: number; cross: boolean }
export class Told {
  scares: Scare[] = [];
  /** Nothing but the brink holds the meter up now: it reads that and no other number. And when each of those began. One lasts a second, and something real may show through in the middle of it. */
  careful = false; nows: number[] = [];
  private swollen = 0;
  /** `brinkTo`: how far up the brink takes the meter in the build that is measured. One from before there was such a thing has none. */
  constructor(private sim: StackSim, private brinkTo?: number) {}
  /** Once a tick, with what has just happened. */
  see(events: readonly SimEvent[]): void {
    const t = this.sim.time, { danger: d, raw } = this.sim.balance, was = this.careful;
    this.careful = raw === this.brinkTo; if (this.careful && !was && t - (this.nows.at(-1) ?? -9) > 1.05) this.nows.push(t);
    for (const e of events) if ((e.type === 'alarm' && !(this.careful && e.level === 1)) || e.type === 'strike') {
      let w = this.scares.at(-1);
      if (!w || t - w.last >= 2.5) this.scares.push((w = { t, last: t, plain: Infinity, cross: false }));
      w.last = t; if (e.type === 'strike') { w.cross = true; w.plain = Math.min(w.plain, t); }
    }
    this.swollen = d > 0.62 && !this.careful ? this.swollen + 1 / this.sim.P.hz : 0;
    const w = this.scares.at(-1); if (w && t - w.last < 2.5 && (d > 0.84 || this.swollen > 0.8)) w.plain = Math.min(w.plain, t);
  }
  /** The scares that count for a fall that began then. */
  before(began: number): Scare[] { return this.scares.filter((w) => w.plain <= began && began - w.t > 1.2 && (w.cross || began - w.t < 12)); }
}
