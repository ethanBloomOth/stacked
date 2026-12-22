// Guards friction under the depth lock every piece plays with. Rapier 0.20 and 0.21 lose friction if x and y rotation are locked as well, so never add those locks.
import { R, VERSION } from './rapier';
let ok = true;
for (const [deg, holds] of [[2, true], [20, true], [36, true], [42, false]] as const) {
  const a = (deg * Math.PI) / 180, w = new R.World({ x: 18 * Math.sin(a), y: -18 * Math.cos(a), z: 0 });
  w.createCollider(R.ColliderDesc.cuboid(20, 0.5, 5).setTranslation(0, -0.5, 0).setFriction(0.8));
  const b = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, 0.1, 0).enabledTranslations(true, true, false).setCanSleep(false));
  w.createCollider(R.ColliderDesc.cuboid(0.5, 0.1, 0.4).setMass(1).setFriction(0.8), b);
  for (let i = 0; i < 60; i++) w.step();
  const x = b.translation().x, pass = holds ? Math.abs(x) < 0.02 : x > 0.1;
  ok &&= pass; console.log(`Rapier ${VERSION} ${deg} deg slope: slid ${x.toFixed(3)} ${pass ? 'ok' : 'WRONG'}`);
}
process.exit(ok ? 0 : 1);
