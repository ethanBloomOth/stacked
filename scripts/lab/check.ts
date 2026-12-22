// The physics promises, checked on every push: stacks of twenty and fifty stand still, stay live, do not sink into each other and
// repeat exactly, and a stack set down with ordinary aim stands whether or not it had dozed off between drops.
// Holds run with sleep off (sleepAfter 999), so creep has nowhere to hide.
import type { PHYS } from '../../src/sim/params';
import { aimed, build, lockShare, onSlope, plans, strike, turned, wild } from './stack';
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
// seconds and a fifty thirty, and then nothing may move. About one rushed twenty in eighty is slower than six (5 of 400, before and after the look-ahead went in),
// so one that still moves is built again and given thirty too. Sway is gone by then. Creep, which is what this is here to catch, is not.
for (const [n, runs, pace, rest] of [[20, 40, 'settled', 6], [20, 40, 'doze', 6], [20, 40, 'rush', 6], [50, 12, 'settled', 30]] as const) {
  const fell: number[] = [], slow: number[] = []; let deep = 0, drift = 0, unheld = 0;
  for (let seed = 1; seed <= runs; seed++) {
    const go = (sec: number): ReturnType<typeof build> => build(aimed(plans.tables!(n), seed, 0.05), pace === 'doze' ? set : awake, 1, pace, seed, sec);
    let a = go(rest);
    if (a.stands && a.driftMm >= 0.2 && rest < 30) { slow.push(seed); a = go(30); }
    unheld += a.unheld;
    if (!a.stands) { fell.push(seed); continue; }
    deep = Math.max(deep, a.overlapMm); drift = Math.max(drift, a.driftMm);
  }
  // Dropping flat out, every third of a second, is allowed to cost the odd tower. It is not allowed to cost many.
  say(`aimed ${n}, ${pace}`, !unheld && deep < (n > 20 ? 1 : 0.5) && drift < 0.2 && slow.length <= 3 && fell.length <= (pace === 'rush' ? 2 : 0), `${runs - fell.length} of ${runs} column tables stand, aim off by up to 5 mm and 3 degrees, overlap ${deep} mm, moved ${drift} mm a second after ${rest} s, touching but not held ${unheld}${slow.length ? `, given 30 s: seeds ${slow.join(' ')}` : ''}${fell.length ? `, fell: seeds ${fell.join(' ')}` : ''}`);
}
// Natural stacks, tilted decks and all. On the engine's own axes the lock alone slid these four by 23 to 177 mm, and threw one down.
// Change the physics, the moment a piece is dealt, or how the bots play or let go, and these are different stacks: find four that fail on the old axes again (see frame.ts).
for (const seed of [40, 50, 72, 73]) {
  const a = lockShare(seed, 'learning', 50, 20, set);
  say(`played, seed ${seed}`, !a.short && a.locked < 1.5 * a.free + 1 && (!a.lost || a.freeLost > 0), `fifty by a bot, then 20 s hands off: moved ${a.locked.toFixed(2)} mm as locked, ${a.free.toFixed(2)} mm with depth let go, lost ${a.lost} and ${a.freeLost}`);
}
// A liner turned across, on a wings-out pad that leans. While it stood on its own curved ends it skated off: 54 of these 60, two of them for a warning, and one or
// two liners in each of these runs, by 15 to 54 mm. Nothing here may slide. Change the physics or the bots and the runs are different ones: find some that fail with planar taken out of liner().
{
  const a = onSlope(60, 2, set);
  say('turned liner', !a.slid && !a.warned, `${a.slid} of 60 slid on a wings-out pad leaning 5 to ${a.steepest.toFixed(0)} degrees, most ${a.most.toFixed(2)} mm, and ${a.warned} cost a warning under two more pads`);
  const seeds = [17, 106, 114, 146, 148], runs = seeds.map((seed) => turned(seed, 45, 2, set)), slid = seeds.filter((_, i) => runs[i]!.slid), laid = runs.reduce((n, r) => n + r.laid, 0);
  say('played, turning', !slid.length && laid >= seeds.length, `${laid} turned liners in ${seeds.length} runs by a bot that lays pads wings-out, on slopes up to ${Math.max(...runs.map((r) => r.steepest)).toFixed(0)} degrees: ${slid.length ? `slid in seeds ${slid.join(' ')}` : 'none slid'}, most ${Math.max(...runs.map((r) => r.most)).toFixed(2)} mm`);
}
// The two ways a thin part has gone through another: a wing that turns faster than it falls, and a long fall. Each of these fails with lookAhead or longFall off.
for (const [name, scene, kind, pose, aim, n, high] of [
  ['wing on roller', [['pad', 0, 0], ['tampon', 0, 0]], 'pad', 1, 0.3, 80, 0],
  ['roller on five', [['pad', 0.03, 0], ['pad', -0.03, 0], ['pad', 0, 1], ['pad', 0, 0], ['tampon', 0, 0]], 'pad', 1, 0.3, 40, 0],
  ['long fall', [['pad', 0, 0], ['liner', 0.3, 0]], 'tampon', 2, 0.6, 60, 5],
] as const) {
  const a = strike(scene as never, kind, pose, aim, n, high, awake);
  say(name, !a.stuck && !a.under && !a.made, `${n} drops of a ${kind}${high ? ` from ${high * 10} cm higher` : ''}: ${a.stuck} stuck inside something, ${a.under} underneath it, ${a.made} made energy (most ${a.most.toFixed(1)}), deepest ${a.mm.toFixed(1)} mm`);
}
// Runs dropped at random, flat out, that went wrong: pieces let go inside a tipping pile, and pieces left crossed. On the old rules they repeat to the bit.
const rough = [5005, 5072, 5129, 5137, 5183, 6200].map((seed) => ({ seed, ...wild(seed, 45, set) })), bad = rough.filter((r) => r.buried || r.crossed);
say('flat out', !bad.length, `${rough.length} random runs of 45: ${bad.length} with a piece let go inside another or left crossed${bad.length ? `, seeds ${bad.map((r) => `${r.seed} (${r.buried} let go inside, ${r.crossed} crossed)`).join(', ')}` : ''}`);
const again = (): string => build(plans.tables!(20), set, 6, 'settled', 1).hash, once = again();
say('repeatable', [1, 2, 3].every(() => again() === once), 'same drops, same result, bit for bit');
process.exit(ok ? 0 : 1);
