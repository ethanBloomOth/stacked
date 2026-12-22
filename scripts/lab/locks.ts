// Counts wing-grip events for pads laid straight, crossed, offset and yawed.
import { R } from './rapier';
import { StackSim } from '../../src/sim/world';
for (const [name, x, pose] of [['straight', 0, () => 0], ['crossed', 0, (i: number) => i % 2], ['crossed, offset 3 cm', 0.3, (i: number) => i % 2], ['all turned', 0, () => 1]] as const) {
  const sim = new StackSim(R, 3); let n = 0, wing = 0;
  for (let i = 0; i < 10; i++) { let g = 0; while (!sim.canDrop && g++ < 500) sim.step(); if (!sim.held) break; Object.assign(sim.held, { kind: 'pad', pose: pose(i) }); sim.held.rot = (sim as any).orient(sim.held); sim.moveTo(i % 2 ? x : -x); sim.drop(); for (let k = 0; k < 90; k++) { sim.step(); for (const e of sim.drain()) if (e.type === 'interlock') n++; } }
  for (const p of sim.pieces) p.colliders.forEach((c, i) => { if (i > 2) sim.world.contactPairsWith(c, (o) => sim.world.contactPair(c, o, (m) => { if (m.numSolverContacts()) wing++; })); });
  console.log(name.padEnd(24), 'interlock events', n, 'wing manifolds pressing', wing); sim.free();
}
