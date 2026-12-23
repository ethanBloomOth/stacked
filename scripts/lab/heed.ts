// Can an alarm be acted on? Plays whole runs by someone who never looks at the meter. Each time the first alarm rings, the game is copied and played on from there, with four different hands, by someone who goes on
// not looking and by someone who heeds it (see `heed` in bots.ts), and what each of them loses in the next ten pieces is counted. A pile that comes down within 6 s though nothing more is put on it was past
// saving, and is counted by itself. usage: heed.ts <skill> <first seed> <runs> [json], or heed.ts <file.json> ... to add up runs made side by side. ONLY=brink leaves out every alarm but that of a pile at rest,
// WAIT=0 has her act at once and not let the pile go quiet first. For a pile at rest that is the better of the two: over 121 that were not past saving (first and learning, seeds 5001 to 5120) something was lost
// 44% of the time by not looking, 38% by waiting for quiet and 29% by acting at once, and a storey or more 35%, 22% and 21%.
import { readFileSync } from 'node:fs';
import { copy, start } from './copy';
import { play, type Skill, type Style } from './bots';
import { Told } from './told';
import { RULES } from '../../src/sim/params';
import { MIX } from '../../src/sim/director';
import type { StackSim } from '../../src/sim/world';
Object.assign(MIX, JSON.parse(process.env.MIX ?? '{}')); Object.assign(RULES, JSON.parse(process.env.RULES ?? '{}'));
interface Row { skill: string; seed: number; t: number; h: number; brink: boolean; gone: boolean; on: number[]; heeds: number[]; cmOn: number; cmHeeds: number }
const files = process.argv.slice(2).filter((f) => f.endsWith('.json')), skill = (process.argv[2] ?? 'first') as Skill, from = Number(process.argv[3] ?? 1), n = files.length ? 0 : Number(process.argv[4] ?? 6), MORE = 10, HANDS = 4;
const rows = files.flatMap((f) => JSON.parse(readFileSync(f, 'utf8')) as Row[]);
/** Plays on from a moment. 0: nothing lost. 1: a piece or two. 2: a storey or more. */
function on(from: StackSim, hand: number, style: Style, sec = 60): { lost: number; cm: number } {
  const sim = copy(from), lost = (): number => sim.pieces.filter((p) => p.lost).length, was = lost(); let end = 0;
  play(sim, skill, hand, () => { if (sim.strikes > from.strikes || sim.over || sim.time > from.time + sec) end = sim.strikes > from.strikes || sim.over ? 1 : -1; if (end) sim.over = true; }, from.pieces.length + MORE + 1, 'long', style);
  const r = { lost: end < 1 ? 0 : sim.flown || lost() - was > 2 ? 2 : 1, cm: (sim.best - from.best) * 10 }; sim.free(); return r;
}
for (let seed = from; seed < from + n; seed++) {
  const sim = start(seed * 7717), told = new Told(sim, RULES.brinkTo);
  play(sim, skill, seed, () => {
    const now = sim.drain(); told.see(now);
    for (const e of now) {
      if (e.type !== 'alarm' || e.level !== 1 || sim.over) continue;
      const brink = told.careful; if (process.env.ONLY && !brink) continue;
      const hands = (style: Style): Array<{ lost: number; cm: number }> => Array.from({ length: HANDS }, (_, k) => on(sim, seed * 50 + k, style)), a = hands({}), b = hands({ heed: 0, wait: Number(process.env.WAIT ?? 3) }), cm = (l: typeof a): number => l.reduce((s, x) => s + x.cm, 0) / HANDS;
      rows.push({ skill, seed, t: +sim.time.toFixed(1), h: Math.round(sim.balance.supportedTop * 10), brink, gone: on(sim, 1, { hold: 0 }, 6).lost > 0, on: a.map((x) => x.lost), heeds: b.map((x) => x.lost), cmOn: cm(a), cmHeeds: cm(b) });
    }
  });
  sim.free();
}
if (process.argv.includes('json')) console.log(JSON.stringify(rows)); else for (const [name, of] of [['at rest on the brink', rows.filter((x) => x.brink)], ['any other', rows.filter((x) => !x.brink)]] as const) for (const k of ['first', 'learning', 'expert', '']) {
  const r = of.filter((x) => !k || x.skill === k), up = r.filter((x) => !x.gone); if (!up.length) continue;
  const pc = (w: 'on' | 'heeds', least: number): string => { const l = up.flatMap((x) => x[w]); return `${((100 * l.filter((v) => v >= least).length) / l.length).toFixed(0)}%`; }, cm = (w: 'cmOn' | 'cmHeeds'): string => (up.reduce((a, x) => a + x[w], 0) / up.length).toFixed(1);
  console.log(`${(k || 'everyone').padEnd(9)} ${name}: ${r.length} alarms, ${r.length - up.length} past saving. Lost anything in the next ${MORE} pieces: ignored ${pc('on', 1)}, heeded ${pc('heeds', 1)}. A storey or more: ${pc('on', 2)}, ${pc('heeds', 2)}. The best grew by ${cm('cmOn')} and ${cm('cmHeeds')} cm`);
}
