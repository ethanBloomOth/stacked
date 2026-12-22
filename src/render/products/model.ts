import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { Kind } from '../../sim/pieces';

interface Packed { byteOffset: number; byteLength: number; byteStride: number; count: number; mode: string; filter?: string }
interface Gltf {
  nodes: Array<{ name: Kind; mesh: number; scale?: number[]; translation?: number[] }>;
  meshes: Array<{ primitives: Array<{ attributes: Record<string, number>; indices: number }> }>;
  accessors: Array<{ bufferView: number; byteOffset?: number; componentType: number; count: number }>;
  bufferViews: Array<{ extensions: { EXT_meshopt_compression: Packed } }>;
}
const ARRAY = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array } as const;

/** Reads products.glb and nothing else: one buffer, every view meshopt-packed, every node a scale and an offset. */
export async function readModels(file: ArrayBuffer): Promise<Record<Kind, THREE.BufferGeometry>> {
  await MeshoptDecoder.ready;
  const jsonBytes = new DataView(file).getUint32(12, true), json = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, jsonBytes))) as Gltf;
  const views = json.bufferViews.map((v) => {
    const p = v.extensions.EXT_meshopt_compression, out = new Uint8Array(p.count * p.byteStride);
    MeshoptDecoder.decodeGltfBuffer(out, p.count, p.byteStride, new Uint8Array(file, 28 + jsonBytes + (p.byteOffset ?? 0), p.byteLength), p.mode, p.filter ?? 'NONE');
    return { bytes: out, stride: p.byteStride };
  });
  const read = (id: number, index = false): THREE.BufferAttribute => {
    const a = json.accessors[id]!, v = views[a.bufferView]!, T = ARRAY[a.componentType as keyof typeof ARRAY], size = index ? 1 : v.stride / T.BYTES_PER_ELEMENT;
    return new THREE.BufferAttribute(new T(v.bytes.buffer as ArrayBuffer, a.byteOffset ?? 0, a.count * size), size, !index);
  };
  const out = {} as Record<Kind, THREE.BufferGeometry>;
  for (const n of json.nodes) {
    const prim = json.meshes[n.mesh]!.primitives[0]!, g = (out[n.name] = new THREE.BufferGeometry()), s = n.scale ?? [1, 1, 1], t = n.translation ?? [0, 0, 0];
    const packed = read(prim.attributes.POSITION!), pos = new Float32Array(packed.count * 3);
    for (let i = 0; i < packed.count; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = packed.getComponent(i, k) * s[k]! + t[k]!;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', read(prim.attributes.NORMAL!));
    g.setAttribute('kit', read(prim.attributes.COLOR_0!));
    if (prim.attributes.TEXCOORD_0 !== undefined) g.setAttribute('uv', read(prim.attributes.TEXCOORD_0));
    g.setIndex(read(prim.indices, true));
  }
  return out;
}
