// usage: sweep.ts <plan> '<json phys overrides>' [holdSeconds]
import { build, plans } from './stack';
import { DIM, SPECS, pad } from '../../src/sim/pieces';
if (process.env.PAD) Object.assign(SPECS.pad, pad({ ...DIM.pad, ...JSON.parse(process.env.PAD) }));
const n = Number(process.argv[2]!.match(/\d+$/)![0]), name = process.argv[2]!.replace(/\d+$/, '');
const r = build(plans[name]!(n), JSON.parse(process.argv[3] ?? '{}'), Number(process.argv[4] ?? 4));
console.log(process.argv[2]!.padEnd(9), (process.argv[3] ?? '').padEnd(20), JSON.stringify(r));
