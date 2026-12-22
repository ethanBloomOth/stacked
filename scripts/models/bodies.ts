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
 * loop and stay crisp with very few triangles. Only the two outermost rings, the ones that draw the silhouette, carry
 * every point of the rim; the rest use every other one.
 */
function body(m: Sculpt, s: Sheet, rim: V2[], open: boolean[], inset: number[], back: number[], top: Tile, under: Tile): void {
  const spine = rim.map(([x]): V2 => [x * 0.33, 0]), all = rim.map((_, i) => i), half = all.filter((i) => !(i & 1));
  const along = (i: number, f: number): V2 => [lerp(rim[i]![0], spine[i]![0], f), lerp(rim[i]![1], spine[i]![1], f)];
  const edge = (x: number, z: number): number => s.loop.depth(x, z);
  const reach = (i: number, want: number, depth = edge): V2 => {
    if (want <= 0 && depth === edge) return rim[i]!;
    let a = 0, b = 1;
    for (let k = 0; k < 26; k++) { const f = (a + b) / 2; if (depth(...along(i, f)) < want) a = f; else b = f; }
    return along(i, a);
  };
  const outward = rim.map((_, i): V3 => { const a = rim[(i + rim.length - 1) % rim.length]!, b = rim[(i + 1) % rim.length]!; return norm([b[1] - a[1], 0, a[0] - b[0]]); });
  const lipped = (n: V3, i: number): V3 => (open[i] ? norm([n[0] + outward[i]![0] * 0.9, n[1], n[2] + outward[i]![2] * 0.9]) : n);
  const film = (d: number): number => 1 - smooth(s.flange * 0.95, s.flange + 0.1, d);

  const face = (ids: number[], at: (i: number) => V2, dip = 0, press = 0): number[] => ids.map((i) => {
    const [x, z] = at(i), d = edge(x, z), n = up(slope(s.over, x, z));
    return m.add([x, s.over(x, z) - dip, z], at === cut ? lipped(n, i) : n, uvIn(top, x, z), [1, film(d), press, smooth(s.flange + s.shoulder * 0.6, s.flange + s.shoulder * 1.9, d)]);
  });
  const cut = (i: number): V2 => rim[i]!;
  const rows = [face(all, cut), ...inset.map((d, k) => face(k ? half : all, (i) => reach(i, d)))];
  for (const c of s.channels) for (const [d, dip, press] of [[-0.21, 0, 0], [0, c.deep, 1], [0.21, 0, 0]] as const) rows.push(face(half, (i) => reach(i, d, (x, z) => c.loop.depth(x, z)), dip, press));
  rows.push(face(half, (i) => spine[i]!));
  for (let k = 1; k < rows.length; k++) m.bridge(rows[k - 1]!, rows[k]!, true);

  const sole = (ids: number[], at: (i: number) => V2): number[] => ids.map((i) => { const [x, z] = at(i), n = down(slope(s.under, x, z)); return m.add([x, s.under(x, z), z], at === cut ? lipped(n, i) : n, uvIn(under, x, z), [1, 1, 0, 0]); });
  const soles = [sole(all, cut), ...back.map((d) => sole(half, (i) => reach(i, d))), sole(half, (i) => spine[i]!)];
  for (let k = 1; k < soles.length; k++) m.bridge(soles[k - 1]!, soles[k]!, true);
  const a = rows[0]!, b = soles[0]!;
  for (let i = 0; i < a.length; i++) { const j = (i + 1) % a.length; if (open[i] && open[j]) m.bridge([a[i]!, a[j]!], [b[i]!, b[j]!]); }
}

const SPAN = 21, END = 39;
export function buildPad(): Sculpt {
  const m = new Sculpt(), L = PAD.loop, z = wingEdge(2)[0]![1], s = (x: number, sz: number): number => L.nearest(x, z * sz).s, N = L.length;
  // Anticlockwise: +z root, round the far end, -z root, round the near end, back to the start.
  const stops = [s(WING.root, 1), s(-WING.root, 1), s(-WING.root, -1), s(WING.root, -1), s(WING.root, 1)];
  for (let i = 1; i < stops.length; i++) while (stops[i]! <= stops[i - 1]!) stops[i]! += N;
  const parts = [SPAN, END, SPAN, END].map((n, i) => spread(L.slice(stops[i]!, stops[i + 1]!), n, i & 1 ? 14 : 0));
  const rim: V2[] = [], open: boolean[] = [];
  parts.forEach((p, k) => p.slice(0, -1).forEach((q, i) => { rim.push(q); open.push(!!(k & 1) || i === 0); }));
  body(m, PAD, rim, open, [0.75, 0.87, 1.06, 1.5], [0.8, 2.2], TILES.padTop, TILES.padBack);
  wing(m, parts[0]!, wingEdge(SPAN * 2 - 1).reverse());
  wing(m, parts[2]!, wingEdge(SPAN * 2 - 1).map(([x, zz]): V2 => [x, -zz]));
  m.shade(2.2);
  return m;
}
/** One thin sheet of film with a front, a back and a rounded cut edge. The edge is twice as fine as the rows behind it. */
function wing(m: Sculpt, root: V2[], tip: V2[]): void {
  const last = tip.length - 1, reach = WING.tipZ - WING.rootZ;
  tip[0] = root[0]!; tip[last] = root[SPAN - 1]!;                       // the cut runs straight out of the pad's own edge
  const sides = [1, -1].map((f) => [0, 0.22, 0.5, 0.8, 1].map((v) => (v === 1 ? tip : root).map((_, k) => {
    const i = v === 1 ? k : k * 2, r = v === 1 && k & 1 ? mid(root[k >> 1]!, root[(k >> 1) + 1]!) : root[i >> 1]!, t = tip[i]!;
    const x = lerp(r[0], t[0], v), z = lerp(r[1], t[1], v), seam = f > 0 ? PAD.over : PAD.under, free = smooth(0, 1.1, Math.abs(z) - Math.abs(r[1])), g = slope(v ? wingMid : seam, x, z), a = tip[Math.max(0, i - 1)]!, b = tip[Math.min(last, i + 1)]!, out = norm([b[1] - a[1], 0, a[0] - b[0]]);
    let n = f > 0 ? up(g) : down(g);
    if (v === 1) n = norm([n[0] + out[0] * 0.9, n[1], n[2] + out[2] * 0.9]);
    return m.add([x, lerp(seam(r[0], r[1]), wingMid(x, z) + f * lerp(0.05, 0.038, v), free), z], n, uvIn(f > 0 ? TILES.padTop : TILES.padBack, x, z), [1, 1, clamp((Math.abs(z) - Math.abs(r[1])) / reach), 0]);
  })));
  for (const s of sides) for (let k = 1; k < s.length; k++) m.bridge(s[k]!, s[k - 1]!);
  m.bridge(sides[0]!.at(-1)!, sides[1]!.at(-1)!);
}
const mid = (a: V2, b: V2): V2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
export function buildLiner(): Sculpt {
  const m = new Sculpt(), rim = spread(LINER.loop.slice(0, LINER.loop.length), 97, 12).slice(0, -1);
  body(m, LINER, rim, rim.map(() => true), [0.47, 0.57, 0.72, 0.97, 1.9], [0.5, 1.6], TILES.linerTop, TILES.linerBack);
  m.shade(1.6);
  return m;
}

const SIDES = 24, PETALS = 6;
/** A real applicator ends in a blunt dome, nearly a half ball. Shaped as a superellipse: how tall it is, and how square. */
const DOME = { height: 0.8, power: 2.5 };
const CORD = { length: 6.8, radius: 0.125, sides: 6 };
/** Rings of the string, each [distance along it, thickness against the plain cord]: a knot, then a tuft that opens out. */
const KNOT: V2[] = [[5.75, 1], [5.86, 1.55], [5.98, 2.15], [6.12, 2.2], [6.23, 1.6], [6.32, 0.95], [6.5, 1.3], [6.8, 1.9]];
export function buildTampon(): Sculpt {
  const m = new Sculpt(), D = DIM.tampon, R = D.radius, foot = -(D.barrel + D.plunger) / 2, base = foot + D.plunger, crown = base + D.barrel, shoulder = crown - DOME.height, F = D.plungerRadius;
  // [radius, height, doubled sides]. Starts deep inside the plunger's open end and finishes at the crown.
  const line: Array<[number, number, boolean?]> = [[0, foot + 0.9], [0.27, foot + 0.9], [0.34, foot + 0.16], [0.46, foot + 0.02], [0.53, foot], [F - 0.02, foot + 0.02, true], [F, foot + 0.06, true], [F, foot + 0.17, true], [F - 0.03, foot + 0.215, true], [0.47, foot + 0.29], [0.4, foot + 0.46], [0.365, foot + 0.75], [0.355, base + 0.02],
    [0.62, base + 0.02], [R + 0.02, base], [R + 0.055, base + 0.05, true], [R + 0.055, base + 0.13, true], [R + 0.01, base + 0.2], [0.66, base + 0.36]];
  for (let k = 0; k < 4; k++) { const y = base + 0.62 + k * 0.33; line.push([0.655, y - 0.165], [0.7, y - 0.06], [0.7, y + 0.06]); }
  line.push([0.655, base + 1.785], [0.7, base + 1.93], [R, base + 2.02], [R, shoulder]);
  // Each ring turns the surface by the same angle, so the points gather where the dome bends.
  for (let k = 1; k < 8; k++) { const { height: h, power: n } = DOME, q = ((Math.tan((k * Math.PI) / 16) * h) / R) ** (1 / (n - 1)), r = (1 + q ** n) ** (-1 / n); line.push([R * r, shoulder + h * q * r]); }

  // Longer stretches count for more, so the straight barrel stays dead straight in the light.
  const seg = line.map(([r, y], i): V3 => { const [q, z] = line[i + 1] ?? [0, crown]; return [z - y, r - q, 0]; }), unit = seg.map(norm);
  let prev: number[] | null = null;
  line.forEach(([r, y, fine], i) => {
    const j = Math.max(0, i - 1), a = unit[j]!, b = unit[i]!, crease = i > 0 && a[0] * b[0] + a[1] * b[1] < 0.55, sides = fine ? SIDES * 2 : SIDES;
    for (const n of crease ? [a, b] : [norm([seg[j]![0] + seg[i]![0], seg[j]![1] + seg[i]![1], 0])]) {
      const row = Array.from({ length: sides }, (_, k) => {
        const th = (k / sides) * Math.PI * 2, slit = k % (sides / PETALS) === 0 ? 1 : 0, dent = 1 - 0.022 * slit * smooth(shoulder, crown - 0.15, y), c = Math.cos(th), s = Math.sin(th);
        return m.add([r * dent * c, y, r * dent * s], [n[0] * c, n[1], n[0] * s], [0, 0], [1, 0, 0, 0]);
      });
      if (prev && !(crease && n === b)) { if (prev.length < row.length) m.bridge(row, prev, true); else m.bridge(prev, row, true); }
      prev = row;
    }
  });
  const tip = m.add([0, crown, 0], [0, 1, 0], [0, 0], [1, 0, 0, 0]);
  prev!.forEach((v, k) => m.tri(v, prev![(k + 1) % SIDES]!, tip));
  const solid = m.idx.length;

  // The string is modelled straight; the shader hangs it.
  // Its first rings are set by the plunger's rim: one just inside it, one right under its edge, then two where the string swells back to full.
  const S = CORD.sides, plain = [-0.5, 0, 0.3, 0.475, 0.68, 0.95, ...Array.from({ length: 12 }, (_, j) => lerp(1.3, 5.45, j / 11))].map((s): V2 => [s, 1]), last = plain.length + KNOT.length - 1;
  const rows = [...plain, ...KNOT].map(([s, thick], j) => Array.from({ length: j === last ? S * 2 : S }, (_, i) => {
    // The last ring is torn: twice the points, every other one drawn back, no two the same length.
    const torn = j === last, th = (i / (torn ? S * 2 : S)) * Math.PI * 2, c = Math.cos(th), q = Math.sin(th), back = torn ? (i & 1 ? 0.24 : 0) + 0.11 * Math.sin(i * 2.6) : 0, r = CORD.radius * thick * (torn ? (i & 1 ? 0.66 : 1) + 0.16 * Math.sin(i * 3.7 + 1) : 1);
    return m.add([r * c, foot - s + back, r * q], [c, 0, q], [0, 0], [1, 1, smooth(6.25, 6.45, s), 0] as Kit);
  }));
  for (let j = 1; j < last; j++) m.bridge(rows[j - 1]!, rows[j]!, true);
  const tuft = rows[last]!, end = m.add([0.03, foot - CORD.length - 0.02, 0.02], [0, -1, 0], [0, 0], [0.85, 1, 1, 0]);
  m.bridge(tuft, rows[last - 1]!, true);
  tuft.forEach((v, k) => m.tri(v, tuft[(k + 1) % tuft.length]!, end));
  m.shade(1.4, solid);
  return m;
}
