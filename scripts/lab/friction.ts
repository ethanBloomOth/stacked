// Guards friction on real slopes, with the lock and the axes every piece plays with: one piece set flush on another that is truly tilted.
// Pad on pad is 0.8, so it must hold to 38 degrees and go beyond. A liner on a pad is 0.775, good for 37. Tipping gravity over a level pad, as this
// bench once did, proves nothing: the fault described in src/sim/frame.ts is zero on the level and grows with the tilt of the touching faces.
// It also grows with how far the touch leans to the camera, and only a small turn or a leaning deck shows that, so turns and leans are tried together.
// Also never lock x and y rotation as well as depth. Rapier 0.20 and 0.21 lose friction altogether if you do.
import { R, VERSION } from './rapier';
import { StackSim } from '../../src/sim/world';
import { DIM, SPECS, axisAngle, mul, rotate, type Kind } from '../../src/sim/pieces';
import { CM } from '../../src/sim/params';
import { toEngine, turnToEngine } from '../../src/sim/frame';

type Lay = readonly [kind: Kind, pose: number];
/** Speed along the slope in mm a second, over five seconds, once it has had two to settle, and how far it went in all, in mm. `lean` is the deck's own tilt to the camera. */
function slide(on: Lay, of: Lay, deg: number, yaw: number, off: number, lean = 0): { v: number; mm: number } {
  const sim = new StackSim(R, 1, { sleepAfter: 999 });
  for (const [kind, pose] of [on, of]) { while (!sim.canDrop) sim.step(); Object.assign(sim.held!, { kind, pose, yaw: 0 }); sim.held!.rot = (sim as any).orient(sim.held); sim.moveTo(0); sim.drop(); }
  const [under, top] = sim.pieces as [typeof sim.pieces[0], typeof sim.pieces[0]], tilt = mul(axisAngle('x', lean), axisAngle('z', deg)), up = rotate(tilt, [0, 1, 0]), along = rotate(tilt, [1, 0, 0]), h = SPECS[on[0]].parts[0]!.half[1] * 2 + (of[0] === 'tampon' ? DIM.tampon.radius * CM : 0) + 0.001;
  under.body.setBodyType(R.RigidBodyType.Fixed, true); under.body.setTranslation(toEngine(0, 2, 0), true); under.body.setRotation(turnToEngine(mul(tilt, SPECS[on[0]].poses[on[1]]!)), true);
  // Turned here and not by the game, which lays some poses dead straight. A piece that is knocked has a turn whatever it was dealt.
  top.body.setTranslation(toEngine(up[0] * h + along[0] * off, 2 + up[1] * h + along[1] * off, 0), true); top.body.setRotation(turnToEngine(mul(tilt, mul(axisAngle('y', yaw), SPECS[of[0]].poses[of[1]]!))), true);
  top.body.setLinvel({ x: 0, y: 0, z: 0 }, true); top.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  const at = (): number => top.pos.x * along[0] + (top.pos.y - 2) * along[1];
  for (let i = 0; i < 240; i++) sim.step();
  const from = at(); for (let i = 0; i < 600; i++) sim.step();
  const out = { v: Math.abs(at() - from) * 100 / 5, mm: Math.abs(at() - off) * 100 }; sim.free(); return out;
}
let ok = true;
function test(name: string, on: Lay, of: Lay, slopes: ReadonlyArray<readonly [deg: number, holds: boolean]>, yaws: number[], leans: number[], give = 0.5): void {
  for (const [deg, holds] of slopes) {
    const all = leans.flatMap((lean) => yaws.flatMap((yaw) => [0, -0.1].map((off) => slide(on, of, deg, yaw, off, lean)))), pass = all.every((s) => (holds ? s.v < 0.02 && s.mm < give : s.mm > 50));
    ok &&= pass; console.log(`${pass ? 'ok   ' : 'FAIL '} Rapier ${VERSION} ${name} tilted ${deg} deg ${holds ? 'holds' : 'slides'}: ${all.filter((s) => s.v > 0.02).length} of ${all.length} creeping, fastest ${Math.max(...all.map((s) => s.v)).toFixed(3)} mm/s, least moved ${Math.min(...all.map((s) => s.mm)).toFixed(2)} mm, most ${Math.max(...all.map((s) => s.mm)).toFixed(2)}`);
  }
}
test('pad on a pad', ['pad', 0], ['pad', 0], [[2, true], [6, true], [12, true], [20, true], [36, true], [42, false]], [-3, -1, 0, 0.5, 2], [0]);
// Turned across, a liner lies long in depth, and that is where friction was lost. It slid from 8 degrees while its own curved ends carried it.
test('turned liner on a wings-out pad', ['pad', 1], ['liner', 1], [[8, true], [12, true], [20, true], [30, true], [42, false]], [-3, -2, -1, 0, 1, 2, 3], [0, 1, 2]);
test('turned liner on a long pad', ['pad', 0], ['liner', 1], [[8, true], [12, true], [20, true]], [-3, -1, 0, 2], [0, 1, 2]);
// A tampon pointing at the player, laid down with no speed at all. Level it lies still, and by 4 degrees nothing may prop it up.
for (const on of [['pad', 0], ['pad', 1], ['liner', 0], ['liner', 1]] as const) test(`roller on a ${on[1] ? 'turned ' : 'long '}${on[0]}`, on, ['tampon', 0], [[0, true], [1, true], [4, false]], [0], [0]);
process.exit(ok ? 0 : 1);
