// How loud is each sound on a phone? The loudest 100 ms at the level the game plays it, in full and through a high-pass that stands in for a phone's speaker,
// dry, without the room or the limiter. Fails unless each warning is louder than the one before, and the third louder than any landing. HP=250 moves the filter.
import * as dsp from '../../src/audio/dsp';
const HP = Number(process.env.HP ?? 400), N = Math.round(dsp.RATE * 0.1);
const speaker = (x: Float32Array): Float32Array => { const a = Math.exp((-2 * Math.PI * HP) / dsp.RATE); let y = x; for (let n = 0; n < 2; n++) { const o = new Float32Array(y.length); let p = 0, q = 0; for (let i = 0; i < y.length; i++) { q = a * (q + y[i]! - p); p = y[i]!; o[i] = q; } y = o; } return y; };
const loud = (x: Float32Array): number => { const c = [0]; let best = 0; for (const v of x) c.push(c.at(-1)! + v * v); for (let i = N; i < c.length; i += 200) best = Math.max(best, Math.sqrt((c[i]! - c[i - N]!) / N)); return best; };
const long = (x: Float32Array): number => { const m = x.reduce((a, v) => Math.max(a, Math.abs(v)), 0) * 0.03; let e = x.length; while (e > 0 && Math.abs(x[e - 1]!) < m) e--; return e / dsp.RATE; };
const db = (v: number): number => 20 * Math.log10(v + 1e-9), heard: Record<string, number> = {};
const SOUNDS: Array<[string, Float32Array, number]> = [
  ['landing, pad', dsp.thud(11), 1], ['landing, liner', dsp.slap(12), 0.5], ['landing, tampon', dsp.click(23), 0.85], ['clean', dsp.chime(659.25, 0), 0.15],
  ['creak, 0.50', dsp.creak(41, 0), 0.13], ['creak, 0.75', dsp.creak(53, 4 / 7), 0.32], ['creak, 1.00', dsp.creak(62, 1), 0.74],
  ['warning 1', dsp.warn(1), 0.72], ['warning 2', dsp.warn(2), 0.72], ['warning 3', dsp.warn(3), 1], ['whistle', dsp.whistle(), 0.36], ['crash', dsp.crash(), 1],
];
for (const [name, x, gain] of SOUNDS) { heard[name] = db(loud(speaker(x)) * gain); console.log(`${name.padEnd(16)} full ${db(loud(x) * gain).toFixed(1).padStart(6)} dB   phone ${heard[name]!.toFixed(1).padStart(6)} dB   ${long(x).toFixed(2)} s`); }
const h = (n: string): number => heard[n]!, ok = h('warning 1') + 1 < h('warning 2') && h('warning 2') + 1 < h('warning 3') && h('warning 3') > Math.max(h('landing, pad'), h('landing, liner'), h('landing, tampon')) + 3 && h('warning 3') < h('crash');
console.log(ok ? 'ok    one, two, three: each louder than the last' : 'FAIL  the warnings are out of order'); process.exit(ok ? 0 : 1);
