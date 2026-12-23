// Where a planned stack first goes wrong, and what the balance reading said in the seconds before.
import { R } from './rapier';
import { StackSim } from '../../src/sim/world';
import type { Step } from './stack';
import { SPECS } from '../../src/sim/pieces';
import { toGame } from '../../src/sim/frame';
if (process.env.LM) SPECS.liner.mass = +process.env.LM; if (process.env.TM) SPECS.tampon.mass = +process.env.TM;
const swap = process.env.SWAP?.split(',') ?? [];   // SWAP=liner,pad replaces one kind with another
const [,, name = 'mixed', phys = '{}'] = process.argv;
const make: Record<string, (i: number) => Step> = {
  mixed: (i) => (i % 5 === 3 ? ['liner', 0.05, 0] : i % 5 === 4 ? ['tampon', 0.05, 2] : ['pad', 0.05 * Math.sin(i), i % 3 ? 0 : 1]),
  tables: (i) => (i % 4 === 0 || i % 4 === 3 ? ['pad', 0, 0] : ['tampon', i % 4 === 1 ? -0.55 : 0.55, 1]),
};
const sim = new StackSim(R, 7, JSON.parse(phys)), log: string[] = [];
for (let i = 0; i < 50; i++) {
  let g = 0; while (!(sim.canDrop && sim.settled) && !sim.over && g++ < 500) sim.step();
  if (!sim.held) break;
  let [kind, x, pose] = make[name]!(i);
  if (kind === swap[0]) { kind = swap[1] as never; pose = Number(swap[2] ?? 0); }
  Object.assign(sim.held, { kind, pose, yaw: 0 }); sim.held.rot = (sim as any).orient(sim.held); sim.moveTo(x); sim.drop();
  let peak = 0, tilt = 0;
  for (let k = 0; k < 110; k++) { sim.step(); peak = Math.max(peak, sim.balance.danger); if (sim.pieces.some((p) => p.lost)) break; }
  for (const p of sim.pieces) if (p.pose !== 0 || p.kind !== 'tampon') tilt = Math.max(tilt, Math.abs(toGame(p.body.angvel()).z));
  log.push(`${i} ${kind}/${pose} top ${(sim.balance.supportedTop * 10).toFixed(1)} spare ${sim.balance.spare.toFixed(1)} danger ${peak.toFixed(2)} spin ${tilt.toFixed(3)} com ${(sim.balance.comX * 10).toFixed(1)} [${(sim.balance.left * 10).toFixed(1)}, ${(sim.balance.right * 10).toFixed(1)}]`);
  if (sim.pieces.some((p) => p.lost)) { log.push(`LOST piece ${sim.pieces.find((p) => p.lost)!.id} after ${i}`); break; }
}
console.log(log.slice(-9).join('\n'));
if (process.env.HOLD) {
  let lo = Infinity, hi = -Infinity; const rows: string[] = [];
  for (let k = 1; k <= Number(process.env.HOLD) * 120; k++) {
    sim.step(); const x = sim.pieces.at(-3)!.pos.x * 100; lo = Math.min(lo, x); hi = Math.max(hi, x);
    if (k % 120 === 0) { rows.push(`${(hi - lo).toFixed(2)}`); lo = Infinity; hi = -Infinity; }
  }
  console.log('top travel, mm in each second after the last drop:', rows.join(' '), 'lost', sim.pieces.filter((p) => p.lost).length, 'asleep', sim.asleep);
}
