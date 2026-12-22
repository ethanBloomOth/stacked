// usage: sweep.ts <plan> '<json phys overrides>' [holdSeconds]
import { build, type Step } from './stack';
import { DIM, SPECS, pad } from '../../src/sim/pieces';
if (process.env.PAD) Object.assign(SPECS.pad, pad({ ...DIM.pad, ...JSON.parse(process.env.PAD) }));
const n = Number(process.argv[2]!.match(/\d+$/)![0]), name = process.argv[2]!.replace(/\d+$/, '');
const make: Record<string, (i: number) => Step> = {
  pads: (i) => ['pad', 0.04 * Math.sin(i * 2.4), 0], wings: (i) => ['pad', 0.04 * Math.sin(i * 2.4), 1],
  cross: (i) => ['pad', 0.04 * Math.sin(i * 2.4), i % 2],
  mixed: (i) => (i % 5 === 3 ? ['liner', 0.05, 0] : i % 5 === 4 ? ['tampon', 0.05, 2] : ['pad', 0.05 * Math.sin(i), i % 3 ? 0 : 1]),
  tables: (i) => (i % 4 === 0 || i % 4 === 3 ? ['pad', 0, 0] : ['tampon', i % 4 === 1 ? -0.55 : 0.55, 1]),
};
const r = build(Array.from({ length: n }, (_, i) => make[name]!(i)), JSON.parse(process.argv[3] ?? '{}'), Number(process.argv[4] ?? 4));
console.log(process.argv[2]!.padEnd(9), (process.argv[3] ?? '').padEnd(20), JSON.stringify(r));
