// Do the wings really help? Shove the top pad sideways, with wings and with them cut off. Nothing else differs.
// Result is the steady push it survives, as a fraction of its own weight. -1 means it falls with no push at all.
import { R } from './rapier';
import { StackSim } from '../../src/sim/world';
import { SPECS, pad } from '../../src/sim/pieces';
const full = pad(), bare = { ...pad(), parts: pad().parts.filter((p) => !p.wing) };
function holds(spec: typeof full, off: number, push: number, below: number): boolean {
  Object.assign(SPECS.pad, spec);
  const sim = new StackSim(R, 5);
  for (const [x, pose] of [[0, below], [0, below], [off, 1]] as const) { while (!sim.canDrop) sim.step(); Object.assign(sim.held!, { kind: 'pad', pose, yaw: 0 }); sim.held!.rot = (sim as any).orient(sim.held); sim.moveTo(x); sim.drop(); }
  for (let i = 0; i < 150; i++) sim.step();
  const top = sim.pieces[2]!, under = sim.pieces[1]!;
  const on = () => !top.lost && top.pos.y - under.pos.y > 0.045;
  if (!on()) { sim.free(); return false; }
  const x0 = top.pos.x - under.pos.x;
  for (let i = 0; i < 200; i++) { sim.asleep = false; for (const p of sim.pieces) p.body.wakeUp(); top.body.resetForces(true); top.body.addForce({ x: push * top.spec.mass * 18 * Math.min(1, i / 60), y: 0, z: 0 }, true); sim.step(); }
  const ok = on() && Math.abs(top.pos.x - under.pos.x - x0) < 0.08;
  sim.free(); return ok;
}
const limit = (spec: typeof full, off: number, below: number) => { let lo = 0, hi = 3; if (!holds(spec, off, 0, below)) return -1; for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2; if (holds(spec, off, m, below)) lo = m; else hi = m; } return lo; };
for (const [name, below] of [['on a pad laid the same way', 1], ['on a pad laid long', 0]] as const) {
  console.log(name);
  for (const off of [0, 0.15, 0.3, 0.45, 0.6]) console.log(`  offset ${(off * 10).toFixed(1).padStart(4)} cm   with wings ${limit(full, off, below).toFixed(2).padStart(5)}   cut off ${limit(bare, off, below).toFixed(2).padStart(5)}`);
}
