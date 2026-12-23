import { R } from './rapier';
import { StackSim } from '../../src/sim/world';
import { SPECS, DIM, pad, rotate } from '../../src/sim/pieces';
import { toGame } from '../../src/sim/frame';
Object.assign(SPECS.pad, pad({ ...DIM.pad, rise: 0 }));
const sim = new StackSim(R, 3);
for (const [k, px, pose] of [['pad', 0, 0], ['tampon', 0, 1]] as const) { while (!sim.canDrop) sim.step(); Object.assign(sim.held!, { kind: k, pose, yaw: 0 }); sim.held!.rot = (sim as any).orient(sim.held); sim.moveTo(px); sim.drop(); }
const p = sim.pieces[1]!, w = sim.world;
console.log('mass', p.body.mass(), 'com', JSON.stringify(p.body.localCom()), 'inertia', JSON.stringify(p.body.principalInertia()), 'invI z', JSON.stringify(p.body.effectiveWorldInvInertia?.()));
let shown = 0;
for (let i = 0; i < 120 && shown < 14; i++) {
  sim.step();
  let line = '';
  p.colliders.forEach((c, ci) => w.contactPairsWith(c, (o) => w.contactPair(c, o, (m, fl) => { const n = toGame(m.normal()); line += ` [part${ci} n(${(fl ? -n.x : n.x).toFixed(3)},${(fl ? -n.y : n.y).toFixed(3)},${n.z.toFixed(3)})`; for (let k = 0; k < m.numSolverContacts(); k++) { const s = toGame(m.solverContactPoint(k)!); line += ` (${s.x.toFixed(3)},${s.y.toFixed(3)},${s.z.toFixed(3)} d${m.solverContactDist(k).toFixed(4)})`; } line += ']'; })));
  if (line) { shown++; console.log(i, 'y', p.pos.y.toFixed(4), 'tilt', (Math.asin(rotate(p.rot, [0, 1, 0])[0]) * 57.3).toFixed(3), 'wz', toGame(p.body.angvel()).z.toFixed(3), 'v', p.body.linvel().x.toFixed(3), toGame(p.body.linvel()).y.toFixed(3), line.slice(0, 330)); }
}
