// Stand-in players. They only use what a person can see: the stack, the piece in hand, the next piece. The meter they never look at and they never stop, unless they are told to `heed` it.
import type { StackSim } from '../../src/sim/world';
import { RULES } from '../../src/sim/params';
import { rotate } from '../../src/sim/pieces';
export type Skill = 'first' | 'learning' | 'expert';
/** 'long' lays every pad lengthwise. 'both' lays them as they are dealt, wings-out ones too, and turns a liner to match the pad it goes on. */
export type Lay = 'long' | 'both';
export const rngOf = (seed: number) => { let r = (seed * 48271) % 2147483647 || 1; const u = () => (r = (r * 48271) % 2147483647) / 2147483647; return { u, g: () => Math.sqrt(-2 * Math.log(u() + 1e-9)) * Math.cos(6.2832 * u()) }; };
const NOISE: Record<Skill, number> = { first: 0.14, learning: 0.08, expert: 0.035 };   // aiming error, world units (1 = 10 cm)
const THINK: Record<Skill, number> = { first: 0.9, learning: 0.7, expert: 0.6 };    // seconds between seeing and dropping

const PUSH = 0.8;                     // game.ts: the speed a piece is let go with
/**
 * Lets go the way the game does. The fall begins in the hand and the simulation takes it over `air` seconds later, part way down, already moving, and
 * at no particular point between two ticks. A bare sim.drop() starts every fall at one height on a tick, so every landing is the same landing, and a
 * fault that depends on where in a tick the touch falls never shows. Keep this in step with join() in game.ts.
 */
export function letGo(sim: StackSim, air: number): boolean {
  const h = sim.held;
  if (!h || !sim.canDrop) return false;
  h.y -= Math.min(PUSH * air - (sim.P.gravity / 2) * air * air, Math.max(0, h.y - h.ghostY - 0.03));
  return sim.drop(PUSH - sim.P.gravity * air);
}
/** How long a fall has been in the hand by then: what is left of a tick plus one frame, 8 ms on a fast phone to 58 ms on a frame that stumbled. */
export const airOf = (rnd: { u(): number }): number => 0.008 + 0.05 * rnd.u();
/** Its own dice, so how a piece is let go never changes where a bot aims. */
export const handOf = (seed: number) => rngOf(seed * 131 + 17);

export interface Choice { x: number; pose: number }
export function choose(sim: StackSim, skill: Skill, rnd: { u(): number; g(): number }, lay: Lay = 'long'): Choice {
  const c = aim(sim, skill, rnd), h = sim.held!;
  if (lay === 'long' || h.kind === 'tampon') return c;
  const under = sim.pieces.filter((p) => p.supported && !p.lost).sort((a, b) => b.top - a.top)[0];
  if (under?.kind === 'tampon' && under.pose === 1) return c;       // columns want the long side
  if (h.kind === 'pad') return { x: c.x, pose: h.pose };
  return under?.kind === 'pad' ? { x: under.pos.x + rnd.g() * NOISE[skill], pose: under.pose } : c;
}
function aim(sim: StackSim, skill: Skill, rnd: { u(): number; g(): number }): Choice {
  const h = sim.held!, top = sim.balance.supportedTop;
  const live = sim.pieces.filter((p) => p.supported && !p.lost);
  const up = live.filter((p) => p.kind === 'tampon' && Math.abs(rotate(p.rot, [0, 1, 0])[1]) > 0.97 && p.top > top - 0.04);
  const deck = live.filter((p) => p.kind !== 'tampon').sort((a, b) => b.top - a.top)[0];
  const cx = deck ? deck.pos.x : 0;
  const m = live.reduce((s, p) => s + p.spec.mass, 0) || 1, com = live.reduce((s, p) => s + p.spec.mass * p.pos.x, 0) / m;
  const err = rnd.g() * NOISE[skill];
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  if (skill === 'first') {
    // Aims at the middle of whatever is on top, turns things over mostly to see what happens.
    if (h.kind === 'tampon') { const q = rnd.u(); return { x: cx + err, pose: q < 0.5 ? h.pose : q < 0.75 ? 1 : 2 }; }
    if (up.length) return { x: up.reduce((s, p) => s + p.pos.x, 0) / up.length + err, pose: h.pose };
    return { x: cx * 0.8 + err, pose: h.pose };
  }
  const tilt = deck ? Math.abs(Math.asin(clamp(rotate(deck.rot, [1, 0, 0])[1], -1, 1))) * 57.3 : 0;
  // A deck lying across a tampon only has that tampon's width under it, and anyone who has played twice can see it.
  const narrow = !!deck && live.some((p) => p.kind === 'tampon' && p.top < deck.top && p.top > deck.top - 0.9 && Math.abs(rotate(p.rot, [0, 1, 0])[1]) < 0.5);
  const wide = narrow ? 0.27 : 0.47;
  if (h.kind === 'tampon') {
    const level = tilt < (skill === 'expert' ? 2.5 : 5), on = (x: number) => clamp(x, cx - 0.6, cx + 0.6);
    if (up.length === 1) return { x: on(up[0]!.pos.x + (up[0]!.pos.x > cx ? -2 : 2) * wide) + err, pose: 1 };
    if (up.length >= 2) return { x: up.reduce((s, p) => s + p.pos.x, 0) / up.length + err, pose: 1 };
    if (level && sim.next.kind === 'tampon' && (skill === 'expert' || rnd.u() < 0.7)) return { x: on(cx + (com > cx ? -wide : wide)) + err, pose: 1 };
    return { x: cx + 0.17 + err, pose: 2 };
  }
  if (up.length) return { x: up.reduce((s, p) => s + p.pos.x, 0) / up.length + err, pose: 0 };
  return { x: clamp(-com * 0.8, cx - 0.35, cx + 0.35) + err, pose: h.kind === 'pad' ? 0 : h.pose };
}
/**
 * What there is to do about an alarm: the next pieces go flat, over the middle of whatever the leaning part stands on. No further than 4 cm from the piece on top, or they start a lean of their own.
 * Anyone can see that place, the lean points away from it. Null while there are tampons standing on top, because then there is only one place for a pad.
 */
export function counter(sim: StackSim, skill: Skill, rnd: { g(): number }): Choice | null {
  const live = sim.pieces.filter((p) => p.supported && !p.lost), top = sim.balance.supportedTop, deck = live.filter((p) => p.kind !== 'tampon').sort((a, b) => b.top - a.top)[0];
  if (!deck || live.some((p) => p.kind === 'tampon' && p.top > top - 0.04 && Math.abs(rotate(p.rot, [0, 1, 0])[1]) > 0.97)) return null;
  const foot = (sim.balance.left + sim.balance.right) / 2;
  return { x: Math.max(deck.pos.x - 0.4, Math.min(deck.pos.x + 0.4, foot)) + rnd.g() * NOISE[skill], pose: sim.held!.kind === 'tampon' ? 2 : 0 };
}
/**
 * `pace`: how many times as long she thinks. A real first-timer is slower than ours. `heed`: from this second of the run on she minds the meter. When it swells she lets the pile go
 * quiet, for `wait` seconds at most, 3 unless told otherwise, and then sets pieces against the lean until the meter has come well down. `hold`: from this second on she lets go of nothing more.
 */
export interface Style { pace?: number; heed?: number; wait?: number; hold?: number }
const EASY = 0.39;                    // of the meter, for a pile at rest: about 2.7 degrees to spare
/** Plays one whole run and returns when it ends (or at the cap). */
export function play(sim: StackSim, skill: Skill, seed: number, onTick?: () => void, maxPieces = 160, lay: Lay = 'long', { pace = 1, heed = Infinity, wait: most = 3, hold = Infinity }: Style = {}): void {
  const rnd = rngOf(seed), hand = handOf(seed), hz = sim.P.hz, think = THINK[skill] * hz * pace;
  let wait = think, scared = false, still = 0, held = 0;
  while (!sim.over && sim.pieces.length < maxPieces && sim.time < 900 * pace) {
    if (sim.time >= heed) {
      still = sim.stir < 0.05 ? still + 1 : 0;
      if (sim.balance.danger > RULES.alarmOn) scared = true; else if (still > 0.1 * hz && sim.balance.danger < EASY) scared = false;
    }
    if (sim.canDrop && sim.time < hold && --wait <= 0 && !(scared && still < 0.4 * hz && ++held < most * hz)) {
      let c = choose(sim, skill, rnd, lay); if (scared) c = counter(sim, skill, rnd) ?? c;
      for (let g = 0; sim.held!.pose !== c.pose && g < 4; g++) sim.rotateHeld();
      sim.moveTo(c.x); letGo(sim, airOf(hand)); wait = think * (0.7 + 0.6 * rnd.u()); held = 0;
    }
    sim.step(); onTick?.();
  }
  for (let i = 0; i < hz * 2; i++) sim.step();
}
