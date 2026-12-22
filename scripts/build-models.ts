// Sculpts the three products and writes what the game ships: one meshopt-compressed GLB and one detail atlas.
// Run by hand when a shape changes: `npx tsx scripts/build-models.ts`. Output is committed.
import { statSync, writeFileSync } from 'node:fs';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { buildLiner, buildPad, buildTampon } from './models/bodies';
import { ATLAS, bakeAtlas } from './models/detail';
import type { Sculpt } from './models/mesh';

const OUT = 'src/assets', CM = 0.1;
await MeshoptEncoder.ready;
const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene();
doc.getRoot().getAsset().generator = 'stacked scripts/build-models.ts';

for (const [name, m] of Object.entries({ pad: buildPad(), tampon: buildTampon(), liner: buildLiner() } satisfies Record<string, Sculpt>)) {
  const attr = (type: 'VEC2' | 'VEC3' | 'VEC4', array: Float32Array<ArrayBuffer> | Uint8Array<ArrayBuffer>, normalized = false) => doc.createAccessor().setType(type).setArray(array).setNormalized(normalized).setBuffer(buffer);
  const prim = doc.createPrimitive()
    .setAttribute('POSITION', attr('VEC3', new Float32Array(m.pos.map((v) => v * CM))))
    .setAttribute('NORMAL', attr('VEC3', new Float32Array(m.nor)))
    .setAttribute('COLOR_0', attr('VEC4', new Uint8Array(m.kit.map((v) => Math.round(v * 255))), true))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(m.idx)).setBuffer(buffer));
  if (name !== 'tampon') prim.setAttribute('TEXCOORD_0', attr('VEC2', new Float32Array(m.uv)));
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
  console.log(name, m.count, 'vertices', m.idx.length / 3, 'triangles');
}
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12, quantizeColor: 8 }));
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
writeFileSync(`${OUT}/products.glb`, await io.writeBinary(doc));

const atlas = sharp(bakeAtlas(), { raw: { width: ATLAS, height: ATLAS, channels: 3 } });
await atlas.clone().avif({ quality: 58, effort: 6, chromaSubsampling: '4:4:4' }).toFile(`${OUT}/cotton.avif`);
await atlas.clone().webp({ quality: 82, effort: 6 }).toFile(`${OUT}/cotton.webp`);
if (process.env.PEEK) await atlas.clone().png().toFile(process.env.PEEK);
for (const f of ['products.glb', 'cotton.avif', 'cotton.webp']) console.log(f, statSync(`${OUT}/${f}`).size);
