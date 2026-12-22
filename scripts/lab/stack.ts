// Builds fixed stacks and measures the ways tall rigid stacks usually go wrong.
import { createHash } from 'node:crypto';
import { R } from './rapier';
import { StackSim } from '../../src/sim/world';
import { PHYS } from '../../src/sim/params';
import { partsOf, rotate, type Kind } from '../../src/sim/pieces';
import { toGame } from '../../src/sim/frame';
import { airOf, choose, handOf, letGo, rngOf, type Skill } from './bots';

export type Step = [kind: Kind, x: number, pose: number, yaw?: number];   // x in world units, yaw in degrees
/** The same plan as a person would play it: every drop off by up to `off` world units, every flat piece turned by up to 3 degrees. */
export function aimed(plan: Step[], seed: number, off: number): Step[] {
  let r = (seed * 7919 * 48271) % 2147483647 || 1;
  const u = (): number => ((r = (r * 48271) % 2147483647) / 2147483647 - 0.5) * 2;
  return plan.map(([kind, x, pose]) => { const dx = u() * off, yaw = u() * 3; return [kind, x + dx, pose, kind === 'tampon' && pose ? 0 : yaw]; });
}
/** Deepest true overlap in mm between two pieces, or a piece and the machine, by an exact shape query. The solver's own contact distance can be out of date, so it is not asked. */
export function overlap(sim: StackSim): { mm: number; who: string } {
  const owner = (sim as unknown as { owner: Map<number, number> }).owner, base = sim.world.getCollider([...owner].find(([, id]) => id === -1)![0]);
  const all = sim.pieces.filter((p) => !p.lost).flatMap((p) => p.colliders.map((c, i) => ({ id: p.id, c, name: `${p.kind} ${p.id}.${i}` })));
  let mm = 0, who = '';
  const look = (a: (typeof all)[0], c: typeof base, name: string): void => { const d = -(a.c.contactCollider(c, 0)?.distance ?? 0) * 100; if (d > mm) { mm = d; who = `${a.name} in ${name}`; } };
  all.forEach((a, i) => { look(a, base, 'the machine'); for (const b of all.slice(i + 1)) if (b.id !== a.id) look(a, b.c, b.name); });
  return { mm, who };
}
/**
 * Points where two pieces are touching but the engine is not holding them. It keeps the gap it last measured until a pair has moved 0.05 of lengthUnit, and
 * solves only gaps under the prediction distance, so an end that was measured just out of reach can come to rest with nothing under it. It looks level,
 * and it throws whatever lands there. The gap now is worked out from the engine's own two points and where the pieces are, not from the gap it stored.
 */
export function blind(sim: StackSim): { points: number; who: string } {
  const at = (p: StackSim['pieces'][0], i: number, v: { x: number; y: number; z: number }): number[] => {
    const part = partsOf(p.spec, p.pose)[i]!, w = rotate(p.rot, rotate(part.rot, [v.x, v.y, v.z])), c = rotate(p.rot, part.pos);
    return [w[0] + c[0] + p.pos.x, w[1] + c[1] + p.pos.y, w[2] + c[2] + p.pos.z];
  };
  const live = sim.pieces.filter((p) => p.landed && !p.lost && !p.loose), reach = sim.P.prediction;
  let points = 0, who = '';
  for (const a of live) for (const b of live) if (b.id < a.id && Math.abs(a.pos.y - b.pos.y) < 1.2) a.colliders.forEach((ca, i) => b.colliders.forEach((cb, j) => sim.world.contactPair(ca, cb, (m, flipped) => {
    const n = toGame(m.normal());
    for (let q = 0; q < m.numContacts(); q++) {
      if (m.contactDist(q) < reach) continue;
      const one = m.localContactPoint1(q), two = m.localContactPoint2(q);
      if (!one || !two) continue;
      const u = flipped ? at(b, j, one) : at(a, i, one), v = flipped ? at(a, i, two) : at(b, j, two);
      if ((v[0]! - u[0]!) * n.x + (v[1]! - u[1]!) * n.y + (v[2]! - u[2]!) * n.z < 0.0002) { points++; who ||= `${a.kind} ${a.id}.${i} on ${b.kind} ${b.id}.${j}`; }
    }
  })));
  return { points, who };
}
/**
 * pace: 'settled' waits for each verdict, 'doze' lets the stack fall asleep before every drop, 'rush' drops the instant the game allows it.
 * hand: a seed lets every piece go as the game does, each at its own moment of the fall. 0 is a bare drop, the same every time.
 * restSec: how long the stack has to come to rest after the last piece, before the hold is measured.
 */
export function build(plan: Step[], phys: Partial<typeof PHYS> = {}, holdSec = 6, pace: 'settled' | 'doze' | 'rush' = 'settled', hand = 0, restSec = 2) {
  const air = handOf(hand); let unheld = 0, unheldWho = '';
  const look = (): void => { const b = blind(sim); unheld += b.points; unheldWho ||= b.who; };
  const sim = new StackSim(R, 7, phys);
  const hash = createHash('sha256');
  let worstStep = 0, stepMs = 0, steps = 0;
  const run = (sec: number) => { for (let i = 0; i < sec * sim.P.hz; i++) { const t = performance.now(); sim.step(); const d = performance.now() - t; stepMs += d; steps++; if (steps > 200) worstStep = Math.max(worstStep, d); } };
  for (const [kind, x, pose, yaw = 0] of plan) {
    let guard = 0;
    while (!(sim.canDrop && (pace === 'rush' || (pace === 'settled' ? sim.settled : sim.asleep || !sim.pieces.length))) && !sim.over && guard++ < 4 * sim.P.hz) run(1 / sim.P.hz);
    if (sim.over || !sim.held) break;
    look();
    Object.assign(sim.held, { kind, pose, yaw });
    sim.held.rot = (sim as unknown as { orient(d: unknown): never }).orient(sim.held);
    sim.moveTo(x); if (hand) letGo(sim, airOf(air)); else sim.drop(); run(0.02);
  }
  run(restSec); look();
  const at = sim.pieces.map((p) => ({ ...p.pos })), top0 = sim.balance.supportedTop;
  let sleepAt = -1, vmax = 0;
  const t0 = sim.time;
  for (let i = 0; i < holdSec * sim.P.hz; i++) { run(1 / sim.P.hz); if (sim.asleep && sleepAt < 0) sleepAt = sim.time - t0; for (const p of sim.pieces) if (!p.body.isSleeping()) { const v = toGame(p.body.linvel()); vmax = Math.max(vmax, Math.hypot(v.x, v.y)); } }
  let drift = 0;
  sim.pieces.forEach((p, i) => { drift = Math.max(drift, Math.hypot(p.pos.x - at[i]!.x, p.pos.y - at[i]!.y)); hash.update(new Float64Array([p.pos.x, p.pos.y, p.rot.z, p.rot.w])); });
  const deep = overlap(sim), columns = sim.pieces.filter((p) => p.kind === 'tampon' && p.pose === 1);
  const stands = sim.pieces.length === plan.length && !sim.pieces.some((p) => p.lost) && columns.every((p) => Math.abs(rotate(p.rot, [0, 1, 0])[1]) > 0.995);
  const out = { holdSec, n: sim.pieces.length, stands, dyn: sim.pieces.every((p) => p.body.isDynamic()), joints: sim.world.impulseJoints.len(), topCm: +(sim.balance.supportedTop * 10).toFixed(2), sinkMm: +((top0 - sim.balance.supportedTop) * 100).toFixed(3), driftMm: +(drift * 100).toFixed(3), overlapMm: +deep.mm.toFixed(2), overlapWho: deep.who, unheld, unheldWho, vmaxAfter: +vmax.toExponential(1), sleepAt: +sleepAt.toFixed(2), danger: +sim.balance.raw.toFixed(2), spare: +sim.balance.spare.toFixed(1), strikes: sim.strikes, over: sim.over, msAvg: +(stepMs / steps).toFixed(3), msMax: +worstStep.toFixed(2), hash: hash.digest('hex').slice(0, 10) };
  sim.free();
  return out;
}
/**
 * How much of a stack's movement is the depth lock's doing? A bot plays to n pieces, then hands off for sec seconds with sleep off, twice
 * from the same state: as played, and with depth let go. A stack may settle, sway or go over for its own reasons, but both must do the same.
 */
export function lockShare(seed: number, skill: Skill = 'learning', n = 50, sec = 20, phys: Partial<typeof PHYS> = {}): { locked: number; free: number; lost: number; freeLost: number; short: boolean } {
  const go = (free: boolean): { mm: number; lost: number; short: boolean } => {
    const sim = new StackSim(R, seed * 7717, phys), rnd = rngOf(seed), hand = handOf(seed), hz = sim.P.hz; let wait = 0.6 * hz;
    while (!sim.over && sim.pieces.length < n) {
      if (sim.canDrop && --wait <= 0) { const c = choose(sim, skill, rnd); for (let g = 0; sim.held!.pose !== c.pose && g < 4; g++) sim.rotateHeld(); sim.moveTo(c.x); letGo(sim, airOf(hand)); wait = 0.6 * hz * (0.7 + 0.6 * rnd.u()); }
      sim.step();
    }
    for (let i = 0; i < 2 * hz; i++) sim.step();
    if (free) for (const p of sim.pieces) if (!p.loose) p.body.setEnabledTranslations(true, true, true, true);
    const at = sim.pieces.map((p) => p.pos), lost = sim.pieces.filter((p) => p.lost).length;
    for (let i = 0; i < sec * hz; i++) { if (sim.asleep) { sim.asleep = false; for (const p of sim.pieces) p.body.wakeUp(); } sim.step(); }
    const out = { mm: Math.max(0, ...sim.pieces.map((p, i) => (p.lost ? 0 : Math.hypot(p.pos.x - at[i]!.x, p.pos.y - at[i]!.y) * 100))), lost: sim.pieces.filter((p) => p.lost).length - lost, short: sim.pieces.length < n };
    sim.free(); return out;
  };
  const a = go(false), b = go(true);
  return { locked: a.mm, free: b.mm, lost: a.lost, freeLost: b.lost, short: a.short };
}
const each = (f: (i: number) => Step) => (n: number): Step[] => Array.from({ length: n }, (_, i) => f(i));
export const plans: Record<string, (n: number) => Step[]> = {
  pads: each((i) => ['pad', 0.04 * Math.sin(i * 2.4), 0]),
  wings: each((i) => ['pad', 0.04 * Math.sin(i * 2.4), 1]),
  cross: each((i) => ['pad', 0.04 * Math.sin(i * 2.4), i % 2]),
  mixed: each((i) => (i % 5 === 3 ? ['liner', 0.05, 0] : i % 5 === 4 ? ['tampon', 0.05, 2] : ['pad', 0.05 * Math.sin(i), i % 3 ? 0 : 1])),
  tables: each((i) => (i % 4 === 0 || i % 4 === 3 ? ['pad', 0, 0] : ['tampon', i % 4 === 1 ? -0.55 : 0.55, 1])),
};
