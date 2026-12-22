// What actually touches what in a settled column: manifolds per piece, points per manifold.
import { R } from './rapier';
import { StackSim } from '../../src/sim/world';
import type { PHYS } from '../../src/sim/params';
const sim = new StackSim(R, 7, { sleepAfter: 999, ...(JSON.parse(process.argv[2] ?? '{}') as Partial<typeof PHYS>) });
for (let i = 0; i < 12; i++) { while (!sim.canDrop) sim.step(); Object.assign(sim.held!, { kind: 'pad', pose: 0, yaw: 0 }); sim.held!.rot = (sim as any).orient(sim.held); sim.moveTo(0.04 * Math.sin(i * 2.4)); sim.drop(); sim.step(); }
for (let i = 0; i < 400; i++) sim.step();
const tally = new Map<string, number>(), name = ['core', 'end', 'end', 'wing', 'wing'];
for (const p of sim.pieces) p.colliders.forEach((c, i) => sim.world.contactPairsWith(c, (o) => {
  const q = sim.pieces.find((z) => z.colliders.some((k) => k.handle === o.handle)); if (q && q.id >= p.id) return;
  const j = q ? q.colliders.findIndex((k) => k.handle === o.handle) : -1;
  sim.world.contactPair(c, o, (m) => { const k = `${name[i]} on ${j < 0 ? 'machine' : name[j]} (gap ${q ? p.id - q.id : 0})  points ${m.numContacts()} solving ${m.numSolverContacts()}`; tally.set(k, (tally.get(k) ?? 0) + 1); });
}));
console.log([...tally].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} x ${k}`).join('\n'));
