// Full runs. Reports the height spread, and every loss with what the player was told and how long before. LAY=both also lays pads wings-out and turns liners.
// PACE=2 thinks twice as long over every piece, and HEED=1 minds the meter, see `Style` in bots.ts. SIM=<checkout> measures another build of the game, with these players.
// Told is counted from what is on the screen, see told.ts.
import type { SimEvent } from '../../src/sim/world';
import { play, type Lay, type Skill } from './bots';
import { Told } from './told';
const at = process.env.SIM ?? new URL('../..', import.meta.url).pathname;
const { R } = await import(`${at}/scripts/lab/rapier.ts`) as typeof import('./rapier'), { StackSim } = await import(`${at}/src/sim/world.ts`) as typeof import('../../src/sim/world');
const { MIX } = await import(`${at}/src/sim/director.ts`) as typeof import('../../src/sim/director'), { RULES } = await import(`${at}/src/sim/params.ts`) as typeof import('../../src/sim/params');
Object.assign(MIX, JSON.parse(process.env.MIX ?? '{}')); Object.assign(RULES, JSON.parse(process.env.RULES ?? '{}'));
const skill = (process.argv[2] ?? 'first') as Skill, from = Number(process.argv[3] ?? 1), n = Number(process.argv[4] ?? 10), json = process.argv[5] === 'json', phys = JSON.parse(process.env.PHYS ?? '{}');
const out = [];
for (let s = from; s < from + n; s++) {
  const sim = new StackSim(R, s * 7717, phys), log: Array<{ t: number; e: SimEvent }> = [], told = new Told(sim, RULES.brinkTo);
  let hot = 0, red = 0, best = 0, bestAt = 0, dry = 0, below = 0, began = -1, both = false, high = 0;
  play(sim, skill, s, () => {
    const t = sim.time, d = sim.balance.danger, over = log.some((l) => l.e.type === 'over'), now = sim.drain();
    for (const e of now) log.push({ t, e });
    if (over) return;
    told.see(now);
    // When the fall that ended the run began, asked on the very tick: the game goes on counting after a third cross. And whether that cross was charged for a whole tower, which is never the third.
    if (sim.over) { const g = sim as unknown as { fallAt: number; high: number; ref: number }; began = g.fallAt < 0 ? t : g.fallAt; high = g.fallAt < 0 ? g.ref : g.high; both = now.some((e) => e.type === 'collapse') && now.some((e) => e.type === 'over' && e.reason === 'strikes'); }
    if (d > 0.62) hot++; if (d > 0.84) red++; if (sim.best > best) { best = sim.best; bestAt = t; } dry = Math.max(dry, t - bestAt); if (sim.best - sim.balance.supportedTop > Math.max(0.7, 0.12 * sim.best)) below++;
  }, undefined, process.env.LAY as Lay | undefined, { pace: Number(process.env.PACE ?? 1), ...(process.env.HEED ? { heed: 0 } : {}) });
  for (const e of sim.drain()) log.push({ t: sim.time, e });
  const over = log.find((l) => l.e.type === 'over'), ot = over?.t ?? sim.time, reason = over?.e.type === 'over' ? over.e.reason : 'cap';
  const known = told.before(began < 0 ? ot : began), alarms = log.filter((l) => l.t <= ot && l.e.type === 'alarm').length;
  const saved = log.filter((l) => l.e.type === 'collapse').length - (reason === 'collapse' ? 1 : 0), mix = sim.pieces.reduce((a, p) => { a[p.kind]++; return a; }, { pad: 0, tampon: 0, liner: 0 }), sec = (f: number): number => +(ot - f).toFixed(2);
  out.push({ seed: s, cm: sim.scoreCm, stack: Math.round(sim.heightCm), bonus: sim.bonusCm, pieces: sim.pieces.length, reason, told: known.length, towerThird: both, went: reason === 'strikes' && sim.flown && high > RULES.collapseCm / 10, scares: told.scares.length, nows: told.nows.length, firstWarn: known.length ? sec(known[Math.max(0, known.length - 2)]!.t) : -1, lastWarn: known.length ? sec(known.at(-1)!.t) : -1, saved, alarms, strikes: sim.strikes, sec: Math.round(ot), hot: +(hot / sim.P.hz).toFixed(1), red: +(red / sim.P.hz).toFixed(1), dry: Math.round(dry), below: +(below / sim.P.hz / ot).toFixed(2), hero: sim.pieces.filter((p) => p.hero).length, lock: sim.pieces.filter((p) => p.interlocked).length, mix });
  sim.free();
}
if (json) console.log(JSON.stringify(out)); else { for (const r of out) console.log(skill, JSON.stringify(r)); const c = out.map((r) => r.cm).sort((a, b) => a - b); console.log(skill, 'median', c[c.length >> 1], 'min', c[0], 'max', c.at(-1)); }
