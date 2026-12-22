// Where does every run end? Plays bots over many seeds and prints one line for each: the tick, the score, the warnings, why, and a sum over where every piece was at that instant.
// Whatever is done to a pile after the verdict, two builds must print the same lines. usage: tsx scripts/lab/ends.ts <skill> <first seed> <count>
import { R } from './rapier';
import { StackSim } from '../../src/sim/world';
import { airOf, choose, handOf, letGo, rngOf, type Skill } from './bots';
const [skill, from, n] = [process.argv[2] as Skill, Number(process.argv[3]), Number(process.argv[4])], THINK = { first: 0.9, learning: 0.7, expert: 0.6 }[skill];
for (let seed = from; seed < from + n; seed++) {
  const sim = new StackSim(R, seed), rnd = rngOf(seed), hand = handOf(seed), hz = sim.P.hz, said: string[] = [];
  let wait = THINK * hz, why = 'cap';
  while (!sim.over && sim.pieces.length < 90 && sim.time < 500) {
    if (sim.canDrop && --wait <= 0) { const c = choose(sim, skill, rnd); for (let g = 0; sim.held!.pose !== c.pose && g < 4; g++) sim.rotateHeld(); sim.moveTo(c.x); letGo(sim, airOf(hand)); wait = THINK * hz * (0.7 + 0.6 * rnd.u()); }
    sim.step();
    for (const e of sim.drain()) { if (e.type === 'over') why = e.reason; if (e.type === 'strike' || e.type === 'collapse' || e.type === 'alarm') said.push(`${e.type[0]}${sim.tick}`); }
  }
  let sum = 0; for (const p of sim.pieces) sum += p.pos.x * 31 + p.pos.y * 17 + p.rot.w * 7 + p.rot.z * 3;
  console.log(`${skill} ${seed}: ${why} at tick ${sim.tick}, ${sim.scoreCm} cm, ${sim.strikes} strikes, ${sim.pieces.length} pieces, ${sum.toFixed(9)}, ${said.join(' ')}`);
  // And four seconds of the fall later, nothing that counts may have moved.
  const was = `${sim.scoreCm} cm, ${sim.strikes} strikes`; if (sim.over) for (let i = 0; i < 4 * hz; i++) sim.step();
  const after = sim.drain().filter((e) => ['strike', 'alarm', 'collapse', 'over', 'height', 'milestone'].includes(e.type)).length, is = `${sim.scoreCm} cm, ${sim.strikes} strikes`;
  if (was !== is || after) { process.exitCode = 1; console.log(`  BROKEN: ${was} at the verdict, ${is} after the fall, ${after} events that belong to play`); }
  sim.free();
}
