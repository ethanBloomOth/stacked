// Builds fixed stacks and measures the ways tall rigid stacks usually go wrong.
import { createHash } from 'node:crypto';
import { R } from './rapier';
import { StackSim } from '../../src/sim/world';
import { PHYS } from '../../src/sim/params';
import type { Kind } from '../../src/sim/pieces';

export type Step = [Kind, number, number];
export function build(plan: Step[], phys: Partial<typeof PHYS> = {}, holdSec = 10) {
  const sim = new StackSim(R, 7, phys);
  const hash = createHash('sha256');
  let worstStep = 0, stepMs = 0, steps = 0;
  const run = (sec: number) => { for (let i = 0; i < sec * sim.P.hz; i++) { const t = performance.now(); sim.step(); const d = performance.now() - t; stepMs += d; steps++; if (steps > 200) worstStep = Math.max(worstStep, d); } };
  for (const [kind, x, pose] of plan) {
    let guard = 0;
    while (!sim.canDrop && !sim.over && guard++ < 4 * sim.P.hz) run(1 / sim.P.hz);
    if (sim.over || !sim.held) break;
    Object.assign(sim.held, { kind, pose, yaw: 0 });
    sim.held.rot = (sim as unknown as { orient(d: unknown): never }).orient(sim.held);
    sim.moveTo(x); sim.drop(); run(0.02);
  }
  run(2);
  const at = sim.pieces.map((p) => ({ ...p.pos })), top0 = sim.balance.supportedTop;
  let sleepAt = -1, vmax = 0;
  const t0 = sim.time;
  for (let i = 0; i < holdSec * sim.P.hz; i++) { run(1 / sim.P.hz); if (sim.asleep && sleepAt < 0) sleepAt = sim.time - t0; for (const p of sim.pieces) if (!p.body.isSleeping()) { const v = p.body.linvel(); vmax = Math.max(vmax, Math.hypot(v.x, v.y)); } }
  let drift = 0;
  sim.pieces.forEach((p, i) => { drift = Math.max(drift, Math.hypot(p.pos.x - at[i]!.x, p.pos.y - at[i]!.y)); hash.update(new Float64Array([p.pos.x, p.pos.y, p.rot.z, p.rot.w])); });
  const out = { n: sim.pieces.length, dyn: sim.pieces.every((p) => p.body.isDynamic()), joints: sim.world.impulseJoints.len(), topCm: +(sim.balance.supportedTop * 10).toFixed(2), sinkMm: +((top0 - sim.balance.supportedTop) * 100).toFixed(3), driftMm: +(drift * 100).toFixed(3), vmaxAfter: +vmax.toExponential(1), sleepAt: +sleepAt.toFixed(2), danger: +sim.balance.raw.toFixed(2), spare: +sim.balance.spare.toFixed(1), strikes: sim.strikes, over: sim.over, msAvg: +(stepMs / steps).toFixed(3), msMax: +worstStep.toFixed(2), hash: hash.digest('hex').slice(0, 10) };
  sim.free();
  return out;
}
const pads = (n: number): Step[] => Array.from({ length: n }, (_, i) => ['pad', 0.04 * Math.sin(i * 2.4), 0]);
const wingPads = (n: number): Step[] => Array.from({ length: n }, (_, i) => ['pad', 0.04 * Math.sin(i * 2.4), 1]);
const mixed = (n: number): Step[] => Array.from({ length: n }, (_, i) => (i % 5 === 3 ? ['liner', 0.05, 0] : i % 5 === 4 ? ['tampon', 0.05, 2] : ['pad', 0.05 * Math.sin(i), i % 3 ? 0 : 1]));
const tables = (n: number): Step[] => Array.from({ length: n }, (_, i) => (i % 4 === 0 || i % 4 === 3 ? ['pad', 0, 0] : ['tampon', i % 4 === 1 ? -0.55 : 0.55, 1]));
if (process.argv[1]?.endsWith('stack.ts')) {
  const which = process.argv[2] ?? 'all';
  const plans: Record<string, Step[]> = { pads20: pads(20), pads50: pads(50), wings20: wingPads(20), mixed20: mixed(20), mixed50: mixed(50), tables20: tables(20), tables50: tables(50) };
  for (const [name, plan] of Object.entries(plans)) if (which === 'all' || name.startsWith(which)) console.log(name.padEnd(9), JSON.stringify(build(plan)));
}
