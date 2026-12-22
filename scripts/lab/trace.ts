import { R } from './rapier';
import { StackSim } from '../../src/sim/world';
import type { Kind } from '../../src/sim/pieces';
import { toGame } from '../../src/sim/frame';
const sim = new StackSim(R, 7);
const plan = JSON.parse(process.argv[2]!) as Array<[Kind, number, number]>;
const f = (x: number) => x.toFixed(3);
for (const [kind, x, pose] of plan) {
  while (!sim.canDrop) sim.step();
  Object.assign(sim.held!, { kind, pose, yaw: 0 }); sim.held!.rot = (sim as any).orient(sim.held); sim.moveTo(x);
  console.log(`-- ${kind}/${pose} from y ${f(sim.held!.y)} ghost ${f(sim.held!.ghostY)}`); sim.drop();
  const p = sim.pieces.at(-1)!;
  for (let i = 0; i < 100; i++) {
    sim.step();
    if (i % 12 === 11) { const w = toGame(p.body.angvel()), v = toGame(p.body.linvel()); console.log(`  t${((i + 1) / 120).toFixed(2)} pos ${f(p.pos.x)} ${f(p.pos.y)} ${f(p.pos.z)} rot ${f(p.rot.x)} ${f(p.rot.y)} ${f(p.rot.z)} ${f(p.rot.w)} v ${f(v.x)} ${f(v.y)} w ${f(w.z)} landed ${p.landed} sup ${p.supported}`); }
    for (const e of sim.drain()) if (!['height', 'drop'].includes(e.type)) console.log('   *', e.type, 'level' in e ? e.level : '', 'strikes' in e ? e.strikes : '', 'clean' in e ? e.clean : '');
  }
}
