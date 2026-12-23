// Copies a whole game in the middle of a run, engine and all, so that one moment can be played on from in several ways. A copy given the same pieces at the same ticks stays the same to the last digit.
import { R } from './rapier';
import { StackSim } from '../../src/sim/world';
import { Director } from '../../src/sim/director';
type Bag = Record<string, any>;
/** The game's own dice (rng in director.ts), with their state where it can be copied. */
const dice = (a: number): (() => number) & { at(): number } => {
  const next = (): number => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return Object.assign(next, { at: () => a });
};
/** A new run that can be copied. The same deals as new StackSim(R, seed). */
export function start(seed: number): StackSim {
  const sim = new StackSim(R, seed), d = new Director(dice(seed >>> 0)); d.deal(0);
  if (JSON.stringify(d.deal(0)) !== JSON.stringify(sim.next)) throw new Error('copy.ts deals other pieces than the game: its dice have changed');
  (sim as unknown as Bag).director = d; return sim;
}
export function copy(from: StackSim): StackSim {
  const a = from as unknown as Bag, b = Object.create(StackSim.prototype) as Bag, world = R.World.restoreSnapshot(from.world.takeSnapshot())!, twin = new Map<unknown, unknown>([[null, null], [undefined, undefined]]);
  for (const p of from.pieces) twin.set(p, { ...p, body: world.getRigidBody(p.body.handle), colliders: p.colliders.map((c) => world.getCollider(c.handle)) });
  /** Numbers, vectors, rows of numbers and lists of them. Anything with a life of its own is named below. */
  const same = (v: any): any => twin.has(v) ? twin.get(v) : ArrayBuffer.isView(v) ? (v as Float64Array).slice() : Array.isArray(v) ? v.map(same) : v instanceof Map ? new Map([...v].map(([k, x]) => [k, same(x)])) : v && typeof v === 'object' ? Object.assign(Object.create(Object.getPrototypeOf(v)), Object.fromEntries(Object.entries(v).map(([k, x]) => [k, same(x)]))) : v;
  for (const k of Object.keys(a)) b[k] = k === 'world' ? world : k === 'R' || k === 'P' || k === 'shapes' || k === 'coms' ? a[k] : k === 'director' ? Object.assign(new Director(dice(a[k].rand.at())), { history: [...a[k].history], relief: a[k].relief }) : same(a[k]);
  return b as unknown as StackSim;
}
