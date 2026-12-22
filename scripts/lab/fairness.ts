// Full runs. Reports the height spread, and every loss with what the player was told and how long before. LAY=both also lays pads wings-out and turns liners.
import { R } from './rapier';
import { StackSim, type SimEvent } from '../../src/sim/world';
import { play, type Lay, type Skill } from './bots';
import { MIX } from '../../src/sim/director';
import { RULES } from '../../src/sim/params';
Object.assign(MIX, JSON.parse(process.env.MIX ?? '{}')); Object.assign(RULES, JSON.parse(process.env.RULES ?? '{}'));
const skill = (process.argv[2] ?? 'first') as Skill, from = Number(process.argv[3] ?? 1), n = Number(process.argv[4] ?? 10), json = process.argv[5] === 'json', phys = JSON.parse(process.env.PHYS ?? '{}');
const out = [];
for (let s = from; s < from + n; s++) {
  const sim = new StackSim(R, s * 7717, phys), log: Array<{ t: number; e: SimEvent }> = [];
  play(sim, skill, s, () => { for (const e of sim.drain()) log.push({ t: sim.time, e }); }, undefined, process.env.LAY as Lay | undefined);
  for (const e of sim.drain()) log.push({ t: sim.time, e });
  const over = log.find((l) => l.e.type === 'over'), ot = over?.t ?? sim.time;
  const warns = log.filter((l) => l.t <= ot && (l.e.type === 'alarm' || l.e.type === 'strike') );
  const saved = log.filter((l) => l.e.type === 'collapse').length - (over?.e.type === 'over' && over.e.reason === 'collapse' ? 1 : 0);
  const prior = warns.filter((w) => w.t < ot - 1e-6);
  const mix = sim.pieces.reduce((a, p) => { a[p.kind]++; return a; }, { pad: 0, tampon: 0, liner: 0 });
  out.push({ seed: s, cm: sim.scoreCm, stack: Math.round(sim.heightCm), bonus: sim.bonusCm, pieces: sim.pieces.length, reason: over?.e.type === 'over' ? over.e.reason : 'cap', told: prior.length, firstWarn: prior.length ? +(ot - prior[Math.max(0, prior.length - 2)]!.t).toFixed(2) : -1, lastWarn: prior.length ? +(ot - prior.at(-1)!.t).toFixed(2) : -1, saved, alarms: warns.filter((w) => w.e.type === 'alarm').length, strikes: sim.strikes, sec: Math.round(ot), hero: sim.pieces.filter((p) => p.hero).length, lock: sim.pieces.filter((p) => p.interlocked).length, mix });
  sim.free();
}
if (json) console.log(JSON.stringify(out)); else { for (const r of out) console.log(skill, JSON.stringify(r)); const c = out.map((r) => r.cm).sort((a, b) => a - b); console.log(skill, 'median', c[c.length >> 1], 'min', c[0], 'max', c.at(-1)); }
