// The physics promises, checked on every push: stacks of twenty and fifty stand still, stay live, do not sink into each other and
// repeat exactly, and a stack set down with ordinary aim stands whether or not it had dozed off between drops.
// Holds run with sleep off (sleepAfter 999), so creep has nowhere to hide.
import type { PHYS } from '../../src/sim/params';
import { MIX } from '../../src/sim/director';
import { StackSim } from '../../src/sim/world';
import { R } from './rapier';
import { aimed, build, gate, lockShare, onSlope, plans, rolls, stood, strike, turned, wild } from './stack';
// Every piece is let go the way the game does it, at its own moment of the fall. A bare drop makes every landing the same landing, and hid a real fault.
// PHYS='{"prediction":0.005}' runs it on other settings. That one is the fault: it must fail.
// The played stacks below were picked, by seed, because they used to go wrong. They are only those stacks with the pieces dealt as they were then, so the mix is held here and may change in the game.
Object.assign(MIX, { tamponBase: 0.17, tamponMax: 0.42, tamponFullAt: 110, liner: 0.04, linerRelief: 0.25 });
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
// Natural stacks, tilted decks and all. On the engine's own axes the lock alone slid these four by 11 to 68 mm.
// Change the physics, the moment a piece is dealt, or how the bots play or let go, and these are different stacks: find four that fail on the old axes again (see frame.ts).
for (const seed of [27, 40, 48, 50]) {
  const a = lockShare(seed, 'learning', 50, 20, set);
  say(`played, seed ${seed}`, !a.short && a.locked < 1.5 * a.free + 1 && (!a.lost || a.freeLost > 0), `fifty by a bot, then 20 s hands off: moved ${a.locked.toFixed(2)} mm as locked, ${a.free.toFixed(2)} mm with depth let go, lost ${a.lost} and ${a.freeLost}`);
}
// A liner turned across, on a wings-out pad that leans. While it stood on its own curved ends it skated off: 54 of these 60, two of them for a warning, and one or
// two liners in each of these runs, by 38 to 53 mm. Nothing here may slide. Change the physics or the bots and the runs are different ones: find some that fail with planar taken out of liner().
{
  const a = onSlope(60, 2, set);
  say('turned liner', !a.slid && !a.warned, `${a.slid} of 60 slid on a wings-out pad leaning 5 to ${a.steepest.toFixed(0)} degrees, most ${a.most.toFixed(2)} mm, and ${a.warned} cost a warning under two more pads`);
  const seeds = [17, 73, 132, 146, 148], runs = seeds.map((seed) => turned(seed, 45, 2, set)), slid = seeds.filter((_, i) => runs[i]!.slid), laid = runs.reduce((n, r) => n + r.laid, 0);
  say('played, turning', !slid.length && laid >= seeds.length, `${laid} turned liners in ${seeds.length} runs by a bot that lays pads wings-out, on slopes up to ${Math.max(...runs.map((r) => r.steepest)).toFixed(0)} degrees: ${slid.length ? `slid in seeds ${slid.join(' ')}` : 'none slid'}, most ${Math.max(...runs.map((r) => r.most)).toFixed(2)} mm`);
}
// A roller lies where it is put on the level and leaves a slope anyone can see. With a square plunger it stood on one of its corners up to 13 degrees, or did not, by the millisecond.
{
  const flat = rolls(0, 24, awake), lean = rolls(4, 24, awake);
  say('roller', !flat.went && flat.crept < 0.1 && lean.went === 24, `let go at 24 moments of a tick: on a level pad ${flat.went} rolled off and none crept more than ${flat.crept.toFixed(3)} mm, on one leaning 4 degrees ${lean.went} of 24 went`);
}
// A tampon stood on a pad that leans too little to see, from the hand's height and from over a first column. 62 of 360 went over when the engine could see it coming.
for (const [name, high] of [['stood', 0], ['stood, higher', 0.95]] as const) {
  const all = [0.15, 0.2, 0.3].flatMap((liner) => [0, 0.35].map((along) => stood(liner, along, 24, high, awake))), fell = all.reduce((n, a) => n + a.fell, 0);
  say(name, !fell, `${fell} of ${all.length * 24} tampons went over on pads leaning ${Math.min(...all.map((a) => a.lean)).toFixed(2)} to ${Math.max(...all.map((a) => a.lean)).toFixed(2)} degrees, each aim let go at 24 moments of a tick`);
}
// Nothing holds a leaning pile up. A machine that leans and gravity that leans are the same thing, and a loaded pair of columns must fold at the same lean in both. With lookTurn at 9 it stands at 4 and at 9.
{
  const ways = [-1, 1], both = ['machine', 'gravity'] as const, all = (deg: number): boolean[] => both.flatMap((how) => ways.map((w) => gate(w * deg, how, awake).stands)), up = all(2.5), down = [4, 6, 9].flatMap(all);
  say('leaned columns', up.every(Boolean) && !down.some(Boolean), `a loaded pair, the machine leaned or gravity, left or right: ${up.filter(Boolean).length} of ${up.length} stand at 2.5 degrees, ${down.filter(Boolean).length} of ${down.length} at 4, 6 and 9`);
  const says = [0, 1, 2, 3].map((deg) => ({ deg, ...gate(deg, 'machine', awake) }));
  say('their reading', says.every((a) => Math.abs(a.spare - (3.27 - a.deg)) < 0.2), `degrees until the pair folds, when it leans ${says.map((a) => `${a.deg}: ${a.spare.toFixed(2)}`).join(', ')}`);
}
// The two ways a thin part has gone through another: a wing that turns faster than it falls, and a long fall. Each of these fails with lookAhead or longFall off.
for (const [name, scene, kind, pose, aim, n, high] of [
  ['wing on roller', [['pad', 0, 0], ['tampon', 0, 0]], 'pad', 1, 0.3, 80, 0],
  ['roller on five', [['pad', 0.03, 0], ['pad', -0.03, 0], ['pad', 0, 1], ['pad', 0, 0], ['tampon', 0, 0]], 'pad', 1, 0.3, 40, 0],
  ['long fall', [['pad', 0, 0], ['liner', 0.3, 0]], 'tampon', 2, 0.6, 60, 12],
  ['long fall, roller', [['pad', 0, 0], ['liner', 0.3, 0]], 'tampon', 0, 0.6, 60, 12],
] as const) {
  const a = strike(scene as never, kind, pose, aim, n, high, awake);
  say(name, !a.stuck && !a.under && !a.made, `${n} drops of a ${kind}${high ? ` from ${high * 10} cm higher` : ''}: ${a.stuck} stuck inside something, ${a.under} underneath it, ${a.made} made energy (most ${a.most.toFixed(1)}), deepest ${a.mm.toFixed(1)} mm`);
}
// Runs dropped at random, flat out, that went wrong: pieces let go inside a tipping pile, and pieces left crossed. On the old rules they repeat to the bit.
const rough = [5005, 5082, 5152, 5418, 5537, 5839].map((seed) => ({ seed, ...wild(seed, 45, set) })), bad = rough.filter((r) => r.buried || r.crossed);
say('flat out', !bad.length, `${rough.length} random runs of 45: ${bad.length} with a piece let go inside another or left crossed${bad.length ? `, seeds ${bad.map((r) => `${r.seed} (${r.buried} let go inside, ${r.crossed} crossed)`).join(', ')}` : ''}`);
const again = (): string => build(plans.tables!(20), set, 6, 'settled', 1).hash, once = again();
say('repeatable', [1, 2, 3].every(() => again() === once), 'same drops, same result, bit for bit');
// One fall is one mistake, but a piece put down after a warning and lost is another. Thrown over the edge one by one, a run is soon over.
const tossed = [1, -1].map((side) => { const sim = new StackSim(R, 7); let n = 0, wait = 0; while (!sim.over && n < 30 && sim.time < 90) { if (sim.canDrop && (wait += 1 / sim.P.hz) > 0.8) { sim.moveTo(n < 6 ? 0 : side * 9); sim.drop(); n++; wait = 0; } sim.step(); } const r = sim.over ? n - 6 : 99; sim.free(); return r; });
say('thrown away', tossed.every((n) => n <= 8), `a run ends after ${tossed.join(' and ')} pieces let go at the edge, right and left`);
process.exit(ok ? 0 : 1);
