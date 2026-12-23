// Renders the synthesised sounds to WAV and prints level, length, brightness and cost, so they can be checked without a phone.
// "phone" is the loudest 40 ms after a steep 400 Hz high-pass, which is roughly what a phone's own speaker can play.
import { writeFileSync } from 'node:fs';
import * as d from '../src/audio/dsp';
const dir = process.argv[2]!;
const all: Record<string, () => Float32Array> = {};
for (let i = 0; i < 8; i++) all[`thud${i}`] = () => d.thud(i);
for (let i = 0; i < 6; i++) { all[`slap${i}`] = () => d.slap(i); all[`click${i}`] = () => d.click(i); }
for (let i = 0; i < 12; i++) all[`creak${i}`] = () => d.creak(i, Math.floor(i / 4) / 2);
for (let i = 0; i < 3; i++) all[`crack${i}`] = () => d.crack(i);
Object.assign(all, { cabinet: d.cabinet, chime: () => d.chime(659.25, 0), ring: () => d.chime(1976, 1), warn1: () => d.warn(1), warn2: () => d.warn(2), warn3: () => d.warn(3), roll: d.rollLoop, slide: d.slideLoop, whoosh: d.whoosh, sting: d.sting, whistle: d.whistle, crash: d.crash, heap: d.heap });
const highPass = (x: Float32Array, f: number): Float32Array => {
  const w = (2 * Math.PI * f) / d.RATE, c = Math.cos(w), a = Math.sin(w) / 1.414, k = 1 + a, b0 = (1 + c) / 2 / k, a1 = (-2 * c) / k, a2 = (1 - a) / k, out = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const y = b0 * (x[i]! - 2 * x1 + x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]!; y2 = y1; y1 = y; out[i] = y; }
  return out;
};
const loudest = (x: Float32Array): number => { const n = Math.round(d.RATE * 0.04); let e = 0, m = 0; for (let i = 0; i < x.length; i++) { e += x[i]! ** 2 - (i >= n ? x[i - n]! ** 2 : 0); m = Math.max(m, e / n); } return 10 * Math.log10(m + 1e-12); };
let total = 0;
for (const [name, make] of Object.entries(all)) {
  const t0 = performance.now(), x = make(), ms = performance.now() - t0; total += ms;
  let e = 0, peak = 0, at = 0, zc = 0, bad = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i]!; if (!Number.isFinite(v)) bad++; e += v * v; if (Math.abs(v) > peak) { peak = Math.abs(v); at = i; } if (i && v * x[i - 1]! < 0) zc++; }
  const pcm = Buffer.alloc(44 + x.length * 2);
  pcm.write('RIFF', 0); pcm.writeUInt32LE(36 + x.length * 2, 4); pcm.write('WAVEfmt ', 8); pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22); pcm.writeUInt32LE(d.RATE, 24); pcm.writeUInt32LE(d.RATE * 2, 28); pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36); pcm.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => pcm.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(v * 32767))), 44 + i * 2));
  writeFileSync(`${dir}/${name}.wav`, pcm);
  console.log(name.padEnd(10), `${(x.length / d.RATE).toFixed(2)}s peak ${peak.toFixed(2)} at ${((at * 1000) / d.RATE).toFixed(0)}ms rms ${Math.sqrt(e / x.length).toFixed(3)} loudest ${loudest(x).toFixed(1)} phone ${loudest(highPass(highPass(x, 400), 400)).toFixed(1)}dB zero-cross ${Math.round((zc * d.RATE) / x.length / 2)}Hz bad ${bad} ${ms.toFixed(1)}ms`);
}
console.log('total', total.toFixed(0), 'ms');
