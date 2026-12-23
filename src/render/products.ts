import * as THREE from 'three';
import type { Loader } from '../boot/loader';
import type { Kind, Quat } from '../sim/pieces';
import type { Held, Piece } from '../sim/world';
import { GHOST_COPIES, cotton, outlineMaterial, pearl, shadowOf, uTime } from './products/materials';
import { readModels } from './products/model';
import { CORD, Soft, feel, turnOf } from './products/soft';
import { drawThumbs } from './products/thumbs';
import { FRONT, hoist } from './fx';
import modelUrl from '../assets/products.glb?url';
import modelBytes from '../assets/products.glb?bytes';
import reliefAvif from '../assets/cotton.avif';
import reliefWebp from '../assets/cotton.webp';
import reliefBytes from '../assets/cotton.avif?bytes';

const KINDS: Kind[] = ['pad', 'tampon', 'liner'];
const MAX = 400;                      // of each kind. More than anyone will ever stand up, so no piece can go missing
/** How far the piece in the hand is tipped towards the player, in radians. Seen edge-on a liner is a white sliver; the outline below shows the true pose. */
const LEAN: Record<Kind, number> = { pad: 0.36, tampon: 0, liner: 0.5 };
interface Batch { mesh: THREE.InstancedMesh; lanes: THREE.InstancedBufferAttribute[] }
/** What the shaders read for each piece: the attribute's name and how many numbers it holds. */
const SHEET_LANES: Array<[string, number]> = [['aSoft', 4], ['aLimp', 4], ['aBack', 3], ['aOver', 4], ['aRoof', 4]], CORD_LANES: Array<[string, number]> = [['aLay', 16]];

/** Draws every product. One instanced mesh per kind, so fifty pieces cost the same three draw calls as three. */
export class Products {
  readonly group = new THREE.Group();
  private batches = {} as Record<Kind, Batch>;
  private ghosts = {} as Record<Kind, THREE.Mesh>;
  private plastic = pearl();
  private slot = new Map<number, number>();
  private softs = new Map<number, Soft>();
  private places = new Map<number, Piece>();
  private used: Record<Kind, number> = { pad: 0, tampon: 0, liner: 0 };
  private hand: Record<Kind, Soft> = { pad: new Soft('pad'), tampon: new Soft('tampon'), liner: new Soft('liner') };
  private holding: Held | null = null; private age = 0; private tilt = 0; private lean = 0; private at = new THREE.Vector3();
  private turn = 0; private felt = 0; private dt = 0; private loose = false;
  private cast = { p: new THREE.Vector3(), q: new THREE.Quaternion() };      // where the held piece was when it last asked for its shadow to be drawn again
  private pieces: Piece[] = []; private solid = { id: -1, kind: 'tampon' as Kind, pos: this.at, rot: { x: 0, y: 0, z: 0, w: 1 } as Quat, lost: false };      // the held tampon, as its string sees it
  private thumbs = new Map<string, string>();
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private p = new THREE.Vector3(); private s = new THREE.Vector3();
  private X = new THREE.Vector3(1, 0, 0); private Z = new THREE.Vector3(0, 0, 1);

  /** Register byte weights here, before anything downloads. */
  static prepare(loader: Loader): () => Promise<Products> {
    const model = loader.task(modelBytes), relief = loader.task(reliefBytes);
    return async () => {
      const [shapes, texture] = await Promise.all([
        loader.fetch(modelUrl, model).then(readModels),
        loader.fetch(reliefAvif, relief).then((b) => picture(b, 'image/avif')).catch(async () => picture(await loader.fetch(reliefWebp, relief), 'image/webp')),
      ]);
      return new Products(shapes, texture);
    };
  }

  private constructor(private shapes: Record<Kind, THREE.BufferGeometry>, private relief: THREE.Texture) {
    const outline = outlineMaterial(), size = new THREE.Vector2();
    for (const k of KINDS) {
      const geo = shapes[k], mesh = new THREE.InstancedMesh(geo, k === 'tampon' ? this.plastic : cotton(k, relief), MAX);
      const lanes = (k === 'tampon' ? CORD_LANES : SHEET_LANES).map(([name, size]) => {
        const lane = new THREE.InstancedBufferAttribute(new Float32Array(MAX * size), size).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
        geo.setAttribute(name, lane); return lane;
      });
      mesh.customDepthMaterial = shadowOf(k); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0;
      this.batches[k] = { mesh, lanes }; this.group.add(mesh);

      const shell = new THREE.InstancedBufferGeometry();
      shell.setAttribute('position', geo.getAttribute('position')); shell.setIndex(k === 'tampon' ? withoutString(geo) : geo.getIndex()); shell.instanceCount = GHOST_COPIES;
      const ghost = (this.ghosts[k] = new THREE.Mesh(shell, outline));
      ghost.visible = ghost.frustumCulled = false; ghost.renderOrder = 60; ghost.layers.set(FRONT);      // the window onto the foot of the pile has no use for it
      ghost.onBeforeRender = (r) => { r.getSize(size); outline.uniforms.uPixel!.value.set(2 / size.x, 2 / size.y); };
      this.group.add(ghost);
    }
  }

  /** `alpha` blends the last two physics ticks. Returns true if anything on screen moved. */
  sync(pieces: Piece[], alpha: number, dt: number): boolean {
    this.dt = dt; uTime.value = (uTime.value + dt) % 1000;
    this.pieces = pieces; this.look(pieces);
    let moved = false;
    for (const p of pieces) {
      let i = this.slot.get(p.id), s = this.softs.get(p.id);
      const fresh = i === undefined || !s;
      if (i === undefined || !s) {
        if (this.used[p.kind] >= MAX) continue;
        this.slot.set(p.id, (i = this.used[p.kind]++)); this.softs.set(p.id, (s = new Soft(p.kind))); this.places.set(p.id, p);
        s.phase = turnOf(p.id);
        if (this.holding?.kind === p.kind) { s.take(this.hand[p.kind]); s.slip.x = this.at.x - p.pos.x; s.slip.y = this.at.y - p.pos.y; s.slip.tilt = this.tilt; s.slip.lean = this.lean; }
      }
      const a = p.prevPos, b = p.pos, still = Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z) < 1e-6;
      this.p.set(a.x + (b.x - a.x) * alpha, a.y + (b.y - a.y) * alpha, a.z + (b.z - a.z) * alpha);
      if (!s.step(this.p.x, this.p.y, dt) && still && !fresh) continue;
      moved = true;
      this.q.set(p.prevRot.x, p.prevRot.y, p.prevRot.z, p.prevRot.w).slerp(this.q2.set(p.rot.x, p.rot.y, p.rot.z, p.rot.w), alpha);
      if (s.slip.lean) this.q.premultiply(this.q2.setFromAxisAngle(this.X, s.slip.lean));
      if (s.slip.tilt) this.q.premultiply(this.q2.setFromAxisAngle(this.Z, s.slip.tilt));
      this.p.x += s.slip.x; this.p.y += s.slip.y;
      this.write(p.kind, i, s);
    }
    for (const k of KINDS) this.batches[k].mesh.count = this.used[k];
    if (moved) this.felt = 0;
    return moved;
  }
  /** Film and string feel for what is under them: the newest piece every frame, the rest a few at a time. Once all of them have, and nothing has moved since, there is nothing new to feel. */
  private look(pieces: Piece[]): void {
    const n = pieces.length;
    if (!n || (this.felt += 4) > n + 8) return;
    for (let k = 0; k < Math.min(5, n); k++) {
      const p = pieces[k ? (this.turn = (this.turn + 1) % n) : n - 1]!, s = this.softs.get(p.id);
      if (s) { feel(s, p, pieces, this.softs); if (this.loose) s.seal = false; }
    }
  }
  private write(kind: Kind, i: number, s: Soft, size = 1): void {
    const b = this.batches[kind], [soft, limp, back, over, roof] = b.lanes;
    b.mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s.setScalar(size))); b.mesh.instanceMatrix.needsUpdate = true;
    if (kind === 'tampon') { const a = soft!.array, o = i * 16; a[o] = s.sway[0].x; a[o + 1] = s.sway[1].x; a[o + 2] = s.drop.x; for (let k = 0; k < s.trail.length; k++) a[o + 3 + k] = s.trail[k]!.x; }
    else { soft!.setXYZW(i, s.squash.x, s.load.x, s.bulge.x, s.flutter); limp!.setXYZW(i, s.wings[0].x, s.wings[1].x, s.ends.x, s.phase); back!.setXYZ(i, s.back[0].x, s.back[1].x, s.sealed); over!.setXYZW(i, s.over[0]!.x, s.over[1]!.x, s.over[2]!.x, s.along[0].x); roof!.setXYZW(i, s.over[3]!.x, s.over[4]!.x, s.over[5]!.x, s.along[1].x); }
    for (const lane of b.lanes) lane.needsUpdate = true;
  }
  /**
   * The piece in the player's hand: drawn past the live count so it never collides with a real slot. A new one drops into
   * the hand from just above and grows to size, and it follows the stack's height instead of snapping to it.
   * `tip` is how much of its tilt towards the player is left: 1 in the hand, fading as it falls, so it lands flat.
   * Returns true when its shadow should follow: once it has gone a third of a millimetre or turned a fifth of a degree. A piece that only bobs does that a dozen times a second.
   */
  setHeld(h: Held | null, x: number, bob: number, tilt: number, tip = 1): boolean {
    if (!h || this.used[h.kind] >= MAX) { this.holding = null; return false; }
    const s = this.hand[h.kind], y = h.y + bob + hoist(h), dt = this.dt;
    if (this.holding !== h) { this.holding = h; this.age = 0; s.take(new Soft(h.kind)); s.phase = turnOf(uTime.value * 7); this.at.y = y + 0.3; }
    this.age += dt; this.tilt = tilt; this.lean = LEAN[h.kind] * tip;
    this.at.set(x, this.at.y + (y - this.at.y) * (1 - Math.exp(-dt * 20)), 0);
    // A quick tap falls most of the way in the hand, so the string has to feel for the pile there too.
    if (h.kind === 'tampon') { if (this.at.y - h.ghostY < 0.8) { this.solid.rot = h.rot; feel(s, this.solid, this.pieces, this.softs); } else s.hang(); }
    s.step(x, this.at.y, dt);
    s.flutter = Math.max(s.flutter, 0.0025);
    this.q.set(h.rot.x, h.rot.y, h.rot.z, h.rot.w).premultiply(this.q2.setFromAxisAngle(this.X, this.lean)).premultiply(this.q2.setFromAxisAngle(this.Z, tilt));
    this.p.copy(this.at);
    // It stays out of sight for its first two frames, while the stack's new height is still being measured.
    const t = Math.min(1, Math.max(0, this.age - 0.034) / 0.2), size = t < 1 ? 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2 : 1;
    this.write(h.kind, this.used[h.kind], s, size);
    this.batches[h.kind].mesh.count = this.used[h.kind] + (t > 0 ? 1 : 0);
    const c = this.cast, far = t < 1 || this.p.distanceToSquared(c.p) > 1e-5 || 1 - Math.abs(this.q.dot(c.q)) > 1.5e-6;
    if (far) { c.p.copy(this.p); c.q.copy(this.q); }
    return far;
  }
  setGhost(h: Held | null): void {
    for (const k of KINDS) {
      const g = this.ghosts[k];
      g.visible = !!h && h.ghostOn && h.kind === k;
      if (g.visible && h) { g.position.set(h.x, h.ghostY, 0); g.quaternion.set(h.rot.x, h.rot.y, h.rot.z, h.rot.w); }
    }
  }
  /** The piece that landed squashes; whatever is under it bulges at the sides, less the further down it is. */
  impact(p: Piece, strength: number): void {
    const s = this.softs.get(p.id);
    if (s) { s.squash.v += 14 * strength; s.flutter = Math.max(s.flutter, 0.012 * strength); }
    if (s && p.kind === 'tampon') s.sway[0].v += 2.6 * strength * (p.id & 1 ? 1 : -1);      // the string whips
    for (const [id, o] of this.softs) {
      const q = this.places.get(id);
      if (id === p.id || !q) continue;
      const down = p.pos.y - q.pos.y;
      if (down > 0 && down < 1.6 && Math.abs(q.pos.x - p.pos.x) < 1.2) o.bulge.v += 0.55 * strength * Math.exp(-down * 2.2);
    }
  }
  /** The tower is coming down: from here on nothing lies tightly on anything. */
  loosen(): void { this.loose = true; this.felt = 0; for (const s of this.softs.values()) s.seal = false; }
  /** The room's reflections, for the plastic. */
  dress(env: THREE.Texture | null): void { this.plastic.envMap = env; this.plastic.needsUpdate = true; }
  /** Draws the next-piece pictures. Call once while loading, after `dress`. */
  async shoot(renderer: THREE.WebGLRenderer, rest: () => Promise<void>): Promise<void> {
    const ink = { pad: cotton('pad', this.relief, true), tampon: pearl(true), liner: cotton('liner', this.relief, true) };
    ink.tampon.envMap = this.plastic.envMap;
    this.thumbs = await drawThumbs(renderer, rest, (k, q, standing) => {
      const mesh = new THREE.InstancedMesh(this.shapes[k], ink[k], 1), s = new Soft(k);
      if (standing) { s.drop.x = -CORD.r; s.trail[1]!.x = 8; }
      this.q.copy(q); this.p.set(0, 0, 0); this.write(k, 0, s);
      mesh.setMatrixAt(0, this.m); mesh.frustumCulled = false;
      return mesh;
    });
    for (const k of KINDS) ink[k].dispose();
  }
  /** A transparent picture of one piece in one pose, as a data URL. */
  thumb(kind: Kind, pose: number): string { return this.thumbs.get(`${kind}${pose}`) ?? ''; }
  clear(): void { this.loose = false; this.felt = 0; this.slot.clear(); this.softs.clear(); this.places.clear(); this.holding = null; for (const k of KINDS) { this.used[k] = 0; this.batches[k].mesh.count = 0; } }
}

function withoutString(g: THREE.BufferGeometry): THREE.BufferAttribute {
  const index = g.getIndex()!, kit = g.getAttribute('kit'), keep: number[] = [];
  for (let i = 0; i < index.count; i += 3) if (kit.getY(index.getX(i)) < 0.5) keep.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
  return new THREE.BufferAttribute(new Uint16Array(keep), 1);
}
async function picture(bytes: ArrayBuffer, type: string): Promise<THREE.Texture> {
  const url = URL.createObjectURL(new Blob([bytes], { type })), img = new Image();
  img.src = url;
  try { await img.decode(); } finally { URL.revokeObjectURL(url); }
  const t = new THREE.Texture(img);
  t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
