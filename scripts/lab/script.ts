// Finds a seed the public build can be played on blind: every piece let go dead centre, turned flat, and fifty or more of them stand.
// The deal depends a little on height, so a seed only counts if small slips in timing and aim never change what comes next.
// usage: tsx script.ts [pieces] [first seed]   Prints { seed, turns, cm } for live.mjs.
import { R } from './rapier';
import { StackSim } from '../../src/sim/world';
const [n = 60, from = 1] = process.argv.slice(2).map(Number);
const FLAT = { pad: 0, tampon: 2, liner: 0 }, POSES = { pad: 2, tampon: 3, liner: 2 };
function run(seed: number, slip: number) {
  const sim = new StackSim(R, seed), turns: number[] = [], cm: number[] = []; let g = 0;
  while (turns.length < n && !sim.over && g++ < n * 400) {
    if (!(sim.canDrop && sim.settled)) { sim.step(); continue; }
    for (let i = 0; i < 12 + slip * 9; i++) sim.step();
    const h = sim.held!, t = (FLAT[h.kind] - h.pose + POSES[h.kind]) % POSES[h.kind]; for (let i = 0; i < t; i++) sim.rotateHeld();
    sim.moveTo(0); sim.drop(); turns.push(t); 
  }
  for (let i = 0; i < 240; i++) sim.step();
  for (const _ of sim.drain()) ; cm.push(sim.scoreCm);
  const r = { ok: turns.length === n && !sim.over && !sim.strikes, turns: turns.join(''), cm: sim.scoreCm, kinds: sim.pieces.map((p) => p.kind[0]).join('') }; sim.free(); return r;
}
for (let seed = from; seed < from + 400; seed++) {
  const a = run(seed, 0); if (!a.ok) continue;
  const same = [1, 2, 4, 7].map((s) => run(seed, s)); if (same.some((b) => !b.ok || b.turns !== a.turns || b.kinds !== a.kinds)) continue;
  console.log(JSON.stringify({ seed, ...a, others: same.map((b) => b.cm) })); break;
}
