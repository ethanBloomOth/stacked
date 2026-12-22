// Every sound in the game, synthesised as plain samples. No files, no browser API: scripts can render and measure them.
export const RATE = 32000;
const TAU = Math.PI * 2;

export function noiseSource(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 2147483648 - 1; };
}
const buf = (sec: number) => new Float32Array(Math.ceil(sec * RATE));

/** Two-pole resonator: one ringing mode of a struck object. */
function mode(out: Float32Array, at: number, freq: number, decay: number, amp: number): void {
  const n0 = Math.floor(at * RATE);
  const r = Math.exp(-1 / (decay * RATE));
  const c = 2 * r * Math.cos((TAU * freq) / RATE);
  let y1 = 0, y2 = -amp * Math.sin((TAU * freq) / RATE);
  const end = Math.min(out.length, n0 + Math.floor(decay * 7 * RATE));
  for (let i = n0; i < end; i++) { const y = c * y1 - r * r * y2; y2 = y1; y1 = y; out[i]! += y; }
}

/** State-variable filter over a buffer, cutoff may move. */
function filter(x: Float32Array, kind: 'lp' | 'bp' | 'hp', cutoff: (t: number) => number, q: number): Float32Array {
  const out = new Float32Array(x.length);
  let lo = 0, bp = 0;
  for (let i = 0; i < x.length; i++) {
    const g = Math.tan((Math.PI * Math.min(cutoff(i / RATE), RATE * 0.45)) / RATE);
    const k = 1 / q;
    const hp = (x[i]! - (g + k) * bp - lo) / (1 + g * (g + k));
    const b = g * hp + bp; bp = g * hp + b;
    const l = g * b + lo; lo = g * b + l;
    out[i] = kind === 'lp' ? l : kind === 'hp' ? hp : b * k;
  }
  return out;
}
function mix(into: Float32Array, x: Float32Array, at = 0, gain = 1): void {
  const o = Math.floor(at * RATE);
  for (let i = 0; i < x.length && i + o < into.length; i++) into[i + o]! += x[i]! * gain;
}
function finish(x: Float32Array, peak: number): Float32Array {
  let m = 1e-6;
  for (const v of x) m = Math.max(m, Math.abs(v));
  const fade = Math.min(x.length, Math.floor(0.012 * RATE));
  for (let i = 0; i < x.length; i++) x[i] = (x[i]! / m) * peak * (i > x.length - fade ? (x.length - i) / fade : 1);
  return x;
}

/** Leans on a sound until its peaks round over: more body for the same peak, and low notes a small speaker can still suggest. */
const press = (x: Float32Array, drive: number): Float32Array => { let m = 1e-6; for (const v of x) m = Math.max(m, Math.abs(v)); for (let i = 0; i < x.length; i++) x[i] = Math.tanh((x[i]! / m) * drive); return x; };

/** Cotton landing on cotton: a low padded thump under a cluster of tiny fibre crackles. */
export function rustle(seed: number, sec = 0.34): Float32Array {
  const rnd = noiseSource(seed), out = buf(sec), raw = buf(sec);
  for (let i = 0; i < raw.length; i++) {
    const t = i / RATE;
    raw[i] = rnd() * (Math.exp(-t * 34) * 0.9 + 0.32 * Math.exp(-Math.abs(t - 0.07) * 26));
  }
  let g = 0;
  for (let i = 0; i < raw.length; i++) { if (rnd() > 0.986) g = 0.4 + 0.6 * Math.abs(rnd()); g *= 0.992; raw[i]! *= 0.35 + g; }
  mix(out, filter(raw, 'bp', (t) => 3400 - 5200 * t, 0.7), 0, 1);
  mix(out, filter(raw, 'lp', () => 620, 0.8), 0, 1.5);
  for (let i = 0; i < out.length; i++) { const t = i / RATE; out[i]! += Math.sin(TAU * (92 * t + 2.2 * (1 - Math.exp(-t * 40)))) * Math.exp(-t * 30) * 0.62; }
  return finish(out, 0.8);
}

/**
 * A pad landing. The weight sits at 200 to 500 Hz, where a phone's speaker can still move air, with a low push under it
 * for headphones and a breath of crushed fibre on top. It is over in a fifth of a second.
 */
export function thud(seed: number): Float32Array {
  const rnd = noiseSource(seed), out = buf(0.28), raw = buf(0.28), d = 1 + rnd() * 0.05;
  for (let i = 0; i < raw.length; i++) { const t = i / RATE; raw[i] = rnd() * Math.min(1, t / 0.004) * (Math.exp(-t * 26) + 0.1 * Math.exp(-Math.abs(t - 0.08) * 40)); }
  mix(out, filter(raw, 'bp', (t) => 330 + 300 * Math.exp(-t * 30), 0.9), 0, 2);
  mix(out, filter(raw, 'bp', (t) => 1100 - 2000 * t, 0.8), 0, 0.42);
  let ph = 0;
  for (let i = 0; i < out.length; i++) { const t = i / RATE; ph += ((112 + 130 * Math.exp(-t * 40)) * d) / RATE; out[i]! += Math.sin(TAU * ph) * Math.min(1, t / 0.005) * Math.exp(-t * 25) * 0.4; }
  mode(out, 0.002, 318 * d, 0.034, 0.3); mode(out, 0.002, 476 * d, 0.026, 0.2);
  press(out, 1.5);
  let g = 0;
  for (let i = 0; i < raw.length; i++) { if (rnd() > 0.988) g = 0.4 + 0.6 * Math.abs(rnd()); g *= 0.99; raw[i]! *= g; }
  mix(out, filter(raw, 'bp', () => 3000, 0.8), 0, 0.22);
  return finish(out, 0.86);
}

/** A liner landing: thin and flat. One dry papery slap, then the far end catching up. */
export function slap(seed: number): Float32Array {
  const rnd = noiseSource(seed), out = buf(0.17), raw = buf(0.17), late = 0.044 + rnd() * 0.006;
  for (let i = 0; i < raw.length; i++) { const t = i / RATE, u = t - late; raw[i] = rnd() * (Math.min(1, t / 0.0012) * Math.exp(-t * 78) + (u > 0 ? 0.34 * Math.min(1, u / 0.002) * Math.exp(-u * 90) : 0)); }
  mix(out, filter(raw, 'bp', (t) => 1300 + 900 * Math.exp(-t * 60), 0.75), 0, 1);
  mix(out, filter(raw, 'bp', () => 520, 1.1), 0, 1);
  press(out, 1.8);
  return finish(out, 0.7);
}

/** Hollow applicator tube tapped on something: short, dry, two clear tube modes. */
export function click(seed: number): Float32Array {
  const rnd = noiseSource(seed), out = buf(0.16), d = 1 + rnd() * 0.05;
  mode(out, 0, 1180 * d, 0.013, 1); mode(out, 0, 2460 * d, 0.009, 0.7); mode(out, 0, 3920 * d, 0.005, 0.42); mode(out, 0, 610 * d, 0.02, 0.5);
  const tick = 0.018 + Math.abs(rnd()) * 0.012;
  mode(out, tick, 1320 * d, 0.01, 0.36); mode(out, tick, 2700 * d, 0.006, 0.22);
  for (let i = 0; i < 0.003 * RATE; i++) out[i]! += rnd() * 0.5 * (1 - i / (0.003 * RATE));
  return finish(out, 0.7);
}

/** Seamless loop of a hollow tube rolling. Rib ticks at a steady spacing, so speed is audible as pitch and rhythm. */
export function rollLoop(): Float32Array {
  const sec = 1.2, rnd = noiseSource(77), long = buf(sec * 2), raw = buf(sec * 2);
  const ticks = 14;
  for (let k = 0; k < ticks * 2; k++) {
    const at = (k * sec) / ticks, amp = 0.55 + 0.45 * ((k * 5) % ticks) / ticks;
    mode(long, at, 410, 0.028, amp); mode(long, at, 655, 0.02, amp * 0.8); mode(long, at, 1290, 0.008, amp * 0.35);
  }
  for (let i = 0; i < raw.length; i++) raw[i] = rnd() * (0.7 + 0.3 * Math.sin((TAU * i) / RATE * (ticks / sec)));
  mix(long, filter(raw, 'bp', () => 430, 3.2), 0, 0.5);
  mix(long, filter(raw, 'lp', () => 150, 0.9), 0, 0.7);
  const n = Math.floor(sec * RATE), out = new Float32Array(n), x = Math.floor(0.08 * RATE);
  for (let i = 0; i < n; i++) out[i] = long[n + i]!;
  for (let i = 0; i < x; i++) { const a = i / x; out[n - x + i] = out[n - x + i]! * (1 - a) + long[n - x + i]! * a; }
  let m = 0; for (const v of out) m = Math.max(m, Math.abs(v));
  return out.map((v) => (v / m) * 0.8);
}

/** Stick-slip creak: irregular pulses that catch and let go, ringing through a hollow body. */
export function creak(seed: number, tension: number): Float32Array {
  const rnd = noiseSource(seed), sec = 0.34 + 0.5 * tension, exc = buf(sec), out = buf(sec);
  let phase = 0, wander = 0;
  for (let i = 0; i < exc.length; i++) {
    const t = i / exc.length;
    wander += (rnd() * 0.5 - wander) * 0.004;
    const f = (34 + 46 * tension) * (0.7 + 0.9 * Math.sin(Math.PI * Math.pow(t, 0.7)) + wander * 3);
    phase += f / RATE;
    if (phase >= 1) { phase -= 1 + rnd() * 0.16; exc[i] = 0.6 + 0.4 * Math.abs(rnd()); }
    exc[i]! *= Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.02)), 0.6);
  }
  const p = 0.86 + 0.42 * tension + rnd() * 0.05;
  mix(out, filter(exc, 'bp', (t) => 300 * p * (1 + 0.12 * t), 13), 0, 1);
  mix(out, filter(exc, 'bp', (t) => 790 * p * (1 + 0.22 * t), 16), 0, 0.85);
  mix(out, filter(exc, 'bp', (t) => 1710 * p * (1 + 0.3 * t), 14), 0, 0.35 + 0.4 * tension);
  return finish(out, 0.75);
}

/** A clean landing: a felt mallet on a wooden bar. Soft at the front, so it reads as the tail of the landing and not a second hit. */
export function chime(freq: number, sparkle: number): Float32Array {
  const out = buf(0.75);
  mode(out, 0, freq, 0.15, 1); mode(out, 0, freq * 2.003, 0.08, 0.2); mode(out, 0, freq * 3.93, 0.03, 0.1); mode(out, 0, freq * 0.5, 0.13, 0.26);
  if (sparkle > 0) { mode(out, 0.055, freq * 1.5, 0.2, 0.4 * sparkle); mode(out, 0.11, freq * 2, 0.2, 0.34 * sparkle); }
  for (let i = 0, n = 0.006 * RATE; i < n; i++) out[i]! *= i / n;
  return finish(out, 0.62);
}

export function whoosh(): Float32Array {
  const rnd = noiseSource(5), raw = buf(0.26);
  for (let i = 0; i < raw.length; i++) raw[i] = rnd() * Math.pow(Math.sin((Math.PI * i) / raw.length), 2);
  return finish(filter(raw, 'bp', (t) => 500 + 2600 * t, 1.1), 0.4);
}

/**
 * A warning. One knock, then two, then a single note that is held: nobody has to count the third. Each is lower than the last and louder, and
 * the weight is between 600 and 2000 Hz, the part a phone can play loud. The low note under it is for headphones.
 */
export function warn(level: number): Float32Array {
  const last = level >= 3, base = last ? 196 : level === 2 ? 233 : 262, out = buf(last ? 1.25 : 0.7);
  if (!last) {
    for (let k = 0; k < level; k++) {
      const at = k * 0.15;
      mode(out, at, base, 0.1, 0.7); mode(out, at, base * 1.414, 0.07, 0.4);
      mode(out, at, base * 3, 0.085, 0.8 + 0.25 * k); mode(out, at, base * 4.243, 0.06, 0.5 + 0.2 * k); mode(out, at, base * 6.1, 0.03, 0.3);
    }
    press(out, 0.7 + 0.7 * level);
    return finish(out, 0.6 + 0.12 * level);
  }
  // Two reeds a tritone apart, sagging as the breath goes out of them.
  const long = 0.92, notes = [base, base * 1.414], ph = [0, 0];
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE, sag = 1 - 0.055 * Math.max(0, t - 0.5) ** 2 * 6, env = Math.min(1, t / 0.006) * (t < long ? 1 : Math.exp(-(t - long) * 22)) * (0.88 + 0.12 * Math.exp(-t * 9));
    let v = 0;
    notes.forEach((f, n) => { ph[n]! += (f * sag) / RATE; for (let h = 1; h <= 9; h++) v += (Math.sin(TAU * h * ph[n]!) / h ** 0.55) * (h * f > 560 && h * f < 1500 ? 1.5 : 0.6) * (n ? 0.7 : 1); });
    out[i] = v * env;
  }
  mode(out, 0, 588, 0.06, 3); mode(out, 0, 1180, 0.03, 2);
  press(out, 2.4);
  return finish(out, 0.95);
}

/** Leaving the bathroom: a rising open fifth that lands on a wide major ninth. */
export function sting(): Float32Array {
  const out = buf(2.8), root = 220;
  ([[0, 1], [0.12, 1.5], [0.24, 2], [0.36, 3], [0.52, 4], [0.52, 5], [0.52, 4.5]] as const).forEach(([at, r], i) => {
    mode(out, at, root * r, 0.55, i < 4 ? 0.8 : 0.55); mode(out, at, root * r * 2.004, 0.3, 0.22); mode(out, at, root * r * 3.95, 0.09, 0.14);
  });
  mode(out, 0.52, root / 2, 0.6, 0.9);
  return finish(out, 0.75);
}

/** A slide whistle on its way down. It is longer than any fall, because `crash` is what cuts it off. */
export function whistle(): Float32Array {
  const out = buf(2.3), from = 0.2, long = 2.05;
  let ph = 0;
  for (let i = Math.floor(from * RATE); i < (from + long) * RATE && i < out.length; i++) {
    const t = i / RATE - from, f = 1450 * Math.pow(0.17, t / 1.7) * (1 + 0.022 * Math.sin(TAU * 7 * t));
    ph += f / RATE;
    out[i]! += (Math.sin(TAU * ph) + 0.18 * Math.sin(TAU * 2 * ph)) * 0.24 * Math.min(1, t * 14) * Math.min(1, (long - t) * 9);
  }
  return finish(out, 0.5);
}

/**
 * The lot coming down on a vending machine. Its body is between 500 and 2000 Hz, because that is all a phone can play loud: a slam of cotton,
 * the cabinet ringing under it, and everything plastic clattering after. The push underneath is for headphones.
 */
export function crash(): Float32Array {
  const rnd = noiseSource(1234), out = buf(1.5), raw = buf(1.5);
  for (let i = 0; i < raw.length; i++) { const t = i / RATE; raw[i] = rnd() * Math.min(1, t / 0.0015) * (t < 0.05 ? 1 : 0.8 * Math.exp(-(t - 0.05) * 11) + 0.2 * Math.exp(-(t - 0.05) * 3.4)); }
  mix(out, filter(raw, 'bp', (t) => 720 + 900 * Math.exp(-t * 14), 0.7), 0, 2.2);
  mix(out, filter(raw, 'bp', () => 1700, 0.9), 0, 1.1);
  for (const [f, d, a] of [[548, 0.17, 0.75], [871, 0.13, 0.6], [1393, 0.09, 0.5], [1930, 0.06, 0.32]] as const) mode(out, 0.002, f, d, a);
  press(out, 8);
  for (let k = 0; k < 13; k++) mix(out, k % 4 === 3 ? slap(60 + k) : click(500 + k), 0.12 + 0.7 * (k / 13) ** 1.4 + Math.abs(rnd()) * 0.03, (0.6 - 0.035 * k) * (0.7 + 0.3 * Math.abs(rnd())));
  for (let i = 0; i < out.length; i++) { const t = i / RATE; out[i]! += Math.sin(TAU * (54 * t + 1.6 * (1 - Math.exp(-t * 22)))) * Math.exp(-t * 7) * 0.32 * Math.min(1, t / 0.02); }
  return finish(out, 0.98);
}
