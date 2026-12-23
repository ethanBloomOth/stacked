// Is the warning honest? Plays whole runs and measures how much of play is spent at each level, how often red comes true, how much notice every loss gave, and how
// far apart the warnings are. usage: signal.ts <skill> <first seed> <runs> [seconds between pieces]. JSON=1 prints the raw numbers, and
// signal.ts <file.json> ... adds up runs that were made side by side. SIM=<checkout> measures another build of the game.
//
// Told is counted from what is on the screen, never by asking the game: alarms and crosses less than 2.5 s apart are one scare, whatever their number. A scare counts if it began over 1.2 s before the
// fall that ended the run did, and could not be missed before then: a cross, a red meter, or one swollen for 0.8 s. Without a cross it counts for 12 s. Counted one by one, two alarms 0.2 s apart passed for two.
import { readFileSync } from 'node:fs';
const files = process.argv.slice(2).filter((f) => f.endsWith('.json'));
const SIM = process.env.SIM ?? new URL('../..', import.meta.url).pathname;
const { R } = await import(`${SIM}/scripts/lab/rapier.ts`) as typeof import('./rapier');
const { StackSim } = await import(`${SIM}/src/sim/world.ts`) as typeof import('../../src/sim/world');
const { airOf, choose, handOf, letGo, rngOf } = await import(`${SIM}/scripts/lab/bots.ts`) as typeof import('./bots');
type Skill = import('./bots').Skill;
const skill = (process.argv[2] ?? 'first') as Skill, from = Number(files.length ? 1 : process.argv[3] ?? 1), n = Number(process.argv[4] ?? 10), think = Number(process.argv[5] ?? 1.2);
interface Spell { sec: number; loss: boolean; seen: boolean; drops: number }
const out = { skill, runs: 0, sec: 0, hot: 0, red: 0, spells: [] as Spell[], alarms: [0, 0, 0], cm: [] as number[], stack: [] as number[], bonus: 0, pieces: [] as number[], ends: { collapse: 0, strikes: 0, cap: 0 } as Record<string, number>, strikes: [] as Array<{ k: number; gap: number; early: boolean; ever: boolean; rise: number; first: number; alone: boolean; at: number }>, unwarned: 0, clean: 0, landings: 0, wait: [] as number[], swells: [] as number[], idle: 0, twice: [] as number[], notice: [] as number[], ends2: [] as number[], way: [0, 0], turns: 0, joy: 0, row: [0, 0, 0] };
for (let s = from; s < (files.length ? from : from + n); s++) {
  const sim = new StackSim(R, s * 7717), rnd = rngOf(s), hand = handOf(s), hz = sim.P.hz, said: Array<{ t: number; type: string; k: number }> = [], trace: Array<[number, number]> = [];
  let wait = think * hz, mood = false, big = -1, spell: (Spell & { at: number; was: Map<number, [number, number, number]> }) | null = null, empty = 0, big0 = false, quiet: number[] = [], fell = 0, still = 0, rested = -1, hotFrom = -1, cool = 0, dir = 0; const ways: number[] = [], scares: Array<{ t: number; last: number; plain: number; cross: boolean }> = []; let swollen = 0; const open: Array<Spell & { end: number }> = [];
  while (!sim.over && sim.pieces.length < 110 && sim.time < 260) {
    if (sim.canDrop && --wait <= 0) { const c = choose(sim, skill, rnd); for (let g = 0; sim.held!.pose !== c.pose && g < 4; g++) sim.rotateHeld(); sim.moveTo(c.x); letGo(sim, airOf(hand)); wait = think * hz * (0.7 + 0.6 * rnd.u()); if (spell) spell.drops++; }
    sim.step();
    if (!sim.held && sim.settled && !sim.over) empty++; else if (empty) { out.wait.push(empty / hz); empty = 0; }
    const d = sim.balance.danger, now = sim.time;
    // When the pile last lay still for 0.3 s, by a watch of our own. Whatever is charged twice without that in between was one fall.
    still = sim.pieces.some((p) => p.supported && Math.hypot(p.pos.x - p.prevPos.x, p.pos.y - p.prevPos.y) * hz > 0.15) ? 0 : still + 1; if (still >= 0.3 * hz) rested = now;
    if (sim.tick % 4 === 0) { trace.push([now, d]); out.sec += 4 / hz; if (d > 0.62) out.hot += 4 / hz; if (d > 0.84) out.red += 4 / hz; }
    swollen = d > 0.62 ? swollen + 1 / hz : 0; { const w = scares.at(-1); if (w && now - w.last < 2.5 && (d > 0.84 || swollen > 0.8)) w.plain = Math.min(w.plain, now); }
    // How long the meter stands swollen, with its slack. A blink of it is a twitch, and tells nobody anything.
    // One was for nothing if nothing hung in the air in it, nothing that had been down for 0.4 s turned 8 degrees, and no loss came within 2 s.
    if (big < 0 && d > 0.62) { big = now; big0 = true; } else if (big >= 0 && d <= 0.59) { out.swells.push(now - big); big = -1; if (big0) quiet.push(now); }
    if (big >= 0 && big0) for (const p of sim.pieces) if (p.landed && !p.lost && (!p.supported || (Math.abs(p.turned) > 0.14 && sim.tick - p.landedAt > 0.4 * hz))) big0 = false;
    while (quiet.length && now - quiet[0]! > 2) { quiet.shift(); out.idle++; }
    // Notice: how long the meter had been swollen without a break of more than a quarter of a second. And which way the pointer beside it pointed, a tenth of a second ago.
    if (sim.tick % 4 === 0) { if (d > 0.62) { if (hotFrom < 0) hotFrom = now; cool = 0; if (dir && sim.balance.dir !== dir) out.turns++; } else if (hotFrom >= 0 && (cool += 4 / hz) > 0.25) hotFrom = -1; dir = sim.balance.dir; ways.push(dir); if (ways.length > 4) ways.shift(); }
    // The red frame as the screen draws it, with its slack.
    const red: boolean = d > (mood ? 0.75 : 0.84);
    if (red && !mood) { spell = { at: now, sec: 0, loss: false, seen: false, drops: 0, was: new Map(sim.pieces.filter((p) => p.landed && !p.lost).map((p) => [p.id, [p.pos.x, p.pos.y, Math.asin(Math.max(-1, Math.min(1, 2 * (p.rot.x * p.rot.y + p.rot.w * p.rot.z))))]])) }; }
    // "Visibly had to recover": something that was standing there moved by 5 mm or 3 degrees while it was red.
    if (spell && sim.tick % 8 === 0 && !spell.seen) for (const p of sim.pieces) { const w = spell.was.get(p.id); if (w && (Math.hypot(p.pos.x - w[0], p.pos.y - w[1]) > 0.05 || Math.abs(Math.asin(Math.max(-1, Math.min(1, 2 * (p.rot.x * p.rot.y + p.rot.w * p.rot.z)))) - w[2]) > 0.052)) spell.seen = true; }
    if (spell && (!red || sim.over)) { const row = { sec: now - spell.at, loss: spell.loss, seen: spell.seen, drops: spell.drops, end: now }; out.spells.push(row); open.push(row); spell = null; }
    mood = red;
    for (const e of sim.drain()) {
      if (e.type === 'bonus' && d > 0.62) out.joy++;
      if (e.type === 'strike' && e.piece && ways[0]) { out.way[1]!++; if (ways[0] === Math.sign(e.piece.pos.x)) out.way[0]!++; }
      if (e.type === 'strike' || (e.type === 'over' && e.reason === 'collapse')) (e.type === 'strike' ? out.notice : out.ends2).push(hotFrom < 0 ? 0 : now - hotFrom);
      if (e.type === 'land') { out.landings++; fell++; } if (e.type === 'settle' && e.clean) out.clean++;
      if (e.type === 'alarm') { out.alarms[e.level]!++; said.push({ t: now, type: 'alarm', k: e.level }); }
      if (e.type === 'strike' || e.type === 'over') { quiet.length = 0; big0 = false; if (spell) spell.loss = true; for (const r of out.spells.slice(-3)) if ((r as Spell & { end: number }).end > now - 2 && open.includes(r as never)) r.loss = true; }
      if (e.type === 'alarm' || e.type === 'strike') { let w = scares.at(-1); if (!w || now - w.last >= 2.5) scares.push((w = { t: now, last: now, plain: Infinity, cross: false })); w.last = now; if (e.type === 'strike') { w.cross = true; w.plain = Math.min(w.plain, now); } }
      const last = said.filter((x) => x.type === 'strike').at(-1); if (last && rested < last.t && e.type === 'strike') out.twice.push(now - last.t);
      if (e.type === 'strike') {
        const win = (a: number, b: number): number => trace.filter(([t]) => t > now - a && t <= now - b).reduce((m, [, v]) => Math.max(m, v), 0), before = said.filter((x) => x.type === 'strike').at(-1), base = trace.filter(([t]) => t > now - 7 && t <= now - 3).map(([, v]) => v).sort((a, b) => a - b);
        out.strikes.push({ k: e.strikes, gap: before ? now - before.t : -1, early: win(3, 0.8) > 0.62, ever: win(3, 0) > 0.62, rise: win(3, 0) - (base[base.length >> 1] ?? 0), first: now - (trace.find(([t, v]) => t > now - 3 && v > 0.62)?.[0] ?? now), alone: !fell, at: win(0.1, 0) });
        fell = 0;
        said.push({ t: now, type: 'strike', k: e.strikes });
      }
      if (e.type === 'collapse') said.push({ t: now, type: 'collapse', k: 0 });
      if (e.type === 'over') out.ends[e.reason]!++;
      if (e.type === 'over' && e.reason === 'collapse') { const fall = (sim as unknown as { fallAt: number }).fallAt, began = fall < 0 ? now : fall; out.row[sim.strikes]!++; if (scares.filter((w) => w.plain <= began && began - w.t > 1.2 && (w.cross || began - w.t < 12)).length < 2) out.unwarned++; }
    }
    if (sim.over) mood = false;
  }
  if (!sim.over) out.ends.cap!++;
  out.runs++; out.cm.push(sim.scoreCm); out.stack.push(Math.round(sim.heightCm)); out.bonus += sim.bonusCm; out.pieces.push(sim.pieces.length); sim.free();
}
if (files.length) report(files.map((f) => JSON.parse(readFileSync(f, 'utf8')))); else if (process.env.JSON) console.log(JSON.stringify(out)); else report([out]);
function report(parts: Array<typeof out>): void {
  const all = <T>(f: (o: typeof out) => T[]): T[] => parts.flatMap(f), sum = (f: (o: typeof out) => number): number => parts.reduce((a, o) => a + f(o), 0), q = (a: number[], f: number): number => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(f * a.length))] ?? NaN, pc = (a: number, b: number): string => `${((100 * a) / Math.max(1, b)).toFixed(0)}%`;
  const runs = sum((o) => o.runs), sec = sum((o) => o.sec), sp = all((o) => o.spells), st = all((o) => o.strikes), g = st.filter((x) => x.k === 3).map((x) => x.gap), g2 = st.filter((x) => x.k === 2).map((x) => x.gap), cm = all((o) => o.cm);
  console.log(`${parts[0]!.skill}: ${runs} runs, ${sec.toFixed(0)} s. Over 0.62 ${((100 * sum((o) => o.hot)) / sec).toFixed(1)}% of play, over 0.84 ${((100 * sum((o) => o.red)) / sec).toFixed(1)}%. Alarms ${(sum((o) => o.alarms[1]!) / runs).toFixed(1)} and ${(sum((o) => o.alarms[2]!) / runs).toFixed(1)} a run`);
  console.log(`  red frame ${(sp.length / runs).toFixed(1)} a run, median ${q(sp.map((x) => x.sec), 0.5).toFixed(2)} s, longest ${Math.max(0, ...sp.map((x) => x.sec)).toFixed(1)} s, over 5 s ${sp.filter((x) => x.sec > 5).length}, most pieces let go inside one ${Math.max(0, ...sp.map((x) => x.drops))}. Followed by a loss ${pc(sp.filter((x) => x.loss).length, sp.length)}, by a loss or something that visibly moved ${pc(sp.filter((x) => x.loss || x.seen).length, sp.length)}`);
  const sw = all((o) => o.swells); console.log(`  meter swells ${(sw.length / runs).toFixed(1)} a run, ${(sw.length / (sec / 60)).toFixed(1)} a minute, median ${q(sw, 0.5).toFixed(2)} s, under 0.3 s ${pc(sw.filter((x) => x < 0.3).length, sw.length)}, for nothing at all ${(sum((o) => o.idle) / runs).toFixed(1)} a run`);
  console.log(`  ${st.length} strikes: reading over 0.62 some time 3 to 0.8 s before ${st.filter((x) => x.early).length}, at any time before ${st.filter((x) => x.ever).length}, median notice ${q(st.map((x) => x.first), 0.5).toFixed(1)} s, rose by at least 0.2 ${st.filter((x) => x.rise > 0.2).length}, still over 0.62 as it was given ${st.filter((x) => x.at > 0.62).length}`);
  const nt = all((o) => o.notice ?? []), en = all((o) => o.ends2 ?? []), low = (a: number[]): string => `${a.length}, swollen for under 0.5 s before it ${a.filter((x) => x < 0.5).length}, under 1 s ${a.filter((x) => x < 1).length}, shortest ${Math.min(...a, 99).toFixed(2)} s, median ${q(a, 0.5).toFixed(1)} s`;
  console.log(`  notice: warnings ${low(nt)} | towers that ended a run ${low(en)} | pointer right about the side ${pc(sum((o) => o.way[0]!), sum((o) => o.way[1]!))}, changed sides ${(sum((o) => o.turns) / Math.max(1, sum((o) => o.hot))).toFixed(2)} times a second of swollen meter | bonuses earned while swollen ${sum((o) => o.joy)}`);
  console.log(`  warning 1 to 2: median ${q(g2, 0.5).toFixed(1)} s, under 4 s ${pc(g2.filter((x) => x < 4).length, g2.length)} | 2 to 3: ${g.length}, median ${q(g, 0.5).toFixed(1)} s, under 4 s ${pc(g.filter((x) => x < 4).length, g.length)} | with nothing landed in between ${st.filter((x) => x.k > 1 && x.alone).length} | charged again in the same fall ${all((o) => o.twice ?? []).length}${all((o) => o.twice ?? []).map((x) => ` ${x.toFixed(1)} s`).join('')} | ends: collapse ${sum((o) => o.ends.collapse!)}, warnings ${sum((o) => o.ends.strikes!)}, still up ${sum((o) => o.ends.cap!)}, not told twice ${sum((o) => o.unwarned)}, crosses showing when a tower ended it: none ${sum((o) => o.row?.[0] ?? 0)}, one ${sum((o) => o.row?.[1] ?? 0)}, two ${sum((o) => o.row?.[2] ?? 0)}`);
  console.log(`  score p10 ${q(cm, 0.1)} median ${q(cm, 0.5)} p90 ${q(cm, 0.9)} max ${Math.max(...cm)}, bonus ${(sum((o) => o.bonus) / runs).toFixed(1)} cm a run, clean ${pc(sum((o) => o.clean), sum((o) => o.landings))} of landings, pieces median ${q(all((o) => o.pieces), 0.5)}. Hand empty over a wreck ${all((o) => o.wait).filter((x) => x > 0.05).length} times, longest ${Math.max(0, ...all((o) => o.wait)).toFixed(1)} s`);
}
