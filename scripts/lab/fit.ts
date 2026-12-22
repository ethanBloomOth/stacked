// How far the drawn products stray from the colliders they stand in for. Usage: npx tsx scripts/lab/fit.ts
// Reads the shipped GLB, drops a ray down each column of a 1 mm grid and compares it with the collider in that column.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { readModels } from '../../src/render/products/model';
import { DIM, SPECS, partsOf, type Kind, type Part } from '../../src/sim/pieces';

const file = readFileSync('src/assets/products.glb'), shapes = await readModels(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
const MM = 100, ray = new THREE.Ray();
const quat = (p: Part): THREE.Quaternion => new THREE.Quaternion(p.rot.x, p.rot.y, p.rot.z, p.rot.w);

/** Highest (or lowest) collider point in the column above (x, z), boxes only. */
function wall(parts: Part[], x: number, z: number, side: 1 | -1): number | null {
  let best: number | null = null;
  for (const p of parts) {
    const back = quat(p).invert(), o = new THREE.Vector3(x - p.pos[0], side * 2 - p.pos[1], z - p.pos[2]).applyQuaternion(back), d = new THREE.Vector3(0, -side, 0).applyQuaternion(back);
    const hit = new THREE.Ray(o, d).intersectBox(new THREE.Box3(new THREE.Vector3(-p.half[0], -p.half[1], -p.half[2]), new THREE.Vector3(...p.half)), new THREE.Vector3());
    if (!hit) continue;
    const y = side * 2 - side * hit.distanceTo(o);
    best = best === null ? y : side * Math.max(side * best, side * y);
  }
  return best;
}
/** Only the solid model: the string never carries anything. */
function solid(g: THREE.BufferGeometry, kind: Kind): MeshBVH {
  const kit = g.getAttribute('kit'), index = g.getIndex()!, keep: number[] = [], out = new THREE.BufferGeometry();
  for (let i = 0; i < index.count; i += 3) if (kind !== 'tampon' || kit.getY(index.getX(i)) < 0.5) keep.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
  out.setAttribute('position', g.getAttribute('position')); out.setIndex(keep);
  return new MeshBVH(out);
}
function sweep(name: string, kind: Kind, parts: Part[], xs: [number, number], zs: [number, number], side: 1 | -1, skip = (_x: number, _z: number): boolean => false): void {
  const bvh = solid(shapes[kind], kind), gaps: number[] = [];
  let worst = 0, at = '';
  for (let x = xs[0]; x <= xs[1] + 1e-6; x += 0.01) for (let z = zs[0]; z <= zs[1] + 1e-6; z += 0.01) {
    if (skip(x, z)) continue;
    const c = wall(parts, x, z, side);
    ray.origin.set(x + 1e-5, side * 2, z + 1e-5); ray.direction.set(0, -side, 0);
    const hit = bvh.raycastFirst(ray, THREE.DoubleSide);
    if (c === null || !hit) continue;
    const g = side * (hit.point.y - c) * MM;
    gaps.push(Math.abs(g));
    if (Math.abs(g) > Math.abs(worst)) { worst = g; at = `x ${(x * MM).toFixed(0)} z ${(z * MM).toFixed(0)}`; }
  }
  gaps.sort((a, b) => a - b);
  console.log(`${name.padEnd(46)} largest ${worst.toFixed(2).padStart(6)} mm at ${at.padEnd(14)} median ${gaps[gaps.length >> 1]!.toFixed(2)}  95% ${gaps[Math.floor(gaps.length * 0.95)]!.toFixed(2)}  points ${gaps.length}`);
}
console.log('positive: the model stands proud of the collider. negative: it sits inside it.');
for (const kind of ['pad', 'liner'] as const) {
  const d = DIM[kind], body = SPECS[kind].parts.filter((p) => !p.wing), c = d.core / 20, w = d.width / 20, shoulder = kind === 'pad' ? 0.075 : 0.035, end = d.length / 20 - (kind === 'pad' ? 0.2 : 0.12);
  sweep(`${kind} top, core`, kind, body, [-c, c], [-w + shoulder, w - shoulder], 1);
  sweep(`${kind} top, sloped ends`, kind, body, [c, end], [-w + shoulder, w - shoulder], 1);
  sweep(`${kind} top, whole face with rounded shoulder`, kind, body, [-c, c], [-w, w], 1);
  sweep(`${kind} underside, core`, kind, body, [-c, c], [-w, w], -1);
  sweep(`${kind} underside, sloped ends`, kind, body, [c, d.length / 20], [-w, w], -1);
}
const wings = SPECS.pad.parts.filter((p) => p.wing), clear = (x: number, z: number): boolean => Math.abs(x) > 0.25 + (0.81 - Math.abs(z)) * 0.25;
for (const s of [-1, 1]) for (const side of [1, -1] as const) sweep(`wing ${s > 0 ? '+z' : '-z'} ${side > 0 ? 'top' : 'underside'}`, 'pad', wings, [-0.37, 0.37], s > 0 ? [0.42, 0.8] : [-0.8, -0.42], side, clear);

// Lying down, a tampon rests on its barrel; standing, on its flange and its crown.
const T = DIM.tampon, pos = shapes.tampon.getAttribute('position'), kit = shapes.tampon.getAttribute('kit'), foot = -(T.barrel + T.plunger) / 20, base = foot + T.plunger / 10;
let lo = 9, hi = -9, flange = 0, barrel = 0, lip = 0;
for (let i = 0; i < pos.count; i++) {
  if (kit.getY(i) > 0.5) continue;
  const y = pos.getY(i), r = Math.hypot(pos.getX(i), pos.getZ(i));
  lo = Math.min(lo, y); hi = Math.max(hi, y);
  if (y < foot + 0.03) flange = Math.max(flange, r);
  if (y > base + 0.15 && y < base + T.barrel / 10 - T.tip / 10) barrel = Math.max(barrel, r);
  if (y > base - 0.01 && y < base + 0.05) lip = Math.max(lip, r);
}
// Something flat leaning on the upright crown touches wherever the nose reaches furthest its way. How far apart are the two there?
const tip = partsOf(SPECS.tampon, 1).find((p) => p.shape === 'cyl')!, lean = [5, 10, 15, 30].map((deg) => {
  const s = Math.sin((deg * Math.PI) / 180), c = Math.cos((deg * Math.PI) / 180);
  let far = -9;
  for (let i = 0; i < pos.count; i++) if (kit.getY(i) < 0.5) far = Math.max(far, Math.hypot(pos.getX(i), pos.getZ(i)) * s + pos.getY(i) * c);
  return `${((far - (tip.pos[1] * c + tip.half[0])) * MM).toFixed(2)} at ${deg}`;
});
const mm = (n: number): string => (n * MM).toFixed(2);
console.log(`tampon barrel radius ${mm(barrel)} mm against ${mm(T.radius / 10)}, lip ${mm(lip)}, flange across ${mm(flange * 2)} against ${mm(T.plungerRadius / 5)}`);
console.log(`tampon foot ${mm(lo - foot)} mm off its resting plane, crown ${mm(hi - (base + T.barrel / 10))}; leaned on, the nose stands proud by ${lean.join(', ')} degrees`);
