import * as THREE from 'three';
import { SPECS, type Kind } from '../../sim/pieces';

const SIZE = 336, COLS = 4, ROWS = 2;
/** How far above the horizon each kind is looked at from. The sideways angle is the game's own, so the pose reads the same. */
const LOOK: Record<Kind, { pitch: number; yaw: number }> = { pad: { pitch: 0.72, yaw: 0.3 }, liner: { pitch: 0.72, yaw: 0.3 }, tampon: { pitch: 0.36, yaw: 0.42 } };

/** Where a vertex ends up on the card. The string is bent by the shader, so its reach is worked out here the same way. */
function place(v: THREE.Vector3, kind: Kind, pose: number, turn: THREE.Quaternion): void {
  const s = kind === 'tampon' ? -0.525 - v.y : 0;
  if (s <= 0.01) { v.applyQuaternion(turn); return; }
  v.set(0, -0.525, 0).applyQuaternion(turn);
  if (pose === 1) v.z += Math.min(s, 0.26); else v.y -= s;
}

/** Draws every piece in every pose once, in a single pass, and hands back transparent PNGs. */
export function drawThumbs(renderer: THREE.WebGLRenderer, make: (kind: Kind, turn: THREE.Quaternion, standing: boolean) => THREE.Mesh): Map<string, string> {
  const target = new THREE.WebGLRenderTarget(SIZE * COLS, SIZE * ROWS, { samples: 4 });
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(9, 1, 1, 60), key = new THREE.DirectionalLight(0xffffff, 2.5), rim = new THREE.DirectionalLight(0xc0ff71, 0.7);
  key.position.set(-4, 7, 5); rim.position.set(5, 1, -4); scene.add(key, rim);
  const before = { target: renderer.getRenderTarget(), auto: renderer.autoClear, colour: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() }, names: string[] = [];
  const v = new THREE.Vector3(), centre = new THREE.Vector3(), side = new THREE.Vector3(), top = new THREE.Vector3();
  renderer.setRenderTarget(target); renderer.setClearColor(0, 0); renderer.clear(); renderer.autoClear = false;
  for (const kind of Object.keys(SPECS) as Kind[]) SPECS[kind].poses.forEach((q, pose) => {
    const n = names.push(`${kind}${pose}`) - 1, turn = new THREE.Quaternion(q.x, q.y, q.z, q.w), mesh = make(kind, turn, pose === 1), { pitch, yaw } = LOOK[kind];
    const from = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)), pos = mesh.geometry.getAttribute('position');
    // Frame the drawn shape itself, so a long pad and an upright tampon fill the card equally well.
    side.crossVectors(THREE.Object3D.DEFAULT_UP, from).normalize(); top.crossVectors(from, side);
    let l = 9, r = -9, b = 9, t = -9;
    for (let i = 0; i < pos.count; i++) { place(v.fromBufferAttribute(pos, i), kind, pose, turn); const x = v.dot(side), y = v.dot(top); l = Math.min(l, x); r = Math.max(r, x); b = Math.min(b, y); t = Math.max(t, y); }
    centre.copy(side).multiplyScalar((l + r) / 2).addScaledVector(top, (b + t) / 2);
    const half = Math.max(r - l, t - b) / 2;
    cam.position.copy(centre).addScaledVector(from, (half * 1.12) / Math.tan((cam.fov * Math.PI) / 360)); cam.lookAt(centre);
    scene.add(mesh);
    target.viewport.set((n % COLS) * SIZE, Math.floor(n / COLS) * SIZE, SIZE, SIZE); renderer.setRenderTarget(target);
    renderer.render(scene, cam);
    scene.remove(mesh);
  });
  const raw = new Uint8Array(target.width * target.height * 4), out = new Map<string, string>();
  renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, raw);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d')!, image = ctx.createImageData(SIZE, SIZE);
  names.forEach((name, n) => {
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const o = ((Math.floor(n / COLS) * SIZE + y) * target.width + (n % COLS) * SIZE + x) * 4, d = ((SIZE - 1 - y) * SIZE + x) * 4, a = raw[o + 3]!;
      for (let k = 0; k < 3; k++) image.data[d + k] = a ? (raw[o + k]! * 255) / a : 0;       // edges were blended against clear black
      image.data[d + 3] = a;
    }
    ctx.putImageData(image, 0, 0); out.set(name, canvas.toDataURL('image/png'));
  });
  renderer.setRenderTarget(before.target); renderer.autoClear = before.auto; renderer.setClearColor(before.colour, before.alpha);
  target.dispose();
  return out;
}
