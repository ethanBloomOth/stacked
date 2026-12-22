// Does a pad's wing ever cut into another piece? Usage: npx tsx scripts/lab/film.ts
// Builds each layout in the real simulation, lets the film settle, bends the shipped model the way the shader does, then
// measures the total length of every line along which a wing's triangles pass through something else. Zero is the goal.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { R } from './rapier';
import { readModels } from '../../src/render/products/model';
import { Soft, feel } from '../../src/render/products/soft';
import { DIM, type Kind } from '../../src/sim/pieces';
import { BASE } from '../../src/sim/params';
import { StackSim, type Piece } from '../../src/sim/world';

type Drop = [Kind, number, number];
const pad = (x: number, pose = 0): Drop => ['pad', x, pose], tam = (x: number, pose = 1): Drop => ['tampon', x, pose], lin = (x: number, pose = 0): Drop => ['liner', x, pose];
const LAYOUTS: Record<string, Drop[]> = {
  bridge: [pad(-0.4, 1), pad(0.4, 1), pad(0)], turn: [pad(-0.4, 1), pad(0.4, 1)], 'turn close': [pad(-0.3, 1), pad(0.3, 1)], 'turn wide': [pad(-0.55, 1), pad(0.55, 1)],
  tilt: [tam(0, 2), pad(0.1), pad(-0.05)], 'tilt on a pad': [pad(0), tam(0.45, 2), pad(0.05), pad(0.1)], 'tilt, crossed': [pad(0), tam(0.45, 2), pad(0.05), pad(0.1, 1), pad(0)],
  'offset 30': [pad(-0.15), pad(0.15)], 'offset 60': [pad(-0.3), pad(0.3), pad(0)], cross: [pad(0, 1), pad(0), pad(0, 1), pad(0)], 'cross, off centre': [pad(0, 1), pad(0.45), pad(-0.1)],
  roller: [pad(0), tam(0, 0), pad(0)], table: [pad(0), tam(-0.5), tam(0.5), pad(0), pad(0, 1)], liner: [pad(0), lin(0), pad(0), lin(0.1, 1), pad(0.1)],
  mixed: Array.from({ length: 20 }, (_, i): Drop => (i % 9 === 4 ? tam(-0.5) : i % 9 === 5 ? tam(0.5) : i % 7 === 6 ? lin(0) : pad(0.05 * Math.sin(i * 2.1), i % 3 === 1 ? 1 : 0))),
};
const file = readFileSync('src/assets/products.glb'), shapes = await readModels(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);

/** The solid part of a model, or only its wings, bent as SHEET in materials.ts bends them. */
function bent(kind: Kind, s: Soft, wings: boolean): MeshBVH {
  const g = shapes[kind], src = g.getAttribute('position'), nor = g.getAttribute('normal'), kit = g.getAttribute('kit'), index = g.getIndex()!, pos = new Float32Array(src.count * 3), keep: number[] = [], out = new THREE.BufferGeometry();
  const film = (i: number): number => (kind === 'pad' ? kit.getZ(i) * kit.getY(i) : 0);
  for (let i = 0; i < src.count; i++) {
    let x = src.getX(i), y = src.getY(i), z = src.getZ(i);
    if (kind !== 'tampon') {
      const puff = (1 - kit.getY(i)) * s.load.x * 0.006, e = Math.max(0, Math.abs(x) / (DIM[kind].length / 20) - 0.6), t = film(i), way = z > 0 ? 1 : -1, tip = s.wings[z > 0 ? 0 : 1].x;
      y += kit.getW(i) * 0.0075 * (1 - s.load.x) + s.ends.x * e * e * 6 + t * tip * Math.sqrt(t); x += nor.getX(i) * puff; z += nor.getZ(i) * puff - way * tip * tip * t * 1.3;
    }
    pos.set([x, y, z], i * 3);
  }
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (kind === 'tampon' ? kit.getY(a) < 0.5 : !wings || film(a) + film(b) + film(c) > 0) keep.push(a, b, c);
  }
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setIndex(keep);
  return new MeshBVH(out);
}
const place = (p: Piece): THREE.Matrix4 => new THREE.Matrix4().compose(new THREE.Vector3(p.pos.x, p.pos.y, p.pos.z), new THREE.Quaternion(p.rot.x, p.rot.y, p.rot.z, p.rot.w), new THREE.Vector3(1, 1, 1));

let worst = 0;
for (const [name, drops] of Object.entries(LAYOUTS)) {
  const sim = new StackSim(R, 7);
  for (const [kind, x, pose] of drops) {
    for (let g = 0; !sim.canDrop && !sim.over && g < 900; g++) sim.step();
    if (sim.over || !sim.held) break;
    Object.assign(sim.held, { kind, pose, yaw: 0 }); sim.held.rot = (sim as unknown as { orient(h: object): Piece['rot'] }).orient(sim.held); sim.moveTo(x); sim.drop();
  }
  for (let i = 0; i < 240; i++) sim.step();
  const softs = new Map(sim.pieces.map((p) => [p.id, new Soft(p.kind)]));
  for (let i = 0; i < 300; i++) for (const p of sim.pieces) { const s = softs.get(p.id)!; feel(s, p, sim.pieces, softs); s.step(p.pos.x, p.pos.y, 1 / 60); }
  const all = sim.pieces.map((p) => ({ p, at: place(p), body: bent(p.kind, softs.get(p.id)!, false) })), cuts: string[] = [], line = new THREE.Line3();
  for (const a of all) {
    if (a.p.kind !== 'pad' || a.p.lost) continue;
    const film = bent('pad', softs.get(a.p.id)!, true), into = new THREE.Matrix4();
    for (const b of all) {
      if (b === a || b.p.lost || Math.abs(b.p.pos.y - a.p.pos.y) > 1.3) continue;
      let mm = 0;
      into.copy(a.at).invert().multiply(b.at);
      film.bvhcast(b.body, into, { intersectsTriangles: (t, u) => { if (t.intersectsTriangle(u, line, true)) mm += line.distance() * 100; return false; } });
      if (mm > 0.05) cuts.push(`#${a.p.id} into #${b.p.id} ${b.p.kind} ${mm.toFixed(0)} mm`);
      worst = Math.max(worst, mm);
    }
    const v = new THREE.Vector3(), pos = film.geometry.getAttribute('position'), index = film.geometry.getIndex()!;
    let sunk = 0;
    for (let i = 0; i < index.count; i++) { v.fromBufferAttribute(pos, index.getX(i)).applyMatrix4(a.at); if (Math.abs(v.x) < BASE.halfWidth && Math.abs(v.z) < BASE.halfDepth) sunk = Math.min(sunk, v.y); }
    if (sunk < -0.002) cuts.push(`#${a.p.id} ${(-sunk * 100).toFixed(1)} mm into the machine`);
  }
  console.log(`${name.padEnd(18)} ${String(sim.pieces.length).padStart(2)} pieces  ${cuts.length ? cuts.join(', ') : 'clear'}`);
  sim.free();
}
process.exit(worst > 0.05 ? 1 : 0);
