import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Loader } from '../boot/loader';
import { SPECS, type Kind } from '../sim/pieces';
import type { Held, Piece } from '../sim/world';
import { LIME } from './palette';

const KINDS: Kind[] = ['pad', 'tampon', 'liner'];
const MAX = 90;

/** Draws every product. One instanced mesh per kind, so fifty pieces cost the same three draw calls as three. */
export class Products {
  readonly group = new THREE.Group();
  private meshes = {} as Record<Kind, THREE.InstancedMesh>;
  private ghosts = {} as Record<Kind, THREE.Mesh>;
  private slot = new Map<number, number>();
  private used: Record<Kind, number> = { pad: 0, tampon: 0, liner: 0 };
  private squash = new Map<number, { v: number; s: number }>();
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private p = new THREE.Vector3(); private s = new THREE.Vector3(1, 1, 1); private z = new THREE.Quaternion();
  private Z = new THREE.Vector3(0, 0, 1);

  /** Register byte weights here, before anything downloads. */
  static prepare(_loader: Loader): () => Promise<Products> { return async () => new Products(); }

  private constructor() {
    for (const k of KINDS) {
      const geo = Products.fromColliders(k);
      const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: k === 'tampon' ? 0.35 : 0.95 }), MAX);
      mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0;
      this.meshes[k] = mesh; this.group.add(mesh);
      const ghost = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: LIME, transparent: true, opacity: 0.22, depthWrite: false }));
      ghost.visible = false; this.ghosts[k] = ghost; this.group.add(ghost);
    }
  }
  private static fromColliders(k: Kind): THREE.BufferGeometry {
    return mergeGeometries(SPECS[k].parts.map((p) => {
      const g = p.shape === 'box' ? new THREE.BoxGeometry(p.half[0] * 2, p.half[1] * 2, p.half[2] * 2) : p.shape === 'cyl' ? new THREE.CylinderGeometry(p.half[0], p.half[0], p.half[1] * 2, 32) : new THREE.ConeGeometry(p.half[0], p.half[1] * 2, 32);
      return g.applyQuaternion(new THREE.Quaternion(p.rot.x, p.rot.y, p.rot.z, p.rot.w)).translate(...p.pos);
    }))!;
  }

  /** `alpha` blends the last two physics ticks. Returns true if anything on screen moved. */
  sync(pieces: Piece[], alpha: number, dt: number): boolean {
    let moved = false;
    for (const p of pieces) {
      let i = this.slot.get(p.id);
      const fresh = i === undefined;
      if (i === undefined) { i = this.used[p.kind]++; this.slot.set(p.id, i); }
      const sq = this.squash.get(p.id);
      if (!fresh && !sq && p.prevPos === p.pos) continue;
      moved = true;
      if (sq) { sq.v += (-sq.s * 620 - sq.v * 24) * dt; sq.s += sq.v * dt; if (Math.abs(sq.s) + Math.abs(sq.v) * 0.02 < 0.002) this.squash.delete(p.id); }
      const a = p.prevPos, b = p.pos;
      this.p.set(a.x + (b.x - a.x) * alpha, a.y + (b.y - a.y) * alpha, a.z + (b.z - a.z) * alpha);
      this.q.set(p.prevRot.x, p.prevRot.y, p.prevRot.z, p.prevRot.w).slerp(this.q2.set(p.rot.x, p.rot.y, p.rot.z, p.rot.w), alpha);
      const e = sq?.s ?? 0;
      this.s.set(1 + e * 0.35, 1 - e, 1 + e * 0.35);
      this.meshes[p.kind].setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
      this.meshes[p.kind].instanceMatrix.needsUpdate = true;
    }
    for (const k of KINDS) this.meshes[k].count = this.used[k];
    return moved;
  }
  /** The piece in the player's hand: drawn past the live count so it never collides with a real slot. */
  setHeld(h: Held | null, x: number, bob: number, tilt: number): void {
    if (!h) return;
    const i = this.used[h.kind], mesh = this.meshes[h.kind];
    this.z.setFromAxisAngle(this.Z, tilt);
    this.q.set(h.rot.x, h.rot.y, h.rot.z, h.rot.w).premultiply(this.z);
    mesh.setMatrixAt(i, this.m.compose(this.p.set(x, h.y + bob, 0), this.q, this.s.set(1, 1, 1)));
    mesh.count = i + 1; mesh.instanceMatrix.needsUpdate = true;
  }
  setGhost(h: Held | null): void {
    for (const k of KINDS) {
      const g = this.ghosts[k];
      g.visible = !!h && h.ghostOn && h.kind === k;
      if (g.visible && h) { g.position.set(h.x, h.ghostY, 0); g.quaternion.set(h.rot.x, h.rot.y, h.rot.z, h.rot.w); }
    }
  }
  impact(p: Piece, strength: number): void { if (p.kind !== 'tampon') this.squash.set(p.id, { s: 0, v: 9 * strength }); }
  clear(): void { this.slot.clear(); this.squash.clear(); for (const k of KINDS) { this.used[k] = 0; this.meshes[k].count = 0; } }
}
