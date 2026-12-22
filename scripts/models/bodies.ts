// Turns the surfaces in sheets.ts into triangles, and turns the tampon on a lathe. Centimetres.
import { DIM } from '../../src/sim/pieces';
import { LINER, PAD, WING, wingEdge, wingMid, type Sheet } from './sheets';
import { TILES, uvIn, type Tile } from './detail';
import { Sculpt, type Kit } from './mesh';
import { clamp, lerp, norm, smooth, spread, type V2, type V3 } from './shapes';

const E = 0.03;
const slope = (f: (x: number, z: number) => number, x: number, z: number): V2 => [(f(x + E, z) - f(x - E, z)) / (2 * E), (f(x, z + E) - f(x, z - E)) / (2 * E)];
const up = ([gx, gz]: V2): V3 => norm([-gx, 1, -gz]), down = ([gx, gz]: V2): V3 => norm([gx, -1, gz]);

/**
 * Rings run inwards from the cut edge, so the flange, the shoulder and the pressed channels each fall on their own edge
 * loop and stay crisp with very few triangles.
 */
function body(m: Sculpt, s: Sheet, rim: V2[], open: boolean[], inset: number[], back: number[], top: Tile, under: Tile): void {
  const spine = rim.map(([x]): V2 => [x * 0.33, 0]);
  const along = (i: number, f: number): V2 => [lerp(rim[i]![0], spine[i]![0], f), lerp(rim[i]![1], spine[i]![1], f)];
  const reach = (i: number, want: number, depth: (x: number, z: number) => number): V2 => {
    if (want <= 0 && depth === edge) return rim[i]!;
    let a = 0, b = 1;
    for (let k = 0; k < 26; k++) { const f = (a + b) / 2; if (depth(...along(i, f)) < want) a = f; else b = f; }
    return along(i, a);
  };
  const edge = (x: number, z: number): number => s.loop.depth(x, z);
  const outward = rim.map((_, i): V3 => { const a = rim[(i + rim.length - 1) % rim.length]!, b = rim[(i + 1) % rim.length]!; return norm([b[1] - a[1], 0, a[0] - b[0]]); });
  const lipped = (n: V3, i: number): V3 => (open[i] ? norm([n[0] + outward[i]![0] * 0.9, n[1], n[2] + outward[i]![2] * 0.9]) : n);
  const film = (d: number): number => 1 - smooth(s.flange * 0.95, s.flange + 0.35, d);

  const face = (pts: V2[], dip: number, first: boolean): number[] => pts.map(([x, z], i) => {
    const d = edge(x, z), n = up(slope(s.over, x, z));
    return m.add([x, s.over(x, z) - dip, z], first ? lipped(n, i) : n, uvIn(top, x, z), [1, film(d), 0, smooth(s.flange + s.shoulder * 0.6, s.flange + s.shoulder * 1.9, d)]);
  });
  const rows = inset.map((d, k) => face(rim.map((_, i) => reach(i, d, edge)), 0, k === 0));
  for (const c of s.channels) for (const [d, dip] of [[-0.21, 0], [0, c.deep], [0.21, 0]] as const) rows.push(face(rim.map((_, i) => reach(i, d, (x, z) => c.loop.depth(x, z))), dip, false));
  rows.push(face(spine, 0, false));
  for (let k = 1; k < rows.length; k++) m.bridge(rows[k - 1]!, rows[k]!, true);

  const soles = [...back.map((d) => rim.map((_, i) => reach(i, d, edge))), spine].map((pts, k) => pts.map(([x, z], i) => m.add([x, s.under(x, z), z], k ? down(slope(s.under, x, z)) : lipped(down(slope(s.under, x, z)), i), uvIn(under, x, z), [1, 1, 0, 0])));
  for (let k = 1; k < soles.length; k++) m.bridge(soles[k - 1]!, soles[k]!, true);
  const a = rows[0]!, b = soles[0]!;
  for (let i = 0; i < a.length; i++) { const j = (i + 1) % a.length; if (open[i] && open[j]) m.bridge([a[i]!, a[j]!], [b[i]!, b[j]!]); }
}

const SPAN = 19;
export function buildPad(): Sculpt {
  const m = new Sculpt(), L = PAD.loop, z = wingEdge(2)[0]![1], s = (x: number, sz: number): number => L.nearest(x, z * sz).s, N = L.length;
  // Anticlockwise: +z root, round the far end, -z root, round the near end, back to the start.
  const stops = [s(WING.root, 1), s(-WING.root, 1), s(-WING.root, -1), s(WING.root, -1), s(WING.root, 1)];
  for (let i = 1; i < stops.length; i++) while (stops[i]! <= stops[i - 1]!) stops[i]! += N;
  const parts = [SPAN, 24, SPAN, 24].map((n, i) => spread(L.slice(stops[i]!, stops[i + 1]!), n, i & 1 ? 2.5 : 0));
  const rim: V2[] = [], open: boolean[] = [];
  parts.forEach((p, k) => p.slice(0, -1).forEach((q, i) => { rim.push(q); open.push(!!(k & 1) || i === 0); }));
  body(m, PAD, rim, open, [0, 0.75, 0.87, 1.06, 1.5], [0, 0.8, 2.2], TILES.padTop, TILES.padBack);
  wing(m, parts[0]!, wingEdge(SPAN).reverse());
  wing(m, parts[2]!, wingEdge(SPAN).map(([x, zz]): V2 => [x, -zz]));
  m.shade(2.2);
  return m;
}
/** One thin sheet of film with a front, a back and a rounded cut edge. */
function wing(m: Sculpt, root: V2[], tip: V2[]): void {
  tip[0] = root[0]!; tip[SPAN - 1] = root[SPAN - 1]!;                   // the cut runs straight out of the pad's own edge
  const rows = [0, 0.18, 0.42, 0.7, 1], reach = WING.tipZ - WING.rootZ;
  const sides = [1, -1].map((f) => rows.map((v) => root.map((r, i) => {
    const x = lerp(r[0], tip[i]![0], v), z = lerp(r[1], tip[i]![1], v), seam = f > 0 ? PAD.over : PAD.under, free = smooth(0, 1.1, Math.abs(z) - Math.abs(r[1])), g = slope(v ? wingMid : seam, x, z), a = tip[Math.max(0, i - 1)]!, b = tip[Math.min(SPAN - 1, i + 1)]!, out = norm([b[1] - a[1], 0, a[0] - b[0]]);
    let n = f > 0 ? up(g) : down(g);
    if (v === 1) n = norm([n[0] + out[0] * 0.9, n[1], n[2] + out[2] * 0.9]);
    return m.add([x, lerp(seam(r[0], r[1]), wingMid(x, z) + f * lerp(0.05, 0.038, v), free), z], n, uvIn(f > 0 ? TILES.padTop : TILES.padBack, x, z), [1, 1, clamp((Math.abs(z) - Math.abs(r[1])) / reach), 0]);
  })));
  for (const s of sides) for (let k = 1; k < rows.length; k++) m.bridge(s[k - 1]!, s[k]!);
  m.bridge(sides[0]!.at(-1)!, sides[1]!.at(-1)!);
}
export function buildLiner(): Sculpt {
  const m = new Sculpt(), rim = spread(LINER.loop.slice(0, LINER.loop.length), 73, 2.5).slice(0, -1);
  body(m, LINER, rim, rim.map(() => true), [0, 0.47, 0.57, 0.72, 0.97, 1.9], [0, 0.5, 1.6], TILES.linerTop, TILES.linerBack);
  m.shade(1.6);
  return m;
}

const SIDES = 24, PETALS = 6;
const CORD = { length: 5.7, radius: 0.105, sides: 5, rows: 20 };
export function buildTampon(): Sculpt {
  const m = new Sculpt(), D = DIM.tampon, R = D.radius, foot = -(D.barrel + D.plunger) / 2, base = foot + D.plunger, shoulder = base + D.barrel - D.tip - 0.12, crown = base + D.barrel, F = D.plungerRadius;
  // [radius, height]. Starts deep inside the plunger's open end and finishes at the crown.
  const line: V2[] = [[0, foot + 0.9], [0.26, foot + 0.9], [0.27, foot + 0.55], [0.34, foot + 0.16], [0.46, foot + 0.02], [0.53, foot], [F - 0.02, foot + 0.02], [F, foot + 0.06], [F, foot + 0.17], [F - 0.03, foot + 0.215], [0.47, foot + 0.29], [0.4, foot + 0.46], [0.365, foot + 0.75], [0.355, foot + 1.3], [0.355, base + 0.02],
    [0.62, base + 0.02], [R + 0.02, base], [R + 0.055, base + 0.05], [R + 0.055, base + 0.13], [R + 0.01, base + 0.2], [0.665, base + 0.3], [0.655, base + 0.42]];
  for (let k = 0; k < 4; k++) { const y = base + 0.62 + k * 0.33; line.push([0.655, y - 0.105], [0.7, y - 0.05], [0.7, y + 0.05], [0.655, y + 0.105]); }
  line.push([0.655, base + 1.86], [0.7, base + 1.93], [R, base + 2.02], [R, base + 3.4], [R, shoulder]);
  for (const t of [0.16, 0.33, 0.49, 0.64, 0.78, 0.89, 0.96]) line.push([R * Math.cos((t * Math.PI) / 2) ** 0.92, shoulder + (crown - shoulder) * Math.sin((t * Math.PI) / 2)]);

  const seg = line.map((p, i) => { const q = line[i + 1] ?? [0, crown]; return norm([q[1] - p[1], p[0] - q[0], 0]); });
  let prev: number[] | null = null;
  line.forEach(([r, y], i) => {
    const a = seg[Math.max(0, i - 1)]!, b = seg[i]!, crease = i > 0 && a[0] * b[0] + a[1] * b[1] < 0.55;
    for (const n of crease ? [a, b] : [norm([a[0] + b[0], a[1] + b[1], 0])]) {
      const row = Array.from({ length: SIDES }, (_, k) => {
        const th = (k / SIDES) * Math.PI * 2, slit = k % (SIDES / PETALS) === 0 ? 1 : 0, dent = 1 - 0.022 * slit * smooth(shoulder, crown - 0.15, y), c = Math.cos(th), s = Math.sin(th);
        return m.add([r * dent * c, y, r * dent * s], [n[0] * c, n[1], n[0] * s], [0, 0], [1, 0, 0, 0]);
      });
      if (prev && !(crease && n === b)) m.bridge(prev, row, true);
      prev = row;
    }
  });
  const tip = m.add([0, crown, 0], [0, 1, 0], [0, 0], [1, 0, 0, 0]);
  prev!.forEach((v, k) => m.tri(v, prev![(k + 1) % SIDES]!, tip));
  const solid = m.idx.length;

  // The string is modelled straight; the shader hangs it. A knot near the end, then a short fray.
  const rows = Array.from({ length: CORD.rows + 1 }, (_, j) => {
    const s = lerp(-0.5, CORD.length, j / CORD.rows), k = CORD.length - s, r = CORD.radius * (1 + 0.75 * Math.exp(-(((k - 0.5) / 0.13) ** 2)) + 0.35 * smooth(0.3, 0, k));
    return Array.from({ length: CORD.sides }, (_, i) => { const th = (i / CORD.sides) * Math.PI * 2, c = Math.cos(th), q = Math.sin(th); return m.add([r * c, foot - s, r * q], [c, 0, q], [0, 0], [1, 1, clamp(s / CORD.length), 0] as Kit); });
  });
  for (let j = 1; j < rows.length; j++) m.bridge(rows[j - 1]!, rows[j]!, true);
  const end = m.add([0, foot - CORD.length - 0.03, 0], [0, -1, 0], [0, 0], [1, 1, 1, 0]);
  rows.at(-1)!.forEach((v, k) => m.tri(v, rows.at(-1)![(k + 1) % CORD.sides]!, end));
  m.shade(1.4, solid);
  return m;
}
