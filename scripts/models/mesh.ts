import { BufferAttribute, BufferGeometry, Ray, Vector3, DoubleSide } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { V2, V3 } from './shapes';

export type Kit = [number, number, number, number];

/** A mesh being built: positions in centimetres, normals, atlas coordinates and four painted weights per vertex. */
export class Sculpt {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; kit: number[] = []; idx: number[] = [];
  get count(): number { return this.pos.length / 3; }
  add(p: V3, n: V3, uv: V2, kit: Kit): number { this.pos.push(...p); this.nor.push(...n); this.uv.push(...uv); this.kit.push(...kit); return this.count - 1; }
  private v(a: number[], i: number): Vector3 { return new Vector3(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]); }
  /** Winding follows the painted normals, so callers never have to think about it. */
  tri(a: number, b: number, c: number): void {
    const A = this.v(this.pos, a), n = this.v(this.pos, b).sub(A).cross(this.v(this.pos, c).sub(A));
    if (n.length() < 1e-5) return;
    const out = this.v(this.nor, a).add(this.v(this.nor, b)).add(this.v(this.nor, c));
    this.idx.push(a, ...(n.dot(out) >= 0 ? [b, c] : [c, b]));
  }
  /** Joins two rows of vertices. Each quad is cut along its shorter diagonal. The first row may be twice as fine as the second. */
  bridge(a: number[], b: number[], closed = false): void {
    if (a.length > b.length) {
      const n = b.length, at = (k: number): number => a[k % a.length]!;
      for (let i = 0; i < (closed ? n : n - 1); i++) { const p = b[i]!, q = b[(i + 1) % n]!; this.tri(at(i * 2), at(i * 2 + 1), p); this.tri(at(i * 2 + 1), at(i * 2 + 2), q); this.tri(at(i * 2 + 1), q, p); }
      return;
    }
    for (let i = 0; i < a.length - (closed ? 0 : 1); i++) {
      const j = (i + 1) % a.length, [p, q, r, s] = [a[i]!, a[j]!, b[j]!, b[i]!];
      if (this.v(this.pos, p).distanceTo(this.v(this.pos, r)) <= this.v(this.pos, q).distanceTo(this.v(this.pos, s))) { this.tri(p, q, r); this.tri(p, r, s); } else { this.tri(p, q, s); this.tri(q, r, s); }
    }
  }
  /** Bakes how much open sky each vertex sees into the first weight. */
  shade(reach: number, solid = this.idx.length): void {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3)); g.setIndex(this.idx.slice(0, solid));
    const bvh = new MeshBVH(g), ray = new Ray(), N = 160, t = new Vector3(), b = new Vector3();
    for (let i = 0; i < this.count; i++) {
      const n = this.v(this.nor, i).normalize(), p = this.v(this.pos, i).addScaledVector(n, 0.012);
      t.set(Math.abs(n.y) > 0.9 ? 1 : 0, Math.abs(n.y) > 0.9 ? 0 : 1, 0).cross(n).normalize(); b.crossVectors(n, t);
      let open = 0;
      for (let k = 0; k < N; k++) {
        const u = (k + 0.5) / N, a = k * 2.399963, r = Math.sqrt(u);
        ray.origin.copy(p); ray.direction.copy(n).multiplyScalar(Math.sqrt(1 - u)).addScaledVector(t, r * Math.cos(a)).addScaledVector(b, r * Math.sin(a));
        const hit = bvh.raycastFirst(ray, DoubleSide);
        open += hit ? Math.min(1, hit.distance / reach) ** 1.5 : 1;
      }
      this.kit[i * 4]! *= open / N;
    }
  }
}
