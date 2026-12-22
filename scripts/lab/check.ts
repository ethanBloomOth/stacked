// The physics promises, checked on every push: stacks of twenty and fifty stand still, stay live, do not sink into each other and
// repeat exactly, and a stack set down with ordinary aim stands whether or not it had dozed off between drops.
// Holds run with sleep off (sleepAfter 999), so creep has nowhere to hide.
import type { PHYS } from '../../src/sim/params';
import { aimed, build, lockShare, plans } from './stack';
// Every piece is let go the way the game does it, at its own moment of the fall. A bare drop makes every landing the same landing, and hid a real fault.
// PHYS='{"prediction":0.005}' runs it on other settings. That one is the fault: it must fail.
let ok = true;
const say = (name: string, pass: boolean, detail: string): void => { ok &&= pass; console.log(`${pass ? 'ok   ' : 'FAIL '} ${name.padEnd(16)} ${detail}`); };
const set = JSON.parse(process.env.PHYS ?? '{}') as Partial<typeof PHYS>, awake = { sleepAfter: 999, ...set };
// The machine's top is the engine's fixed 60 Hz spring, so the bottom pad gives a little under a full stack. Pieces give far less into each other.
for (const [n, deep] of [[20, 0.5], [50, 1]] as const) for (const [name, make] of Object.entries(plans)) {
  const a = build(make(n), awake, 6, 'settled', n), pass = a.stands && a.dyn && a.joints === 0 && a.strikes === 0 && a.driftMm < 0.5 && a.overlapMm < deep && !a.unheld;
  say(`${name}${n}`, pass, `${a.topCm} cm, moved ${a.driftMm} mm in ${a.holdSec} s, overlap ${a.overlapMm} mm, touching but not held ${a.unheld}${a.unheld ? ` (${a.unheldWho})` : ''}, ${a.dyn ? 'all dynamic' : 'NOT ALL DYNAMIC'}, ${a.joints} joints`);
}
// The last landing sets a tower swaying, a millimetre or two at the top of a fifty, a metre and a half up. It has to die away: a twenty is given six
// seconds and a fifty thirty, and then nothing may move.
for (const [n, runs, pace, rest] of [[20, 40, 'settled', 6], [20, 40, 'doze', 6], [20, 40, 'rush', 6], [50, 12, 'settled', 30]] as const) {
  const fell: number[] = []; let deep = 0, drift = 0, unheld = 0;
  for (let seed = 1; seed <= runs; seed++) {
    const a = build(aimed(plans.tables!(n), seed, 0.05), pace === 'doze' ? set : awake, 1, pace, seed, rest);
    unheld += a.unheld;
    if (!a.stands) { fell.push(seed); continue; }
    deep = Math.max(deep, a.overlapMm); drift = Math.max(drift, a.driftMm);
  }
  // Dropping flat out, every third of a second, is allowed to cost the odd tower. It is not allowed to cost many.
  say(`aimed ${n}, ${pace}`, !unheld && deep < (n > 20 ? 1 : 0.5) && drift < 0.2 && fell.length <= (pace === 'rush' ? 2 : 0), `${runs - fell.length} of ${runs} column tables stand, aim off by up to 5 mm and 3 degrees, overlap ${deep} mm, moved ${drift} mm a second after ${rest} s, touching but not held ${unheld}${fell.length ? `, fell: seeds ${fell.join(' ')}` : ''}`);
}
// Natural stacks, tilted decks and all. On the engine's own axes the lock alone slid these four by 25 to 490 mm, and threw one down.
// Change how the bots play or let go and these are different stacks: find four that fail on the old axes again (see frame.ts).
for (const seed of [40, 48, 50, 52]) {
  const a = lockShare(seed, 'learning', 50, 20, set);
  say(`played, seed ${seed}`, !a.short && a.locked < 1.5 * a.free + 1 && (!a.lost || a.freeLost > 0), `fifty by a bot, then 20 s hands off: moved ${a.locked.toFixed(2)} mm as locked, ${a.free.toFixed(2)} mm with depth let go, lost ${a.lost} and ${a.freeLost}`);
}
const again = (): string => build(plans.tables!(20), set, 6, 'settled', 1).hash, once = again();
say('repeatable', [1, 2, 3].every(() => again() === once), 'same drops, same result, bit for bit');
process.exit(ok ? 0 : 1);
