// How tall can a careful player build tables of columns? Median and spread over seeds, with small aiming error.
import { R } from './rapier';
import { StackSim } from '../../src/sim/world';
import { SPECS, DIM, pad, tampon, rotate } from '../../src/sim/pieces';
import { RULES, type PHYS } from '../../src/sim/params';
import { airOf, handOf, letGo } from './bots';
const c = JSON.parse(process.argv[2] ?? '{}') as { base?: number; hover?: number; tm?: number; pm?: number; spread?: number; jitter?: number; double?: boolean; phys?: Partial<typeof PHYS> };
Object.assign(SPECS.tampon, tampon({ ...DIM.tampon, plungerRadius: c.base ?? DIM.tampon.plungerRadius })); Object.assign(SPECS.pad, pad());
if (c.tm) SPECS.tampon.mass = c.tm; if (c.hover) RULES.hover = c.hover;
RULES.strikes = 99;
const n: number[] = [], cm: number[] = []; let ms = 0, st = 0;
for (let seed = 1; seed <= 8; seed++) {
  const sim = new StackSim(R, seed, c.phys ?? {}), hand = handOf(seed); let r = seed * 7919; const rnd = () => ((r = (r * 48271) % 2147483647) / 2147483647 - 0.5) * 2, j = c.jitter ?? 0.05, s = c.spread ?? 0.5;
  let i = 0, dead = false;
  for (; i < 70 && !dead && !sim.over; i++) {
    let g = 0; while (!sim.canDrop && !sim.over && g++ < 400) sim.step();
    if (!sim.held) break;
    const k = c.double === false ? i % 3 : i % 4, isPad = k === 0 || k === 3;
    Object.assign(sim.held, { kind: isPad ? 'pad' : 'tampon', pose: isPad ? 0 : 1 }); sim.held.rot = (sim as any).orient(sim.held);
    sim.moveTo((isPad ? 0 : k === 1 ? -s : s) + rnd() * j); letGo(sim, airOf(hand));
    for (let q = 0; q < 110; q++) { const t = performance.now(); sim.step(); ms += performance.now() - t; st++; if (sim.pieces.some((p) => p.lost || (p.landed && p.kind === 'tampon' && Math.abs(rotate(p.rot, [0, 1, 0])[1]) < 0.9))) { dead = true; break; } }
  }
  n.push(i); cm.push(Math.round(sim.heightCm)); sim.free();
}
n.sort((a, b) => a - b); cm.sort((a, b) => a - b);
console.log((process.argv[2] ?? '{}').padEnd(78), 'pieces', n.join(' '), '| cm', cm.join(' '), `| ${(ms / st).toFixed(2)}ms`);
