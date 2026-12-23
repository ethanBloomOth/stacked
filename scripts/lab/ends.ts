// Where does every run end? Plays bots over many seeds and prints one line for each: the tick, the score, the warnings, why, and a sum over where every piece was at that instant.
// Whatever is done to a pile after the verdict, two builds must print the same lines. An alarm is an `a`, and a `b` if it was only the careful now of a pile on the brink. A tower that ends a run says how many
// scares she had been told of before it began to fall, see told.ts: never fewer than two. So does a third cross. That may be fewer, for one more piece off a pile that has not come to rest since the last cross, but never
// for a tower, and it is never given on the tick a tower goes. usage: tsx scripts/lab/ends.ts <skill> <first seed> <count>
import { R } from './rapier';
import { StackSim } from '../../src/sim/world';
import { RULES } from '../../src/sim/params';
import { airOf, choose, handOf, letGo, rngOf, type Skill } from './bots';
import { Told } from './told';
const [skill, from, n] = [process.argv[2] as Skill, Number(process.argv[3]), Number(process.argv[4])], THINK = { first: 0.9, learning: 0.7, expert: 0.6 }[skill];
for (let seed = from; seed < from + n; seed++) {
  const sim = new StackSim(R, seed), rnd = rngOf(seed), hand = handOf(seed), hz = sim.P.hz, said: string[] = [], told = new Told(sim, RULES.brinkTo);
  let wait = THINK * hz, why = 'cap', tower = false;
  while (!sim.over && sim.pieces.length < 90 && sim.time < 500) {
    if (sim.canDrop && --wait <= 0) { const c = choose(sim, skill, rnd); for (let g = 0; sim.held!.pose !== c.pose && g < 4; g++) sim.rotateHeld(); sim.moveTo(c.x); letGo(sim, airOf(hand)); wait = THINK * hz * (0.7 + 0.6 * rnd.u()); }
    sim.step();
    const now = sim.drain(); told.see(now); tower = now.some((e) => e.type === 'collapse');
    for (const e of now) { if (e.type === 'over') why = e.reason; if (e.type === 'strike' || e.type === 'collapse' || e.type === 'alarm') said.push(`${e.type === 'alarm' && told.careful ? 'b' : e.type[0]}${sim.tick}`); }
  }
  const { fallAt: fall, high, ref } = sim as unknown as { fallAt: number; high: number; ref: number }, tall = (fall < 0 ? ref : high) > RULES.collapseCm / 10, third = why === 'strikes', known = sim.over ? told.before(fall < 0 ? sim.time : fall).length : -1; if (known >= 0) why += `, told ${known} times,`;
  if (known >= 0 && known < 2 && !third) { process.exitCode = 1; console.log(`  BROKEN: ${skill} ${seed} ended with the tower and she had been told ${known} times`); }
  if (third && tower) { process.exitCode = 1; console.log(`  BROKEN: ${skill} ${seed}: the third cross was given for a whole tower`); }
  let sum = 0; for (const p of sim.pieces) sum += p.pos.x * 31 + p.pos.y * 17 + p.rot.w * 7 + p.rot.z * 3;
  console.log(`${skill} ${seed}: ${why} at tick ${sim.tick}, ${sim.scoreCm} cm, ${sim.strikes} strikes, ${sim.pieces.length} pieces, ${sum.toFixed(9)}, ${said.join(' ')}`);
  // And four seconds of the fall later, nothing that counts may have moved.
  const was = `${sim.scoreCm} cm, ${sim.strikes} strikes`; if (sim.over) for (let i = 0; i < 4 * hz; i++) sim.step();
  const after = sim.drain().filter((e) => ['strike', 'alarm', 'collapse', 'over', 'height', 'milestone'].includes(e.type)).length, is = `${sim.scoreCm} cm, ${sim.strikes} strikes`;
  if (third && known < 2) { const went = sim.flown && tall; if (went) process.exitCode = 1; console.log(`  ${went ? 'BROKEN' : 'note'}: ${skill} ${seed}: a third cross, and she had been told ${known} times${went ? ', and then the tower went' : ''}`); }
  if (was !== is || after) { process.exitCode = 1; console.log(`  BROKEN: ${was} at the verdict, ${is} after the fall, ${after} events that belong to play`); }
  sim.free();
}
