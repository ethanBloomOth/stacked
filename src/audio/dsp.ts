// Every sound in the game, synthesised as plain samples. No files, no browser API: scripts can render and measure them.
export const RATE = 32000;
const TAU = Math.PI * 2;

export function noiseSource(seed: number): () => number {
  let s = Math.imul(seed + 1, 2654435761) >>> 0 || 1;      // small seeds are spread out first, or their first few numbers all come out alike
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
  const k = 1 / q;
  let lo = 0, bp = 0, g = 0;
  for (let i = 0; i < x.length; i++) {
    if (i % 16 === 0) g = Math.tan((Math.PI * Math.min(cutoff(i / RATE), RATE * 0.45)) / RATE);      // twice a millisecond is as smooth as every sample, and a tangent is the dearest thing in here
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
/** Sets the peak, or with 0 leaves the level alone, and closes the end. */
function finish(x: Float32Array, peak: number): Float32Array {
  let m = 1e-6;
  if (peak) for (const v of x) m = Math.max(m, Math.abs(v)); else m = peak = 1;
  const fade = Math.min(x.length, Math.floor(0.012 * RATE));
  for (let i = 0; i < x.length; i++) x[i] = (x[i]! / m) * peak * (i > x.length - fade ? (x.length - i) / fade : 1);
  return x;
}

/** Leans on a sound until its peaks round over: more body for the same peak, and low notes a small speaker can still suggest. */
const press = (x: Float32Array, drive: number): Float32Array => { let m = 1e-6; for (const v of x) m = Math.max(m, Math.abs(v)); for (let i = 0; i < x.length; i++) x[i] = Math.tanh((x[i]! / m) * drive); return x; };

/** Makes a set of recordings equally loud where it counts: the loudest 40 ms of what is above 400 Hz comes out at `level`, whatever is under it. */
function even(x: Float32Array, level: number): Float32Array {
  const p = filter(x, 'hp', () => 400, 0.7), n = Math.round(0.04 * RATE); let e = 0, most = 1e-9;
  for (let i = 0; i < p.length; i++) { e += p[i]! ** 2 - (i >= n ? p[i - n]! ** 2 : 0); most = Math.max(most, e / n); }
  const g = level / Math.sqrt(most); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i]! * g);
  return x;
}

/** Tiny catches and let-gos, so noise is heard as fibres moving over each other and not as hiss. `often` is how many a second. */
function fibres(x: Float32Array, rnd: () => number, often: number, floor: number): void {
  let g = 0; const p = 1 - (2 * often) / RATE;
  for (let i = 0; i < x.length; i++) { if (rnd() > p) g = 0.35 + 0.65 * Math.abs(rnd()); g *= 0.991; x[i]! *= floor + g; }
}

// Eight ways for a pad to come down. Seconds for the cotton to give, weight, note of the weight, card in the middle of it, crushed fibre, how long that trails, its brightness, and a second touch: when, and how hard.
const PADS = [
  [0.009, 1.0, 330, 0.5, 0.70, 0.055, 2700, 0, 0],
  [0.012, 0.3, 250, 0.1, 1.10, 0.085, 1800, 0, 0],
  [0.006, 0.8, 520, 1.1, 0.42, 0.035, 4600, 0.062, 0.6],
  [0.010, 0.7, 290, 0.3, 0.95, 0.060, 3400, 0.094, 0.8],
  [0.008, 1.25, 230, 0.2, 0.60, 0.045, 1700, 0, 0],
  [0.011, 0.3, 420, 0.3, 0.95, 0.095, 4200, 0.045, 0.35],
  [0.005, 1.3, 600, 1.3, 0.40, 0.030, 2100, 0, 0],
  [0.012, 1.1, 240, 0.1, 0.70, 0.070, 5200, 0.120, 0.5],
] as const;
/**
 * A pad landing: cotton giving way, not a knock. The weight is a short soft push at 250 to 450 Hz with no note of its own, and as much again is
 * crushed fibre, 1.5 to 7 kHz, that starts with the touch and goes on whispering after the weight has stopped.
 */
export function thud(seed: number): Float32Array {
  const [give, weight, note, card, crush, trail, bright, again, half] = PADS[seed % PADS.length]!, rnd = noiseSource(seed * 97 + 11), out = buf(0.36), low = buf(0.36), high = buf(0.36);
  const swell = (t: number, a: number): number => (t < 0 ? 0 : t < a ? Math.sin((Math.PI / 2) * (t / a)) : 1), gone = (t: number, rate: number): number => Math.exp(-Math.max(0, t - give) * rate);
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE, u = t - again, two = again ? half * swell(u, give * 0.7) : 0;
    low[i] = rnd() * (swell(t, give) * gone(t, 36) + two * Math.exp(-u * 44));
    high[i] = rnd() * (swell(t, give) * (0.7 * gone(t, 50) + 0.42 * Math.exp(-t / trail)) + two * 0.8 * Math.exp(-u * 40));
  }
  mix(out, filter(low, 'bp', (t) => note * (0.8 + 0.7 * Math.exp(-t * 30)), 0.7), 0, 2.3 * weight);
  mix(out, filter(low, 'bp', (t) => 1050 - 1500 * t, 0.8), 0, card);
  let ph = 0;
  for (let i = 0; i < out.length; i++) { const t = i / RATE; ph += (92 + 90 * Math.exp(-t * 38)) / RATE; out[i]! += Math.sin(TAU * ph) * swell(t, give) * gone(t, 28) * 0.34 * weight; }
  press(out, 1.3);
  fibres(high, rnd, 420, 0.4);
  mix(out, filter(filter(high, 'hp', () => bright * 0.5, 0.7), 'lp', () => bright * 1.7, 0.7), 0, 0.95 * crush);
  return finish(even(out, 0.2), 0);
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

/** Hollow applicator tube tapped on something: short, dry, two clear tube modes. Where it is struck decides which of them is heard. */
export function click(seed: number): Float32Array {
  const rnd = noiseSource(seed), out = buf(0.16), d = 1 + rnd() * 0.07, some = (): number => 0.55 + 0.9 * Math.abs(rnd());
  mode(out, 0, 1180 * d, 0.013, some()); mode(out, 0, 2460 * d, 0.009, 0.7 * some()); mode(out, 0, 3920 * d, 0.005, 0.42 * some()); mode(out, 0, 610 * d, 0.02, 0.5 * some());
  const tick = 0.014 + Math.abs(rnd()) * 0.026, soft = 0.4 + 0.8 * Math.abs(rnd());
  mode(out, tick, 1320 * d, 0.01, 0.36 * soft); mode(out, tick, 2700 * d, 0.006, 0.22 * soft);
  for (let i = 0; i < 0.003 * RATE; i++) out[i]! += rnd() * 0.5 * (1 - i / (0.003 * RATE));
  return finish(out, 0.7);
}

/** Joins the second half of a sound twice as long to its own beginning, so it can go round for ever. */
function loop(long: Float32Array): Float32Array {
  const n = long.length >> 1, out = long.slice(n), x = Math.floor(0.08 * RATE);
  for (let i = 0; i < x; i++) { const a = i / x; out[n - x + i] = out[n - x + i]! * (1 - a) + long[n - x + i]! * a; }
  let m = 0; for (const v of out) m = Math.max(m, Math.abs(v));
  return out.map((v) => (v / m) * 0.8);
}
/** A hollow tube rolling. Rib ticks at a steady spacing, so speed is audible as pitch and rhythm. */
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
  return loop(long);
}
/** A lot of cotton on its way down at once: a soft rush that heaves, under the knocks. */
export function slideLoop(): Float32Array {
  const sec = 1.7, rnd = noiseSource(31), long = buf(sec * 2), raw = buf(sec * 2);
  for (let i = 0; i < raw.length; i++) { const w = (TAU * i) / RATE / sec; raw[i] = rnd() * (0.62 + 0.2 * Math.sin(w * 5) + 0.18 * Math.sin(w * 13 + 1)); }
  fibres(raw, rnd, 260, 0.45);
  mix(long, filter(raw, 'bp', () => 640, 0.6), 0, 1.2); mix(long, filter(raw, 'bp', () => 2400, 0.7), 0, 0.3); mix(long, filter(raw, 'lp', () => 130, 0.8), 0, 0.9);
  return loop(long);
}

/** One slip of something wooden under strain: a tick that rings in its body, `p` times the size of it. */
function slip(out: Float32Array, at: number, p: number, amp: number, edge: number, rnd: () => number): void {
  for (const [f, d, a] of [[318, 0.013, 0.7], [547, 0.011, 1], [893, 0.008, 0.8], [1420, 0.006, 0.4 + 0.4 * edge], [2280, 0.003, 0.12 + 0.2 * edge]] as const) mode(out, at, f * p, d, a * amp * (0.7 + 0.6 * Math.abs(rnd())));
  for (let i = Math.floor(at * RATE), n = 0; n < 50 && i < out.length; i++, n++) out[i]! += rnd() * 0.3 * amp * (1 - n / 50);      // and the rasp of it letting go
}
/**
 * Something wooden about to give: it holds, slips, holds. The slips stay far enough apart to be counted, 9 to 28 a second, and the more it leans
 * the closer they come and the smaller and tighter the thing sounds. `seed` picks one of four ways to pull: harder, slackening, up and back, or two short pulls.
 */
export function creak(seed: number, tension: number): Float32Array {
  const way = seed % 4, rnd = noiseSource(seed * 31 + 7), sec = 0.42 + 0.3 * tension + 0.12 * Math.abs(rnd()), out = buf(sec + 0.09), p = 0.86 + 0.5 * tension + rnd() * 0.05;
  for (let t = 0.004; t < sec;) {
    const k = t / sec, pull = way === 0 ? 0.35 + 0.65 * k : way === 1 ? 1 - 0.65 * k : way === 2 ? 0.35 + 0.65 * Math.sin(Math.PI * k) : 0.4 + 0.6 * Math.abs(Math.sin(TAU * k * 0.95));
    slip(out, t, p * (0.86 + 0.28 * pull), (0.3 + 0.7 * pull) * Math.min(1, k * 7, (1 - k) * 5 + 0.15) * (0.6 + 0.4 * Math.abs(rnd())), tension, rnd);
    t += (1 + 0.38 * rnd()) / (8 + (6 + 14 * tension) * pull);
  }
  return finish(out, 0.75);
}
// Three beams. How big each is, how long after the first crack it gives again and how hard, and its groan: the size it starts at, how far that sinks, slips a second, and for how long.
const BEAMS = [
  [1, 0.038, 0.6, 1.5, 0.62, 31, 0.51],
  [0.86, 0.061, 0.9, 1.22, 0.42, 25, 0.55],
  [1.14, 0.024, 0.45, 1.78, 0.95, 38, 0.43],
] as const;
/** The second alarm: a beam gives. One hard crack, and what is left of it groans downwards. Nothing else in the game sounds like it. */
export function crack(seed: number): Float32Array {
  const [size, gap, again, from, sink, often, long] = BEAMS[seed % BEAMS.length]!, rnd = noiseSource(404 + seed), out = buf(0.72), raw = buf(0.72);
  for (let i = 0; i < raw.length; i++) { const t = i / RATE, u = t - gap; raw[i] = rnd() * (Math.min(1, t / 0.0008) * Math.exp(-t * 62) + (u > 0 ? again * Math.exp(-u * 70) : 0)); }
  mix(out, filter(raw, 'bp', (t) => (1150 + 700 * Math.exp(-t * 50)) * size, 0.8), 0, 2);
  for (const [f, d, a] of [[742, 0.022, 0.5], [1187, 0.016, 0.55], [1873, 0.01, 0.4]] as const) { mode(out, 0, f * size, d, a); mode(out, gap, f * size * 0.91, d, a * again); }
  press(out, 2.6);
  for (let t = gap + 0.052, on = t; t < on + long;) { const k = (t - on) / long; slip(out, t, from - sink * k, 0.62 * (1 - k) ** 0.6, 0.6, rnd); t += (1 + 0.2 * rnd()) / (often * (1 - 0.55 * k)); }
  return finish(even(out, 0.28), 0);
}

/** The steel box everything stands on, struck from above. Short, because it is full of stock. */
export function cabinet(): Float32Array {
  const rnd = noiseSource(8), out = buf(0.4), raw = buf(0.4);
  for (let i = 0; i < raw.length; i++) { const t = i / RATE; raw[i] = rnd() * Math.min(1, t / 0.003) * Math.exp(-t * 40); }
  mix(out, filter(raw, 'lp', () => 900, 0.8), 0, 1.6);
  for (const [f, d, a] of [[87, 0.06, 0.6], [139, 0.05, 0.5], [223, 0.04, 0.5], [471, 0.03, 0.6], [633, 0.024, 0.55], [1010, 0.016, 0.4], [1490, 0.009, 0.2]] as const) mode(out, 0.002, f, d, a);
  return finish(out, 0.8);
}

/** A clean landing: a felt mallet on a wooden bar. Soft at the front, so it reads as the tail of the landing and not a second hit. The last note of a phrase is left to `ring`. */
export function chime(freq: number, ring: number): Float32Array {
  const out = buf(0.75 + 0.8 * ring), long = 1 + 1.4 * ring;
  mode(out, 0, freq, 0.15 * long, 1); mode(out, 0, freq * 2.003, 0.08 * long, 0.2); mode(out, 0, freq * 3.93, 0.03, 0.1); mode(out, 0, freq * 0.5, 0.13 * long, 0.26);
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
 * The lot coming down on a vending machine. What a phone can play loud is between 500 and 2000 Hz, so that is where the slam is: cotton, steel and plastic all at once,
 * five blows in half a second and no part of it ringing long enough to be a note. The floor going under it, 50 to 150 Hz, is for headphones. What clatters after it is the pile itself: see `knock`.
 */
export function crash(): Float32Array {
  const rnd = noiseSource(1234), out = buf(1.6), raw = buf(1.6), blows = [[0, 1], [0.075, 0.6], [0.165, 0.7], [0.29, 0.42], [0.44, 0.3]] as const;
  for (let i = 0; i < raw.length; i++) {
    const t = i / RATE; let e = 0.34 * Math.min(1, t / 0.0015) * Math.exp(-t * 3.6);
    for (const [at, hard] of blows) if (t > at) e += hard * Math.min(1, (t - at) / 0.0015) * Math.exp(-(t - at) * 19);
    raw[i] = rnd() * e;
  }
  mix(out, filter(raw, 'bp', (t) => 700 + 900 * Math.exp(-t * 14), 0.6), 0, 2.2);
  mix(out, filter(raw, 'bp', () => 1700, 0.8), 0, 1.1);
  for (let k = 0; k < 16; k++) mode(out, 0.002 + blows[k % 4]![0] + 0.02 * Math.abs(rnd()), 420 * 1.12 ** (k + 0.6 * rnd()), 0.02 + 0.02 * Math.abs(rnd()), 0.5 * blows[k % 4]![1]);
  press(out, 6); boom(out, 0.03, 1.1, 1.05); press(out, 2);
  return finish(out, 0.98);
}
/** Weight arriving on a floor: a push that sinks from 120 to 50 Hz, rough enough not to be a note. */
function boom(out: Float32Array, at: number, amp: number, long: number): void {
  const rnd = noiseSource(77), raw = buf(long); let ph = 0;
  for (let i = 0; i < raw.length; i++) { const t = i / RATE, e = Math.min(1, t / 0.012) * Math.exp((-t * 5) / long); ph += (50 + 72 * Math.exp(-t * 11)) / RATE; raw[i] = (Math.sin(TAU * ph) * 0.7 + rnd() * 1.6) * e; }
  mix(out, filter(raw, 'lp', () => 125, 0.9), at, amp);
}
/** And the rest of it, finding the floor: no slam, a darker, longer spill of soft weights, one on another and further and further apart. */
export function heap(): Float32Array {
  const rnd = noiseSource(4321), out = buf(2.1), raw = buf(2.1);
  for (let i = 0; i < raw.length; i++) { const t = i / RATE; raw[i] = 0.25 * Math.min(1, t / 0.03) * Math.exp(-t * 3.4); }
  for (let at = 0; at < 1.6; at += (0.045 + 0.13 * at) * (0.35 + 1.3 * Math.abs(rnd()))) {
    const hard = Math.exp(-at * 1.1) * (0.6 + 0.4 * Math.abs(rnd())), soft = 20 + 16 * Math.abs(rnd()), from = Math.floor(at * RATE);
    for (let i = 0; i < 0.22 * RATE; i++) { const t = i / RATE; raw[from + i]! += hard * Math.min(1, t / 0.008) * Math.exp(-t * soft); }
  }
  for (let i = 0; i < raw.length; i++) raw[i]! *= rnd();
  mix(out, filter(raw, 'lp', () => 210, 0.8), 0, 3.6);
  fibres(raw, rnd, 260, 0.4);
  mix(out, filter(filter(raw, 'lp', () => 1500, 0.7), 'bp', (t) => 430 + 330 * Math.exp(-t * 4), 0.7), 0, 2.6);
  for (const [at, hard] of [[0, 0.4], [0.3, 0.26]] as const) boom(out, at, hard, 0.5);
  press(out, 2.2);
  return finish(out, 0.95);
}
