// Builds fixed stacks and measures the ways tall rigid stacks usually go wrong.
import { createHash } from 'node:crypto';
import { R } from './rapier';
import { StackSim } from '../../src/sim/world';
import { PHYS } from '../../src/sim/params';
import { SPECS, axisAngle, mul, partsOf, rotate, type Kind } from '../../src/sim/pieces';
import { toEngine, toGame, turnToEngine } from '../../src/sim/frame';
import { airOf, choose, handOf, letGo, play, rngOf, type Skill } from './bots';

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
 * A point first seen from further off, while the engine was looking ahead, is one it is already solving, so it is held.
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
    const held = new Set(Array.from({ length: m.numSolverContacts() }, (_, q) => m.solverContactDist(q)));
    for (let q = 0; q < m.numContacts(); q++) {
      if (m.contactDist(q) < reach || held.has(m.contactDist(q))) continue;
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
/**
 * Does a liner turned across stay where it is put? Two pads, a tampon, and a wings-out pad that comes to rest leaning 5 to 25 degrees, all dropped as the game does
 * it, then the liner, then two more pads on top. Counts liners that go more than `far` mm along the pad in the second before the next piece, and scenes that cost a warning.
 */
export function onSlope(n: number, far = 2, phys: Partial<typeof PHYS> = {}): { slid: number; most: number; warned: number; steepest: number } {
  const out = { slid: 0, most: 0, warned: 0, steepest: 0 };
  for (let seed = 1, done = 0; done < n; seed++) {
    const rnd = rngOf(seed * 97 + 5), hand = handOf(seed), sim = new StackSim(R, seed, phys), hz = sim.P.hz, yaw = (): number => (rnd.u() - 0.5) * 6;
    const wait = (): void => { for (let g = 0; !(sim.canDrop && sim.settled) && !sim.over && g < 8 * hz; g++) sim.step(); };
    const give = (kind: Kind, x: number, pose: number): StackSim['pieces'][0] | null => {
      wait(); if (!sim.held || !sim.canDrop) return null;
      Object.assign(sim.held, { kind, pose: 0, yaw: yaw() }); sim.held.rot = (sim as unknown as { orient(d: unknown): never }).orient(sim.held);
      for (let i = 0; i < pose; i++) sim.rotateHeld();
      sim.moveTo(x); letGo(sim, airOf(hand)); return sim.pieces.at(-1)!;
    };
    const px = (rnd.u() - 0.5) * 0.8;
    give('pad', rnd.g() * 0.05, 0); give('pad', rnd.g() * 0.05, 0); give('tampon', px, rnd.u() < 0.5 ? 2 : 0);
    const deck = give('pad', px + (rnd.u() - 0.5) * 1.6, 1); wait();
    const lean = (): number => { const u = rotate(deck!.rot, [0, 0, 1]); return Math.asin(Math.max(-1, Math.min(1, u[1]))) * 57.3; }, tilt = deck ? Math.abs(lean()) : 0;
    if (!deck || deck.lost || sim.over || tilt < 5 || tilt > 25) { sim.free(); continue; }
    done++; out.steepest = Math.max(out.steepest, tilt);
    const before = sim.strikes, a = give('liner', deck.pos.x + rnd.g() * 0.05, 1)!;
    const along = (): number => { const u = rotate(deck.rot, [0, 0, 1]); return (a.pos.x - deck.pos.x) * u[0] + (a.pos.y - deck.pos.y) * u[1]; };
    for (let g = 0; !a.landed && !a.lost && g < 2 * hz; g++) sim.step();
    for (let i = 0; i < 0.2 * hz; i++) sim.step();
    const from = along(); let mm = 0;
    for (let i = 0; i < hz; i++) { sim.step(); mm = Math.max(mm, Math.abs(along() - from) * 100); }
    if (mm > far) out.slid++; out.most = Math.max(out.most, mm);
    for (let i = 0; i < 2; i++) give('pad', deck.pos.x + rnd.g() * 0.05, 0);
    for (let i = 0; i < 4 * hz; i++) sim.step();
    if (sim.strikes > before) out.warned++;
    sim.free();
  }
  return out;
}
/**
 * The same question of whole runs, by a bot that lays pads wings-out as they are dealt and turns its liners to match. Each liner on a wings-out pad is watched along
 * that pad from a fifth of a second after it lands until the next piece does. Only a liner no other piece has touched is judged, so a knock is not a slide.
 */
export function turned(seed: number, n = 50, far = 2, phys: Partial<typeof PHYS> = {}): { laid: number; slid: number; most: number; steepest: number } {
  const sim = new StackSim(R, seed * 7717, phys), out = { laid: 0, slid: 0, most: 0, steepest: 0 };
  type P = StackSim['pieces'][0]; let a: P | null = null, deck: P | null = null, from = 0, mm = 0;
  const across = (p: P): readonly [number, number, number] => rotate(p.rot, [0, 0, 1]);
  const along = (): number => { const u = across(deck!); return (a!.pos.x - deck!.pos.x) * u[0] + (a!.pos.y - deck!.pos.y) * u[1]; };
  play(sim, 'learning', seed, () => {
    const last = sim.pieces.filter((p) => p.landed).at(-1);
    if (a && (last !== a || sim.over)) { if (!deck!.lost) { out.laid++; out.most = Math.max(out.most, mm); if (mm > far) out.slid++; } a = null; }
    if (a) { mm = Math.max(mm, Math.abs(along() - from) * 100); return; }
    if (sim.over || !last || last.kind !== 'liner' || last.pose !== 1 || last.lost || sim.tick !== last.landedAt + 24) return;
    deck = sim.pieces.find((p) => p.kind === 'pad' && p.pose === 1 && !p.lost && Math.abs(p.pos.x - last.pos.x) < 0.3 && last.pos.y - p.pos.y > 0.03 && last.pos.y - p.pos.y < 0.13) ?? null;
    if (deck) { a = last; from = along(); mm = 0; out.steepest = Math.max(out.steepest, Math.abs(Math.asin(across(deck)[1]) * 57.3)); }
  }, n, 'both');
  sim.free(); return out;
}
/** Puts a piece in the hand, waits until it may be dropped, and lets it go as the game does, `air` seconds into its fall. `high` holds it that much higher first. */
function toss(sim: StackSim, kind: Kind, x: number, pose: number, yaw: number, air: number, high = 0): StackSim['pieces'][0] {
  for (let g = 0; !(sim.canDrop && sim.settled) && g < 8 * sim.P.hz; g++) sim.step();
  Object.assign(sim.held!, { kind, pose, yaw }); sim.held!.rot = (sim as unknown as { orient(d: unknown): never }).orient(sim.held); sim.moveTo(x); sim.held!.y += high; letGo(sim, air);
  return sim.pieces.at(-1)!;
}
/** The i-th of n moments of letting go, spread evenly over one tick. The same aim must land the same way at every one. */
const moment = (sim: StackSim, i: number, n: number): number => 0.02 + i / (n * sim.P.hz);
/**
 * A tampon stood on a pad that looks level and is not quite, because there is a liner under one side of it. The same aim at n moments of letting go. One whose
 * last tick in the air ended within a millimetre of the pad was seen coming, kicked as it landed, and went over. `high` is a longer fall: over the first column of a pair.
 */
export function stood(liner: number, along: number, n: number, high = 0, phys: Partial<typeof PHYS> = {}): { fell: number; lean: number } {
  const out = { fell: 0, lean: 0 };
  for (let i = 0; i < n; i++) {
    const sim = new StackSim(R, 1, phys), rest = (): void => { for (let g = 0; g < 0.8 * sim.P.hz; g++) sim.step(); };
    for (const [kind, x] of [['pad', 0], ['pad', 0.03], ['pad', -0.02], ['liner', liner], ['pad', 0.02]] as const) { toss(sim, kind, x, 0, 1, 0.03); rest(); }
    const deck = sim.pieces.at(-1)!; out.lean = Math.abs(Math.asin(rotate(deck.rot, [1, 0, 0])[1]) * 57.3);
    const a = toss(sim, 'tampon', deck.pos.x + along, 1, 0, moment(sim, i, n), high);
    for (let g = 0; g < 3 * sim.P.hz; g++) sim.step();
    if (a.lost || Math.abs(rotate(a.rot, [0, 1, 0])[1]) < 0.98) out.fell++;
    sim.free();
  }
  return out;
}
/**
 * A pair of columns with three pads on them, leaned a degree a second and then left for three seconds. No physics can tell a machine that leans from gravity that does, so both must
 * stand and fold at the same lean: 3.3 degrees, where a load 105 mm up is past the edge of a foot 6 mm out. The engine went on holding a leaned pile up as if it
 * were level, to 9 degrees, because its pieces had not moved against each other (see watchTurn in world.ts). Also gives how many degrees the reading said this storey had to go, once it had been leaned.
 */
export function gate(deg: number, how: 'machine' | 'gravity', phys: Partial<typeof PHYS> = {}): { stands: boolean; spare: number } {
  const sim = new StackSim(R, 1, phys), hz = sim.P.hz, base = sim.world.getCollider([...(sim as unknown as { owner: Map<number, number> }).owner].find(([, id]) => id === -1)![0]).parent()!;
  const legs = ([['pad', 0, 0], ['pad', 0, 0], ['tampon', -0.5, 1], ['tampon', 0.5, 1], ['pad', 0, 0], ['pad', 0, 0], ['pad', 0, 0]] as const).map(([kind, x, pose]) => toss(sim, kind, x, pose, 0, 0.03)).filter((p) => p.kind === 'tampon');
  for (let i = 0; i < 2 * hz; i++) sim.step();
  const over = (): number => Math.max(...legs.map((p) => Math.abs(Math.asin(rotate(p.rot, [0, 1, 0])[0]) * 57.3 - (how === 'machine' ? deg : 0)))), ticks = Math.ceil(Math.abs(deg) * hz);
  if (how === 'machine') base.setBodyType(R.RigidBodyType.KinematicPositionBased, true);
  for (let i = 1; i <= ticks; i++) {
    const at = (deg * i) / ticks;
    if (how === 'machine') base.setNextKinematicRotation(turnToEngine(axisAngle('z', -at))); else sim.world.gravity = toEngine(-sim.P.gravity * Math.sin(at / 57.3), sim.P.gravity * Math.cos(at / 57.3), 0);
    sim.step();
  }
  if (how === 'machine') base.setBodyType(R.RigidBodyType.Fixed, true);
  for (let i = 0; i < 0.25 * hz; i++) sim.step();
  const spare = (sim as unknown as { fold: { spare: number } | null }).fold?.spare ?? NaN; for (let i = 0; i < 3 * hz; i++) sim.step();
  const out = { stands: over() < 1, spare }; sim.free(); return out;
}
/** A tampon pointing at the player, let go over a pad held at a lean, at n moments. How many had rolled a centimetre in three seconds, and the most that any crept in the last second and a half of them. */
export function rolls(deg: number, n: number, phys: Partial<typeof PHYS> = {}): { went: number; crept: number } {
  const out = { went: 0, crept: 0 };
  for (let i = 0; i < n; i++) {
    const sim = new StackSim(R, 1, phys), deck = toss(sim, 'pad', 0, i % 2, 0, 0.03);
    for (let g = 0; g < 60; g++) sim.step();
    deck.body.setBodyType(R.RigidBodyType.Fixed, true); deck.body.setTranslation(toEngine(0, 0.4, 0), true); deck.body.setRotation(turnToEngine(mul(axisAngle('z', deg), SPECS.pad.poses[i % 2]!)), true);
    for (let g = 0; g < 12; g++) sim.step();
    const a = toss(sim, 'tampon', 0.1, 0, 3, moment(sim, i, n)); for (let g = 0; !a.landed && g < sim.P.hz; g++) sim.step();
    const x = a.pos.x; for (let g = 0; g < 1.5 * sim.P.hz; g++) sim.step();
    const y = a.pos.x; for (let g = 0; g < 1.5 * sim.P.hz; g++) sim.step();
    if (a.lost || Math.abs(a.pos.x - x) > 0.1) out.went++; else out.crept = Math.max(out.crept, Math.abs(a.pos.x - y) * 100);
    sim.free();
  }
  return out;
}
/** All the movement and height energy in the pile, in units of mass times speed squared. A lost piece keeps what it had when it was lost. */
function energy(sim: StackSim, left: Map<number, number>): number {
  let sum = 0;
  for (const p of sim.pieces) {
    if (!p.lost) {
      const b = p.body, v = b.linvel(), w = b.angvel(), e = b.effectiveAngularInertia().elements, m = p.spec.mass;
      const turn = e[0]! * w.x * w.x + e[3]! * w.y * w.y + e[5]! * w.z * w.z + 2 * (e[1]! * w.x * w.y + e[2]! * w.x * w.z + e[4]! * w.y * w.z);
      left.set(p.id, 0.5 * m * (v.x * v.x + v.y * v.y + v.z * v.z) + 0.5 * turn - m * sim.P.gravity * toGame(b.worldCom()).y);
    }
    sum += left.get(p.id) ?? 0;
  }
  return sum;
}
/** A die that repeats: the same seed always gives the same throws. */
export const dice = (seed: number) => { let a = (seed * 2654435761) >>> 0; return (): number => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
/**
 * Drops one piece on a small laid scene, n times, somewhere within `aim` of the middle, let go as the game does. Nothing may stay inside anything (over 2 mm for
 * a quarter of a second), end up underneath what it fell on, or give back more energy than went in: a pushed-out overlap makes energy from nothing.
 * `high` is a longer fall than the hand's, in world units: a miss past the side of a tall stack.
 */
export function strike(scene: Step[], kind: Kind, pose: number, aim: number, n: number, high = 0, phys: Partial<typeof PHYS> = {}): { stuck: number; under: number; made: number; most: number; mm: number } {
  const u = dice(n), out = { stuck: 0, under: 0, made: 0, most: 0, mm: 0 }, hand = { u };
  for (let k = 0; k < n; k++) {
    const sim = new StackSim(R, 1, phys), give = (g: Step): void => { Object.assign(sim.held!, { kind: g[0], pose: g[2], yaw: g[3] ?? 0 }); sim.held!.rot = (sim as unknown as { orient(d: unknown): never }).orient(sim.held); sim.moveTo(g[1]); };
    for (const g of scene) { while (!(sim.canDrop && sim.settled)) sim.step(); give(g); sim.drop(); }
    while (!(sim.canDrop && sim.settled)) sim.step();
    for (let i = 0; i < 0.5 * sim.P.hz; i++) sim.step();
    give([kind, (u() * 2 - 1) * aim, pose, kind === 'tampon' && pose ? 0 : (u() - 0.5) * 6]);
    sim.held!.y += high; letGo(sim, airOf(hand));
    const a = sim.pieces.at(-1)!, floor = sim.pieces.slice(0, -1).filter((p) => p.kind !== 'tampon'), left = new Map<number, number>();
    let least = energy(sim, left), rise = 0, deep = 0, since = 0, below = false;
    for (let i = 0; i < 400 && since < 1.2 * sim.P.hz; i++) {
      sim.step(); const e = energy(sim, left); least = Math.min(least, e); rise = Math.max(rise, e - least);
      if (!a.landed) continue;
      since++; if (since % 5 === 0) { const mm = overlap(sim).mm; if (mm > 2) deep++; out.mm = Math.max(out.mm, mm); }
      below ||= floor.some((p) => !p.lost && Math.abs(rotate(p.rot, [0, 1, 0])[1]) > 0.8 && Math.abs(a.pos.x - p.pos.x) < p.spec.reach * 0.5 && a.pos.y < p.pos.y - 0.02);
    }
    if (deep >= 6) out.stuck++; if (below) out.under++; if (rise > 5) out.made++; out.most = Math.max(out.most, rise); sim.free();
  }
  return out;
}
/** Drops at random and as fast as the game allows, up to n pieces: the roughest a stack gets. Counts pieces let go already inside another, and pairs that get stuck in each other. */
export function wild(seed: number, n = 45, phys: Partial<typeof PHYS> = {}): { buried: number; crossed: number } {
  const sim = new StackSim(R, seed * 7717, phys), hand = handOf(seed), u = dice(seed), looks = new Map<string, number>(), crossed = new Set<string>(); let buried = 0;
  while (!sim.over && sim.pieces.length < n && sim.time < 400) {
    if (sim.canDrop) {
      const x = (u() + u() - 1) * (u() < 0.5 ? 0.8 : 1.95), pose = Math.floor(u() * (sim.held!.kind === 'tampon' ? 3 : 2));
      for (let g = 0; sim.held!.pose !== pose && g < 4; g++) sim.rotateHeld();
      sim.moveTo(x); letGo(sim, airOf(hand));
      const a = sim.pieces.at(-1)!; let mm = 0;
      for (const p of sim.pieces) if (p !== a && !p.lost) for (const c of a.colliders) for (const o of p.colliders) mm = Math.max(mm, -(c.contactCollider(o, 0)?.distance ?? 0) * 100);
      if (mm > 1) buried++;
    }
    sim.step();
    if (sim.tick % 6 || sim.asleep) continue;
    const now = new Set<string>();
    for (const p of sim.pieces.slice(-8)) if (!p.lost) for (const c of p.colliders) sim.world.contactPairsWith(c, (o) => {
      const q = sim.pieces.find((z) => z !== p && !z.lost && z.colliders.some((k) => k.handle === o.handle));
      if (q && -(c.contactCollider(o, 0)?.distance ?? 0) * 100 > 2) now.add([p.id, q.id].sort((i, j) => i - j).join(' in '));
    });
    for (const k of looks.keys()) if (!now.has(k)) looks.delete(k);
    for (const k of now) { looks.set(k, (looks.get(k) ?? 0) + 1); if (looks.get(k) === 4) crossed.add(k); }
  }
  sim.free(); return { buried, crossed: crossed.size };
}
const each = (f: (i: number) => Step) => (n: number): Step[] => Array.from({ length: n }, (_, i) => f(i));
export const plans: Record<string, (n: number) => Step[]> = {
  pads: each((i) => ['pad', 0.04 * Math.sin(i * 2.4), 0]),
  wings: each((i) => ['pad', 0.04 * Math.sin(i * 2.4), 1]),
  cross: each((i) => ['pad', 0.04 * Math.sin(i * 2.4), i % 2]),
  mixed: each((i) => (i % 5 === 3 ? ['liner', 0.05, 0] : i % 5 === 4 ? ['tampon', 0.05, 2] : ['pad', 0.05 * Math.sin(i), i % 3 ? 0 : 1])),
  turned: each((i) => (i % 5 === 1 ? ['liner', 0.03, 1] : i % 5 === 3 ? ['tampon', 0.05, 2] : ['pad', 0.05 * Math.sin(i), i % 5 === 4 ? 0 : 1])),
  tables: each((i) => (i % 4 === 0 || i % 4 === 3 ? ['pad', 0, 0] : ['tampon', i % 4 === 1 ? -0.55 : 0.55, 1])),
  rollers: each((i) => (i % 4 === 0 || i % 4 === 3 ? ['pad', 0, 0] : ['tampon', i % 4 === 1 ? -0.45 : 0.45, 0])),
};
