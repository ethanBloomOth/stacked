// Curves and small maths shared by the mesh builder and the detail-map builder. Everything is in centimetres.
export type V2 = [number, number];
export type V3 = [number, number, number];

export const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Minimum of two heights with the corner between them rounded off. */
export const softMin = (a: number, b: number, k: number): number => { const h = clamp(0.5 + (0.5 * (b - a)) / k); return lerp(b, a, h) - k * h * (1 - h); };
export const norm = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

const hash = (x: number, y: number): number => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Smooth noise in -1..1. */
export function noise(x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v) * 2 - 1;
}

/** A closed curve on the ground plane, sampled finely enough to measure against. Runs anticlockwise in (x, z). */
export class Loop {
  readonly at: number[] = [0];       // distance along the curve at each point
  private grid?: { x0: number; z0: number; n: number; m: number; step: number; d: Float32Array };
  constructor(readonly pts: V2[]) { for (let i = 1; i <= pts.length; i++) { const a = pts[i - 1]!, b = pts[i % pts.length]!; this.at.push(this.at[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1])); } }
  get length(): number { return this.at[this.pts.length]!; }

  /** `d` is the distance inside the curve (negative outside), `s` how far along it the nearest point is. */
  nearest(x: number, z: number): { d: number; s: number } {
    const P = this.pts, n = P.length;
    let best = Infinity, s = 0, side = 1;
    for (let i = 0; i < n; i++) {
      const a = P[i]!, b = P[(i + 1) % n]!, ex = b[0] - a[0], ez = b[1] - a[1], t = clamp(((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez)), dx = x - a[0] - ex * t, dz = z - a[1] - ez * t, q = dx * dx + dz * dz;
      if (q < best) { best = q; s = this.at[i]! + t * Math.hypot(ex, ez); side = ex * dz - ez * dx; }
    }
    return { d: Math.sqrt(best) * (side >= 0 ? 1 : -1), s };
  }
  /** The same distance from a 0.5 mm grid, for the millions of lookups a texture needs. */
  depth(x: number, z: number): number {
    const step = 0.05, g = (this.grid ??= this.measure(step)), u = clamp((x - g.x0) / step, 0, g.n - 1.001), v = clamp((z - g.z0) / step, 0, g.m - 1.001), i = Math.floor(u), j = Math.floor(v), k = j * g.n + i;
    return lerp(lerp(g.d[k]!, g.d[k + 1]!, u - i), lerp(g.d[k + g.n]!, g.d[k + g.n + 1]!, u - i), v - j);
  }
  private measure(step: number) {
    const xs = this.pts.map((p) => p[0]), zs = this.pts.map((p) => p[1]), pad = 5, x0 = Math.min(...xs) - pad, z0 = Math.min(...zs) - pad, n = Math.ceil((Math.max(...xs) + pad - x0) / step), m = Math.ceil((Math.max(...zs) + pad - z0) / step), d = new Float32Array(n * m);
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) d[j * n + i] = this.nearest(x0 + i * step, z0 + j * step).d;
    return { x0, z0, n, m, step, d };
  }
  /** The stretch of curve between two distances along it. `to` may run past the end and wrap round. */
  slice(from: number, to: number): V2[] {
    const L = this.length, n = this.pts.length, at = (s: number): V2 => {
      const u = ((s % L) + L) % L;
      let i = n - 1;
      while (i > 0 && this.at[i]! > u) i--;
      const a = this.pts[i]!, b = this.pts[(i + 1) % n]!, t = (u - this.at[i]!) / (this.at[i + 1]! - this.at[i]!);
      return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
    };
    return Array.from({ length: 401 }, (_, k) => at(lerp(from, to, k / 400)));
  }
}

/** A closed smooth curve through the given points, resampled evenly. */
export function through(ctrl: V2[], count = 480): Loop {
  const n = ctrl.length, dense: V2[] = [];
  for (let i = 0; i < n; i++) {
    const p = [ctrl[(i + n - 1) % n]!, ctrl[i]!, ctrl[(i + 1) % n]!, ctrl[(i + 2) % n]!], t = [0, 0, 0, 0];
    for (let k = 1; k < 4; k++) t[k] = t[k - 1]! + Math.sqrt(Math.hypot(p[k]![0] - p[k - 1]![0], p[k]![1] - p[k - 1]![1]));
    const mix = (a: V2, b: V2, ta: number, tb: number, u: number): V2 => [lerp(a[0], b[0], (u - ta) / (tb - ta)), lerp(a[1], b[1], (u - ta) / (tb - ta))];
    for (let k = 0; k < 24; k++) {
      const u = lerp(t[1]!, t[2]!, k / 24), a = mix(p[0]!, p[1]!, t[0]!, t[1]!, u), b = mix(p[1]!, p[2]!, t[1]!, t[2]!, u), c = mix(p[2]!, p[3]!, t[2]!, t[3]!, u);
      dense.push(mix(mix(a, b, t[0]!, t[2]!, u), mix(b, c, t[1]!, t[3]!, u), t[1]!, t[2]!, u));
    }
  }
  const raw = new Loop(dense), pts = spread(raw.slice(0, raw.length * (1 - 1 / count)), count, 0);
  for (let k = 0; k < 40; k++) for (const f of [0.5, -0.52]) {      // smooth, then swell back, so it keeps its size
    const q = pts.map((p) => [...p] as V2);
    q.forEach((p, i) => { const a = q[(i + count - 1) % count]!, b = q[(i + 1) % count]!; pts[i] = [p[0] + f * ((a[0] + b[0]) / 2 - p[0]), p[1] + f * ((a[1] + b[1]) / 2 - p[1])]; });
  }
  return new Loop(pts);
}
/** An outline from a table of [millimetres from the front edge, full width in millimetres]. */
export function outline(table: V2[], length: number): Loop {
  const top = table.map(([x, w]): V2 => [x / 10 - length / 2, w / 20]);
  return through([...top, ...top.slice(1, -1).reverse().map(([x, z]): V2 => [x, -z])].reverse());
}
/** A stretched oval, squarer than an ellipse, pinched a little at the waist. */
export function oval(a: number, b: number, n: number, pinch = 0): Loop {
  return through(Array.from({ length: 72 }, (_, i): V2 => {
    const t = (i / 72) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), x = a * Math.sign(c) * Math.abs(c) ** (2 / n);
    return [x, b * Math.sign(s) * Math.abs(s) ** (2 / n) * (1 - pinch * Math.exp(-((x / (a * 0.45)) ** 2)))];
  }));
}
/** A polyline whose corners are replaced by arcs. Each point is [x, z, radius]. */
export function rounded(points: [number, number, number][]): V2[] {
  const out: V2[] = [];
  points.forEach(([x, z, r], i) => {
    const a = points[i - 1], b = points[i + 1];
    if (!a || !b || !r) { out.push([x, z]); return; }
    const u = norm([a[0] - x, a[1] - z, 0]), v = norm([b[0] - x, b[1] - z, 0]), half = Math.acos(clamp(u[0] * v[0] + u[1] * v[1], -1, 1)) / 2, run = r / Math.tan(half), m = norm([u[0] + v[0], u[1] + v[1], 0]), c: V2 = [x + (m[0] * r) / Math.sin(half), z + (m[1] * r) / Math.sin(half)];
    const from = Math.atan2(z + u[1] * run - c[1], x + u[0] * run - c[0]);
    let to = Math.atan2(z + v[1] * run - c[1], x + v[0] * run - c[0]);
    if (to - from > Math.PI) to -= Math.PI * 2; else if (from - to > Math.PI) to += Math.PI * 2;
    for (let k = 0; k <= 24; k++) { const t = lerp(from, to, k / 24); out.push([c[0] + Math.cos(t) * r, c[1] + Math.sin(t) * r]); }
  });
  return out;
}
/** An open curve with its last hard bends relaxed. The ends stay where they are. */
export function relaxed(line: V2[], passes: number): V2[] {
  const pts = spread(line, 241, 0);
  for (let k = 0; k < passes; k++) { const q = pts.map((p) => [...p] as V2); for (let i = 1; i < 240; i++) for (const j of [0, 1] as const) pts[i]![j] = (q[i - 1]![j] + 2 * q[i]![j] + q[i + 1]![j]) / 4; }
  return pts;
}
/** Points along an open polyline, evenly spaced but gathered where it bends. */
export function spread(line: V2[], count: number, gather = 1.6): V2[] {
  const at = [0], heading = (i: number): number => Math.atan2(line[i]![1] - line[i - 1]![1], line[i]![0] - line[i - 1]![0]);
  for (let i = 1; i < line.length; i++) at.push(at[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]) + (i > 1 ? gather * Math.abs(Math.sin(heading(i) - heading(i - 1))) : 0));
  return Array.from({ length: count }, (_, k) => {
    const s = (at[at.length - 1]! * k) / (count - 1);
    let i = 1;
    while (i < at.length - 1 && at[i]! < s) i++;
    const t = clamp((s - at[i - 1]!) / (at[i]! - at[i - 1]! || 1)), a = line[i - 1]!, b = line[i]!;
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  });
}
