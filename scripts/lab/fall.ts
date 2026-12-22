import { R } from './rapier';
import { StackSim } from '../../src/sim/world';
import { toGame } from '../../src/sim/frame';
for (const x of [1.95, -1.9]) {
  const sim = new StackSim(R, 7); Object.assign(sim.held!, { kind: 'tampon', pose: 1, yaw: 0 }); sim.held!.rot = (sim as any).orient(sim.held); sim.moveTo(x); sim.drop();
  const p = sim.pieces[0]!;
  for (let i = 0; i < 300; i++) { sim.step(); if (i % 30 === 29) console.log(x, i, p.pos.x.toFixed(2), p.pos.y.toFixed(2), p.pos.z.toFixed(2), 'vy', toGame(p.body.linvel()).y.toFixed(2), 'lost', p.lost, sim.world.bodies.len()); }
}
