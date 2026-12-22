// The physics promises, checked on every push: stacks of twenty and fifty stand still, stay live and repeat exactly.
import { build, plans } from './stack';
let ok = true;
const say = (name: string, pass: boolean, detail: string): void => { ok &&= pass; console.log(`${pass ? 'ok   ' : 'FAIL '} ${name.padEnd(12)} ${detail}`); };
for (const n of [20, 50]) for (const [name, make] of Object.entries(plans)) {
  const a = build(make(n)), pass = a.n === n && a.dyn && a.joints === 0 && a.strikes === 0 && a.driftMm < 2;
  say(`${name}${n}`, pass, `${a.topCm} cm, moved ${a.driftMm} mm in ${a.holdSec} s, ${a.dyn ? 'all dynamic' : 'NOT ALL DYNAMIC'}, ${a.joints} joints`);
}
const once = build(plans.tables!(20)).hash;
say('repeatable', [1, 2, 3].every(() => build(plans.tables!(20)).hash === once), 'same drops, same result, bit for bit');
process.exit(ok ? 0 : 1);
