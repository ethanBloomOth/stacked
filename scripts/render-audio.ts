// Renders the synthesised sounds to WAV and prints level, length, brightness and cost, so they can be checked without a phone.
import { writeFileSync } from 'node:fs';
import * as d from '../src/audio/dsp';
const dir = process.argv[2]!;
const all: Record<string, () => Float32Array> = { rustle: () => d.rustle(11), click: () => d.click(23), roll: d.rollLoop, creakLow: () => d.creak(41, 0.1), creakHigh: () => d.creak(62, 1), chime1: () => d.chime(659.25, 0), chime6: () => d.chime(1318.5, 1), whoosh: d.whoosh, warn3: () => d.warn(3), sting: d.sting, collapse: d.collapse };
let total = 0;
for (const [name, make] of Object.entries(all)) {
  const t0 = performance.now(), x = make(), ms = performance.now() - t0; total += ms;
  let e = 0, peak = 0, zc = 0, bad = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i]!; if (!Number.isFinite(v)) bad++; e += v * v; peak = Math.max(peak, Math.abs(v)); if (i && v * x[i - 1]! < 0) zc++; }
  const pcm = Buffer.alloc(44 + x.length * 2);
  pcm.write('RIFF', 0); pcm.writeUInt32LE(36 + x.length * 2, 4); pcm.write('WAVEfmt ', 8); pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22); pcm.writeUInt32LE(d.RATE, 24); pcm.writeUInt32LE(d.RATE * 2, 28); pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36); pcm.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => pcm.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(v * 32767))), 44 + i * 2));
  writeFileSync(`${dir}/${name}.wav`, pcm);
  console.log(name.padEnd(10), `${(x.length / d.RATE).toFixed(2)}s peak ${peak.toFixed(2)} rms ${Math.sqrt(e / x.length).toFixed(3)} zero-cross ${Math.round((zc * d.RATE) / x.length / 2)}Hz bad ${bad} ${ms.toFixed(1)}ms`);
}
console.log('total', total.toFixed(0), 'ms');
