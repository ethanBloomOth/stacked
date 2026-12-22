// Plays one run and prints the last few placements before it ended.
import { R } from './rapier';
import { StackSim } from '../../src/sim/world';
import { play, type Skill } from './bots';
import { rotate } from '../../src/sim/pieces';
const [skill, seed] = [process.argv[2] as Skill, Number(process.argv[3])];
const sim = new StackSim(R, seed * 7717), log: string[] = []; let peak = 0;
play(sim, skill, seed, () => {
  peak = Math.max(peak, sim.balance.raw);
  for (const e of sim.drain()) {
    if (e.type === 'land') { const p = e.piece; log.push(`${sim.time.toFixed(1)}s #${p.id} ${p.kind}/${p.spec.poseNames[p.pose]} x ${p.pos.x.toFixed(2)} y ${p.pos.y.toFixed(2)}`); peak = 0; }
    else if (e.type === 'settle') log[log.length - 1] += ` | settled x ${e.piece.pos.x.toFixed(2)} tilt ${(Math.asin(Math.max(-1, Math.min(1, rotate(e.piece.rot, e.piece.kind === 'tampon' && e.piece.pose === 1 ? [0, 1, 0] : [1, 0, 0])[e.piece.kind === 'tampon' && e.piece.pose === 1 ? 0 : 1]))) * 57.3).toFixed(1)} peak ${peak.toFixed(2)} spare ${sim.balance.spare.toFixed(1)}`;
    else if (!['drop', 'rotate', 'height'].includes(e.type)) log.push(`   ${sim.time.toFixed(1)}s ** ${e.type} ${'level' in e ? e.level : ''}${'strikes' in e ? e.strikes : ''}${'reason' in e ? e.reason : ''}`);
  }
});
console.log(`== ${skill} seed ${seed}: ${sim.scoreCm} cm, ${sim.pieces.length} pieces`); console.log(log.slice(-14).join('\n'));
