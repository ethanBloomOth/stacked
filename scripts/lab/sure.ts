// How early can a clean landing be called? Runs the rule the game uses, tick by tick, against the verdict the settle reaches later.
// And of the landings that can never be clean, how many get a nod, how long a player goes without either, and is a nod ever followed by a fall? usage: sure.ts [runs] [first seed]
import { R } from './rapier';
import { StackSim, type Piece } from '../../src/sim/world';
import { sure, tidy } from '../../src/render/fx';
import { play } from './bots';
interface Row { called: number; clean: boolean; wait: number; n: number; worst: number; ticks: number; run: string; before: number; nod: number; bad: number }
const runs = Number(process.argv[2] ?? 24), from = Number(process.argv[3] ?? 1), rows: Row[] = [];
for (const skill of ['first', 'learning', 'expert'] as const) for (let s = from; s < from + runs; s++) {
  const sim = new StackSim(R, s * 97), open = new Map<Piece, Row>(), recent: Row[] = [];
  let was = 0;
  play(sim, skill, s * 31, () => {
    for (const e of sim.drain()) {
      if (e.type === 'land') { const r = { called: 0, clean: false, wait: 0, n: e.piece.id, worst: 0, ticks: 0, run: skill + s, before: was, nod: 0, bad: 0 }; open.set(e.piece, r); rows.push(r); recent.push(r); }
      if (e.type === 'alarm') for (const r of open.values()) r.before = -1;
      if (e.type === 'strike' || e.type === 'over') for (const r of recent.slice(-3)) if (r.nod && !r.bad && sim.tick - r.nod < sim.P.hz) r.bad = 1;
      if (e.type === 'settle') { const r = open.get(e.piece); if (r) { r.clean = e.clean; r.wait = sim.tick - e.piece.landedAt; open.delete(e.piece); } }
    }
    let stir = 0;
    for (const p of sim.pieces) if (p.supported) stir = Math.max(stir, Math.abs(p.pos.x - p.prevPos.x) * sim.P.hz, Math.abs(p.pos.y - p.prevPos.y) * sim.P.hz);
    was = sim.balance.danger;
    for (const [p, r] of open) { const b = sim.balance; r.worst = Math.max(r.worst, b.danger); if (++r.ticks <= 0.07 * sim.P.hz || r.called || r.nod) continue; const lean = Math.max(b.raw, b.danger); if (sure(p, r.worst, lean, b.spare)) r.called = r.ticks; else if (r.ticks < 0.2 * sim.P.hz && tidy(p, r.worst, lean, r.before, stir)) r.nod = sim.tick; }
  }, 70);
  sim.free();
}
const ms = (t: number): number => (t * 1000) / 120, at = (l: number[], q: number): string => [...l].sort((x, y) => x - y)[Math.floor(q * (l.length - 1))]?.toFixed(0) ?? '-';
const clean = rows.filter((r) => r.clean), yes = rows.filter((r) => r.called), good = yes.filter((r) => r.clean), when = good.map((r) => ms(r.called));
console.log(`${rows.length} landings, ${clean.length} clean. Called early: ${((100 * good.length) / clean.length).toFixed(1)}% of clean ones, median ${at(when, 0.5)} ms after contact, p90 ${at(when, 0.9)}. Called and then not clean: ${yes.length - good.length} (${((100 * (yes.length - good.length)) / yes.length).toFixed(2)}%)`);
for (const [a, b] of [[0, 15], [15, 30], [30, 70]] as const) { const w = rows.filter((r) => r.wait && r.n >= a && r.n < b).map((r) => ms(r.wait)); console.log(`pieces ${a}-${b}: settle median ${at(w, 0.5)} p90 ${at(w, 0.9)} max ${at(w, 1)}`); }
const nods = rows.filter((r) => r.nod), dry = (hit: (r: Row) => boolean): string => { const o: number[] = []; let n = 0, run = ''; for (const r of rows) { if (r.run !== run) { o.push(n); n = 0; run = r.run; } if (hit(r)) { o.push(n); n = 0; } else n++; } return o.concat(n).sort((x, y) => y - x).slice(0, 8).join(' '); };
console.log(`nods: ${nods.length} of ${rows.length - clean.length} not clean, given to a landing later judged clean ${nods.filter((r) => r.clean).length}, a warning within a second ${nods.filter((r) => r.bad).length}. Longest dry spells ${dry((r) => r.clean || !!r.nod)}, without nods ${dry((r) => r.clean)}`);
