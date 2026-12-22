// Drops pad, column, column and prints how each column leans while it lands.
import { R } from './rapier';
import { StackSim } from '../../src/sim/world';
import { rotate } from '../../src/sim/pieces';
import { toGame } from '../../src/sim/frame';
const phys = JSON.parse(process.argv[2] ?? '{}');
for (const seed of [1, 2, 3, 4, 5, 6]) {
  const sim = new StackSim(R, seed, { sleepAfter: 999, ...phys }); let r = seed * 7919; const rnd = () => ((r = (r * 48271) % 2147483647) / 2147483647 - 0.5) * 2;
  const out: string[] = [];
  for (const [k, x, pose] of [['pad', 0, 0], ['tampon', -0.5, 1], ['tampon', 0.5, 1]] as const) {
    let g = 0; while (!sim.canDrop && g++ < 400) sim.step();
    Object.assign(sim.held!, { kind: k, pose }); sim.held!.rot = (sim as any).orient(sim.held); sim.moveTo(x + rnd() * 0.05); sim.drop();
    let wx = 0, wz = 0, wy = 0;
    for (let i = 0; i < 160; i++) { sim.step(); const p = sim.pieces.at(-1)!, w = toGame(p.body.angvel()); if (p.landed && !p.lost) { wx = Math.abs(w.x) > Math.abs(wx) ? w.x : wx; wy = Math.abs(w.y) > Math.abs(wy) ? w.y : wy; wz = Math.abs(w.z) > Math.abs(wz) ? w.z : wz; } }
    const p = sim.pieces.at(-1)!, u = rotate(p.rot, [0, 1, 0]);
    out.push(`${k} spin x ${wx.toFixed(2)} y ${wy.toFixed(2)} z ${wz.toFixed(2)} up ${u.map((v) => v.toFixed(2)).join(' ')}`);
  }
  console.log(seed, out.join(' | ')); sim.free();
}
