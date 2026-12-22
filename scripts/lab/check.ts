// The physics promises, checked on every push: stacks of twenty and fifty stand still, stay live, do not sink into each other and
// repeat exactly, and a stack set down with ordinary aim stands whether or not it had dozed off between drops.
// Holds run with sleep off (sleepAfter 999), so creep has nowhere to hide.
import { aimed, build, lockShare, plans } from './stack';
let ok = true;
const say = (name: string, pass: boolean, detail: string): void => { ok &&= pass; console.log(`${pass ? 'ok   ' : 'FAIL '} ${name.padEnd(16)} ${detail}`); };
const awake = { sleepAfter: 999 };
// The machine's top is the engine's fixed 60 Hz spring, so the bottom pad gives a little under a full stack. Pieces give far less into each other.
for (const [n, deep] of [[20, 0.5], [50, 1]] as const) for (const [name, make] of Object.entries(plans)) {
  const a = build(make(n), awake), pass = a.stands && a.dyn && a.joints === 0 && a.strikes === 0 && a.driftMm < 0.5 && a.overlapMm < deep;
  say(`${name}${n}`, pass, `${a.topCm} cm, moved ${a.driftMm} mm in ${a.holdSec} s, overlap ${a.overlapMm} mm, ${a.dyn ? 'all dynamic' : 'NOT ALL DYNAMIC'}, ${a.joints} joints`);
}
for (const pace of ['settled', 'doze', 'rush'] as const) {
  const fell: number[] = []; let deep = 0, drift = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const a = build(aimed(plans.tables!(20), seed, 0.05), pace === 'doze' ? {} : awake, 1, pace);
    if (!a.stands) fell.push(seed);
    deep = Math.max(deep, a.overlapMm); drift = Math.max(drift, a.driftMm);
  }
  // Dropping flat out, every third of a second, is allowed to cost the odd tower. It is not allowed to cost many.
  say(`aimed, ${pace}`, pace === 'rush' ? fell.length <= 2 : !fell.length && deep < 0.5 && drift < 0.5, `${40 - fell.length} of 40 column tables stand, aim off by up to 5 mm and 3 degrees, overlap ${deep} mm, moved ${drift} mm${fell.length ? `, fell: seeds ${fell.join(' ')}` : ''}`);
}
// Natural stacks, tilted decks and all. On the engine's own axes the lock alone slid these four by 23 to 84 mm, and threw one down.
for (const seed of [10, 28, 95, 140]) {
  const a = lockShare(seed);
  say(`played, seed ${seed}`, !a.short && a.locked < 1.5 * a.free + 1 && (!a.lost || a.freeLost > 0), `fifty by a bot, then 20 s hands off: moved ${a.locked.toFixed(2)} mm as locked, ${a.free.toFixed(2)} mm with depth let go, lost ${a.lost} and ${a.freeLost}`);
}
const once = build(plans.tables!(20)).hash;
say('repeatable', [1, 2, 3].every(() => build(plans.tables!(20)).hash === once), 'same drops, same result, bit for bit');
process.exit(ok ? 0 : 1);
