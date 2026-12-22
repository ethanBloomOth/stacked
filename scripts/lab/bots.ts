// Stand-in players. They only use what a person can see: the stack, the piece in hand, the next piece, the lean.
import type { StackSim } from '../../src/sim/world';
import { rotate } from '../../src/sim/pieces';
export type Skill = 'first' | 'learning' | 'expert';
export const rngOf = (seed: number) => { let r = (seed * 48271) % 2147483647 || 1; const u = () => (r = (r * 48271) % 2147483647) / 2147483647; return { u, g: () => Math.sqrt(-2 * Math.log(u() + 1e-9)) * Math.cos(6.2832 * u()) }; };
const NOISE: Record<Skill, number> = { first: 0.2, learning: 0.1, expert: 0.04 };   // aiming error, world units (1 = 10 cm)
const THINK: Record<Skill, number> = { first: 0.9, learning: 0.7, expert: 0.6 };    // seconds between seeing and dropping

export interface Choice { x: number; pose: number }
export function choose(sim: StackSim, skill: Skill, rnd: { u(): number; g(): number }): Choice {
  const h = sim.held!, top = sim.balance.supportedTop;
  const live = sim.pieces.filter((p) => p.supported && !p.lost);
  const up = live.filter((p) => p.kind === 'tampon' && Math.abs(rotate(p.rot, [0, 1, 0])[1]) > 0.97 && p.top > top - 0.12);
  const deck = live.filter((p) => p.kind !== 'tampon').sort((a, b) => b.top - a.top)[0];
  const cx = deck ? deck.pos.x : 0;
  const m = live.reduce((s, p) => s + p.spec.mass, 0) || 1, com = live.reduce((s, p) => s + p.spec.mass * p.pos.x, 0) / m;
  const err = rnd.g() * NOISE[skill];
  if (h.kind === 'tampon') {
    if (skill === 'first') { const q = rnd.u(); return { x: cx + err * 1.3, pose: q < 0.45 ? h.pose : q < 0.72 ? 1 : 2 }; }
    const pairComing = sim.next.kind === 'tampon', stands = skill === 'expert' ? 1 : 0.6;
    if (up.length === 1) { const s = up[0]!.pos.x > cx ? -1 : 1; return { x: cx + s * 0.5 + err, pose: 1 }; }
    if (up.length >= 2) return { x: up.reduce((s, p) => s + p.pos.x, 0) / up.length + err, pose: 1 };
    if (pairComing && rnd.u() < stands) return { x: cx + (com > cx ? -0.5 : 0.5) + err, pose: 1 };
    return { x: cx - (com - cx) * 0.5 + err, pose: 2 };
  }
  if (up.length >= 2) return { x: up.reduce((s, p) => s + p.pos.x, 0) / up.length + err * 0.8, pose: 0 };
  if (up.length === 1) return { x: up[0]!.pos.x + err * 0.5, pose: 0 };
  if (skill === 'first') return { x: cx * 0.8 + err, pose: rnd.u() < 0.2 ? 1 - h.pose : h.pose };
  return { x: Math.max(-0.5, Math.min(0.5, cx * 0.6 - com * 0.5)) + err, pose: h.kind === 'pad' ? 0 : h.pose };
}
/** Plays one whole run and returns when it ends (or at the cap). */
export function play(sim: StackSim, skill: Skill, seed: number, onTick?: () => void, maxPieces = 160): void {
  const rnd = rngOf(seed), hz = sim.P.hz;
  let wait = THINK[skill] * hz;
  while (!sim.over && sim.pieces.length < maxPieces && sim.time < 900) {
    if (sim.canDrop && --wait <= 0) {
      const c = choose(sim, skill, rnd);
      for (let g = 0; sim.held!.pose !== c.pose && g < 4; g++) sim.rotateHeld();
      sim.moveTo(c.x); sim.drop(); wait = THINK[skill] * hz * (0.7 + 0.6 * rnd.u());
    }
    sim.step(); onTick?.();
  }
  for (let i = 0; i < hz * 2; i++) sim.step();
}
