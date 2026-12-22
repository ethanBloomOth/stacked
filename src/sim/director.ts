import type { Kind } from './pieces';

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export interface Deal { kind: Kind; pose: number; yaw: number }

/** The piece mix is the difficulty curve: pads first, tampons more and more often with height, liners as relief. */
export const MIX = { openers: 5, tamponBase: 0.17, tamponMax: 0.42, tamponFullAt: 110, liner: 0.04, linerRelief: 0.25, maxTamponRun: 3, pairChance: 0.82, roller: 0.22, upright: 0.4 };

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
    const pose = kind === 'tampon' ? (q < MIX.roller ? 0 : q < MIX.roller + MIX.upright ? 1 : 2) : kind === 'pad' ? (n >= MIX.openers && q < 0.22 ? 1 : 0) : 0;
    return { kind, pose, yaw: (this.rand() - 0.5) * 6 };
  }
}
