// Guards friction on real slopes, with the lock and the axes every piece plays with: one pad set flush on another that is truly tilted.
// Pad on pad is 0.8, so it must hold to 38 degrees and go beyond. Tipping gravity over a level pad, as this bench once did, proves
// nothing: the fault described in src/sim/frame.ts is zero on the level and grows with the tilt of the touching faces.
// Also never lock x and y rotation as well as depth. Rapier 0.20 and 0.21 lose friction altogether if you do.
import { R, VERSION } from './rapier';
import { StackSim } from '../../src/sim/world';
import { axisAngle, mul, rotate } from '../../src/sim/pieces';
import { toEngine, turnToEngine } from '../../src/sim/frame';

/** Speed along the slope in mm a second, over five seconds, once it has had two to settle, and how far it went in all, in mm. */
function slide(deg: number, yaw: number, off: number): { v: number; mm: number } {
  const sim = new StackSim(R, 1, { sleepAfter: 999 });
  for (let i = 0; i < 2; i++) { while (!sim.canDrop) sim.step(); Object.assign(sim.held!, { kind: 'pad', pose: 0, yaw: 0 }); sim.held!.rot = (sim as any).orient(sim.held); sim.moveTo(0); sim.drop(); }
  const [under, top] = sim.pieces as [typeof sim.pieces[0], typeof sim.pieces[0]], tilt = axisAngle('z', deg), up = rotate(tilt, [0, 1, 0]), along = rotate(tilt, [1, 0, 0]), h = 0.076;
  under.body.setBodyType(R.RigidBodyType.Fixed, true); under.body.setTranslation(toEngine(0, 2, 0), true); under.body.setRotation(turnToEngine(tilt), true);
  top.body.setTranslation(toEngine(up[0] * h + along[0] * off, 2 + up[1] * h + along[1] * off, 0), true); top.body.setRotation(turnToEngine(mul(tilt, axisAngle('y', yaw))), true);
  top.body.setLinvel({ x: 0, y: 0, z: 0 }, true); top.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  const at = (): number => top.pos.x * along[0] + (top.pos.y - 2) * along[1];
  for (let i = 0; i < 240; i++) sim.step();
  const from = at(); for (let i = 0; i < 600; i++) sim.step();
  const out = { v: Math.abs(at() - from) * 100 / 5, mm: Math.abs(at() - off) * 100 }; sim.free(); return out;
}
let ok = true;
for (const [deg, holds] of [[2, true], [6, true], [12, true], [20, true], [36, true], [42, false]] as const) {
  const all = [-3, -1, 0, 0.5, 2].flatMap((yaw) => [0, -0.1].map((off) => slide(deg, yaw, off))), pass = all.every((s) => (holds ? s.v < 0.02 && s.mm < 0.5 : s.mm > 50));
  ok &&= pass; console.log(`${pass ? 'ok   ' : 'FAIL '} Rapier ${VERSION} pad on a pad tilted ${deg} deg ${holds ? 'holds' : 'slides'}: ${all.filter((s) => s.v > 0.02).length} of ${all.length} creeping, fastest ${Math.max(...all.map((s) => s.v)).toFixed(3)} mm/s, least moved ${Math.min(...all.map((s) => s.mm)).toFixed(2)} mm, most ${Math.max(...all.map((s) => s.mm)).toFixed(2)}`);
}
process.exit(ok ? 0 : 1);
