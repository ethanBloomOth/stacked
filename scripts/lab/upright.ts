// How far does an upright tampon tip when dropped on one pad, by position and tuning? "fell" means it went over.
import { R } from './rapier';
import { StackSim } from '../../src/sim/world';
import { SPECS, DIM, pad, tampon, rotate } from '../../src/sim/pieces';
import { RULES, type PHYS } from '../../src/sim/params';
const cfg = JSON.parse(process.argv[2] ?? '{}') as { rise?: number; base?: number; hover?: number; extra?: number; phys?: Partial<typeof PHYS> };
Object.assign(SPECS.pad, pad({ ...DIM.pad, rise: cfg.rise ?? DIM.pad.rise })); Object.assign(SPECS.tampon, tampon({ ...DIM.tampon, plungerRadius: cfg.base ?? DIM.tampon.plungerRadius }));
if (cfg.hover) RULES.hover = cfg.hover;
let line = '', ms = 0, n = 0;
for (const x of [0, 0.12, 0.25, 0.4, 0.55, 0.7, 0.9]) {
  const sim = new StackSim(R, 3, cfg.phys ?? {});
  for (const [k, px, pose] of [['pad', 0, 0], ['tampon', x, 1]] as const) { while (!sim.canDrop) sim.step(); Object.assign(sim.held!, { kind: k, pose, yaw: 0 }); sim.held!.rot = (sim as any).orient(sim.held); sim.moveTo(px); sim.drop(); if (cfg.extra && k === 'tampon') sim.pieces.at(-1)!.body.setAdditionalSolverIterations(cfg.extra); }
  let maxTilt = 0; const p = sim.pieces[1]!;
  for (let i = 0; i < 300; i++) { const t = performance.now(); sim.step(); ms += performance.now() - t; n++; maxTilt = Math.max(maxTilt, Math.acos(Math.max(-1, Math.min(1, rotate(p.rot, [0, 1, 0])[1]))) * 57.3); }
  line += (maxTilt > 45 ? ' fell' : maxTilt.toFixed(1).padStart(5));
}
console.log((process.argv[2] ?? '').padEnd(74), line, ` ${(ms / n).toFixed(3)}ms`);
