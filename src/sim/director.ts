import type { Kind } from './pieces';

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export interface Deal { kind: Kind; pose: number; yaw: number }

/**
 * The piece mix is the difficulty curve: pads first, tampons more and more often with height, liners as relief. By bots, 112 runs each, a first-timer's median is 43 cm and a learner's 84. With 0.2 and 130
 * they are 45 and 95, with 0.21 and 140 they are 45 and 88. Raising the bottom without slowing the climb costs the learner most, because she meets both.
 * `standing`: this many tampons, the first, are dealt standing up. With 2, and 200 runs, 35 first-timers earned a hero and not 21, and their median went from 43 to 45. With 4 or all of them it is no more: half the
 * time a first-timer lets the second one go right over the first. The others stand them up anyway.
 * Nothing special is dealt after a big fall. Five pads were tried, on 153 runs that had one, and no one was back up any sooner: a pad is 1 cm, and two columns with a pad on top are 12.
 */
export const MIX = { openers: 5, tamponBase: 0.22, tamponMax: 0.42, tamponFullAt: 150, liner: 0.04, linerRelief: 0.25, maxTamponRun: 3, pairChance: 0.82, roller: 0.22, upright: 0.4, standing: 2 };

export class Director {
  private history: Kind[] = [];
  relief = false;
  constructor(private rand: () => number) {}

  deal(heightCm: number): Deal {
    const r = this.rand(), h = this.history, n = h.length;
    let run = 0;
    while (run < n && h[n - 1 - run] === 'tampon') run++;
    const p = MIX.tamponBase + (MIX.tamponMax - MIX.tamponBase) * Math.min(1, heightCm / MIX.tamponFullAt);
    let kind: Kind;
    if (n < MIX.openers) kind = 'pad';
    else if (run >= MIX.maxTamponRun) kind = 'pad';
    else if (this.relief && h[n - 1] !== 'liner' && r < MIX.linerRelief) kind = 'liner';
    // One tampon is a hazard, two are a pair of columns. Dealing them together is what makes the hero move plannable.
    else if (run === 1 && r < MIX.pairChance) kind = 'tampon';
    else if (r < p) kind = 'tampon';
    else if (r > 1 - MIX.liner && h[n - 1] !== 'liner') kind = 'liner';
    else kind = 'pad';
    this.relief &&= kind !== 'liner';
    h.push(kind);
    const q = this.rand();
    const stands = h.filter((k) => k === 'tampon').length <= MIX.standing;      // the first pair comes standing up, so that everyone gets to see what two of them can hold
    const pose = kind === 'tampon' ? (stands ? 1 : q < MIX.roller ? 0 : q < MIX.roller + MIX.upright ? 1 : 2) : kind === 'pad' ? (n >= MIX.openers && q < 0.22 ? 1 : 0) : 0;
    return { kind, pose, yaw: (this.rand() - 0.5) * 6 };
  }
}
