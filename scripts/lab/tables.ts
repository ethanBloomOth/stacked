// Where does a tower of column tables fail? Prints the first tilt over 5 degrees and what caused it.
import { R } from './rapier';
import { StackSim } from '../../src/sim/world';
import { rotate } from '../../src/sim/pieces';
import type { PHYS } from '../../src/sim/params';
import { airOf, handOf, letGo } from './bots';
const phys = JSON.parse(process.argv[2] ?? '{}') as Partial<typeof PHYS>, spread = Number(process.argv[3] ?? 0.55), jitter = Number(process.argv[4] ?? 0), verbose = process.argv[5] === 'v';
const res: string[] = [];
for (let seed = 1; seed <= (verbose ? 1 : 8); seed++) {
  const sim = new StackSim(R, seed, phys), hand = handOf(seed); let r = seed * 7919; const rnd = () => ((r = (r * 48271) % 2147483647) / 2147483647 - 0.5) * 2;
  let first = '';
  for (let i = 0; i < 40 && !sim.over && !first; i++) {
    let g = 0; while (!sim.canDrop && !sim.over && g++ < 500) sim.step();
    if (!sim.held) break;
    const pad = i % 4 === 0 || i % 4 === 3;
    Object.assign(sim.held, { kind: pad ? 'pad' : 'tampon', pose: pad ? 0 : 1, yaw: 0 }); sim.held.rot = (sim as any).orient(sim.held);
    sim.moveTo((pad ? 0 : i % 4 === 1 ? -spread : spread) + rnd() * jitter); letGo(sim, airOf(hand));
    for (let k = 0; k < 150; k++) { sim.step(); for (const p of sim.pieces) if (p.landed && !p.lost && p.kind === 'tampon') { const t = Math.acos(Math.min(1, Math.abs(rotate(p.rot, [0, 1, 0])[1]))) * 57.3; if (t > 5 && !first) first = `drop ${i} (${pad ? 'pad' : 'tampon'}) tips tampon ${p.id} ${((k) / 120).toFixed(2)}s in`; } 
      if (verbose && k % 25 === 24) console.log(i, k, 'tilts', sim.pieces.filter((p) => p.kind === 'tampon').map((p) => (Math.asin(rotate(p.rot, [0, 1, 0])[0]) * 57.3).toFixed(1)).join(' '), 'danger', sim.balance.raw.toFixed(2)); }
  }
  res.push(first ? first : `stands ${sim.pieces.length} pieces, ${sim.heightCm.toFixed(0)} cm`); sim.free();
}
console.log(process.argv[2] ?? '{}', 'spread', spread, 'jitter', jitter); for (const x of res) console.log('   ', x);
