// Does another build of the game move the pieces exactly as this one does? The same pieces are let go at the same ticks in both, and every piece is compared at every tick, bit for
// bit, until a rule hands out a piece at another moment or ends the run. usage: OLD=<checkout> tsx scripts/lab/same.ts [runs] [first seed]
import { R } from './rapier';
import { StackSim } from '../../src/sim/world';
import { rngOf } from './bots';
const old = await import(`${process.env.OLD}/src/sim/world.ts`) as typeof import('../../src/sim/world'), runs = Number(process.argv[2] ?? 12), from = Number(process.argv[3] ?? 1);
let ticks = 0, off = 0, pieces = 0, slept = 0;
for (let s = from; s < from + runs; s++) {
  const a = new old.StackSim(R, s), b = new StackSim(R, s), rnd = rngOf(s * 13), wide = [0.06, 0.18, 0.4][s % 3]!; let next = 60, why = 'the end of the script', apart = 0;
  for (let t = 0; t < 120 * 110; t++) {
    if (t >= next && a.canDrop && b.canDrop) {
      const u = rnd.u(), kind = u < 0.62 ? 'pad' : u < 0.92 ? 'tampon' : 'liner', pose = kind === 'tampon' ? Math.floor(rnd.u() * 3) : rnd.u() < 0.2 ? 1 : 0, x = rnd.g() * wide, top = a.pieces.filter((p) => !p.lost && p.supported).sort((p, q) => q.top - p.top)[0];
      for (const sim of [a, b]) { Object.assign(sim.held!, { kind, pose, yaw: 0 }); sim.held!.rot = (sim as unknown as { orient(h: object): never }).orient(sim.held!); sim.moveTo((top ? top.pos.x * 0.8 : 0) + x); sim.drop(); }
      next = t + 40 + Math.floor(rnd.u() * 160);
    }
    a.step(); b.step(); a.drain(); b.drain(); ticks++; if (b.asleep) slept++;
    if (a.over || b.over) { why = `the run ended (${a.over ? 'old' : ''}${b.over ? 'new' : ''})`; break; }
    if (!a.held !== !b.held) { why = 'a piece was handed out at another moment'; break; }
    for (let i = 0; i < a.pieces.length; i++) { const p = a.pieces[i]!, q = b.pieces[i]!; if (p.pos.x !== q.pos.x || p.pos.y !== q.pos.y || p.rot.z !== q.rot.z || p.rot.w !== q.rot.w || p.body.isSleeping() !== q.body.isSleeping()) apart++; }
    if (apart) { why = 'THE PIECES CAME APART'; off++; break; }
  }
  pieces += a.pieces.length; console.log(`${s}: ${a.pieces.length} pieces, ${(a.time).toFixed(0)} s, warnings ${a.strikes} and ${b.strikes}, up to ${why}`); a.free(); b.free();
}
console.log(`${off ? 'FAIL' : 'ok  '} ${runs} runs, ${pieces} pieces, ${ticks} ticks (${slept} of them asleep): ${off} came apart`); process.exit(off ? 1 : 0);
