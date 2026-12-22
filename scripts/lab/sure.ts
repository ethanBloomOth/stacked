// How early can a clean landing be called? Compares the lean read a few ticks after contact with the verdict the settle reaches later. usage: sure.ts [runs]
import { R } from './rapier';
import { StackSim, type Piece } from '../../src/sim/world';
import { play } from './bots';
const runs = Number(process.argv[2] ?? 24), rows: Array<{ raw: number[]; clean: boolean; wait: number; n: number }> = [];
for (const skill of ['first', 'learning', 'expert'] as const) for (let s = 1; s <= runs; s++) {
  const sim = new StackSim(R, s * 97), seen = new Map<Piece, number[]>();
  play(sim, skill, s * 31, () => {
    for (const e of sim.drain()) { if (e.type === 'land') seen.set(e.piece, []); if (e.type === 'settle') { rows.push({ raw: seen.get(e.piece)!, clean: e.clean, wait: ((sim.tick - e.piece.landedAt) * 1000) / sim.P.hz, n: e.piece.id }); seen.delete(e.piece); } }
    for (const [p, l] of seen) if (l.length < 24) l.push(p.supported ? Math.max(sim.balance.raw, sim.balance.danger) : 9);
  }, 70);
  sim.free();
}
const clean = rows.filter((r) => r.clean).length;
console.log(`${rows.length} landings, ${clean} clean`);
// The rule the game uses: called at the first moment, from 70 ms after contact, that the lean is under a line. It is 0.5.
for (const line of [0.4, 0.5, 0.6]) {
  const when = rows.map((r) => { const k = r.raw.findIndex((v, i) => i >= 9 && v < line); return { r, k }; });
  const yes = when.filter((w) => w.k >= 0), good = yes.filter((w) => w.r.clean).map((w) => (w.k * 1000) / 120).sort((x, y) => x - y), wrong = yes.length - good.length;
  console.log(`under ${line}: ${((100 * good.length) / clean).toFixed(1)}% of clean ones called early, median ${good[good.length >> 1]?.toFixed(0)} ms, p90 ${good[Math.floor(good.length * 0.9)]?.toFixed(0)}; called and then not clean ${wrong} (${((100 * wrong) / yes.length).toFixed(2)}%)`);
}
for (const [a, b] of [[0, 15], [15, 30], [30, 70]] as const) { const w = rows.filter((r) => r.n >= a && r.n < b).map((r) => r.wait).sort((x, y) => x - y); console.log(`pieces ${a}-${b}: settle median ${w[w.length >> 1]?.toFixed(0)} p90 ${w[Math.floor(w.length * 0.9)]?.toFixed(0)} max ${w.at(-1)?.toFixed(0)}`); }
