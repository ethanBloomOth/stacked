// How early can a clean landing be called? Runs the rule the game uses, tick by tick, against the verdict the settle reaches later. usage: sure.ts [runs] [first seed]
import { R } from './rapier';
import { StackSim, type Piece } from '../../src/sim/world';
import { sure } from '../../src/render/fx';
import { play } from './bots';
interface Row { called: number; clean: boolean; wait: number; n: number; worst: number; ticks: number }
const runs = Number(process.argv[2] ?? 24), from = Number(process.argv[3] ?? 1), rows: Row[] = [];
for (const skill of ['first', 'learning', 'expert'] as const) for (let s = from; s < from + runs; s++) {
  const sim = new StackSim(R, s * 97), open = new Map<Piece, Row>();
  play(sim, skill, s * 31, () => {
    for (const e of sim.drain()) {
      if (e.type === 'land') { const r = { called: 0, clean: false, wait: 0, n: e.piece.id, worst: 0, ticks: 0 }; open.set(e.piece, r); rows.push(r); }
      if (e.type === 'settle') { const r = open.get(e.piece); if (r) { r.clean = e.clean; r.wait = sim.tick - e.piece.landedAt; open.delete(e.piece); } }
    }
    for (const [p, r] of open) { const b = sim.balance; r.worst = Math.max(r.worst, b.danger); if (++r.ticks > 0.07 * sim.P.hz && !r.called && sure(p, r.worst, Math.max(b.raw, b.danger))) r.called = r.ticks; }
  }, 70);
  sim.free();
}
const ms = (t: number): number => (t * 1000) / 120, at = (l: number[], q: number): string => [...l].sort((x, y) => x - y)[Math.floor(q * (l.length - 1))]?.toFixed(0) ?? '-';
const clean = rows.filter((r) => r.clean), yes = rows.filter((r) => r.called), good = yes.filter((r) => r.clean), when = good.map((r) => ms(r.called));
console.log(`${rows.length} landings, ${clean.length} clean. Called early: ${((100 * good.length) / clean.length).toFixed(1)}% of clean ones, median ${at(when, 0.5)} ms after contact, p90 ${at(when, 0.9)}. Called and then not clean: ${yes.length - good.length} (${((100 * (yes.length - good.length)) / yes.length).toFixed(2)}%)`);
for (const [a, b] of [[0, 15], [15, 30], [30, 70]] as const) { const w = rows.filter((r) => r.wait && r.n >= a && r.n < b).map((r) => ms(r.wait)); console.log(`pieces ${a}-${b}: settle median ${at(w, 0.5)} p90 ${at(w, 0.9)} max ${at(w, 1)}`); }
