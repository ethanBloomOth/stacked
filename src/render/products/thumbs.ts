import * as THREE from 'three';
import { SPECS, type Kind } from '../../sim/pieces';

const SIZE = 336, COLS = 4, ROWS = 2;
/** How far above the horizon each kind is looked at from. The sideways angle is the game's own, so the pose reads the same. */
const LOOK: Record<Kind, { pitch: number; yaw: number }> = { pad: { pitch: 0.72, yaw: 0.3 }, liner: { pitch: 0.72, yaw: 0.3 }, tampon: { pitch: 0.36, yaw: 0.42 } };

const WIDE = 1.5, MARGIN = 0.05;      // half the view for a first look, in world units; clear edge of the finished picture, as a share of it

/** Draws every piece in every pose and hands back transparent PNGs. `rest` is called between steps so the page can breathe; nothing else may draw meanwhile. */
export async function drawThumbs(renderer: THREE.WebGLRenderer, rest: () => Promise<void>, make: (kind: Kind, turn: THREE.Quaternion, standing: boolean) => THREE.Mesh): Promise<Map<string, string>> {
  const target = new THREE.WebGLRenderTarget(SIZE * COLS, SIZE * ROWS, { samples: 4 }), raw = new Uint8Array(target.width * target.height * 4);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(9, 1, 1, 60), key = new THREE.DirectionalLight(0xffffff, 2.5), rim = new THREE.DirectionalLight(0xc0ff71, 0.7);
  key.position.set(-4, 7, 5); rim.position.set(5, 1, -4); scene.add(key, rim);
  const before = { target: renderer.getRenderTarget(), auto: renderer.autoClear, colour: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() };
  const shots = (Object.keys(SPECS) as Kind[]).flatMap((kind) => SPECS[kind].poses.map((q, pose) => {
    const { pitch, yaw } = LOOK[kind], from = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)), side = new THREE.Vector3().crossVectors(THREE.Object3D.DEFAULT_UP, from).normalize();
    return { name: `${kind}${pose}`, kind, pose, turn: new THREE.Quaternion(q.x, q.y, q.z, q.w), from, side, top: new THREE.Vector3().crossVectors(from, side), centre: new THREE.Vector3(), half: WIDE };
  }));
  const at = (n: number, x: number, y: number): number => ((Math.floor(n / COLS) * SIZE + y) * target.width + (n % COLS) * SIZE + x) * 4;
  const draw = async (): Promise<void> => {
    renderer.setRenderTarget(target); renderer.setClearColor(0, 0); renderer.clear(); renderer.autoClear = false;
    for (const [n, s] of shots.entries()) {
      const mesh = make(s.kind, s.turn, s.pose === 1);
      cam.position.copy(s.centre).addScaledVector(s.from, s.half / Math.tan((cam.fov * Math.PI) / 360)); cam.lookAt(s.centre);
      scene.add(mesh);
      target.viewport.set((n % COLS) * SIZE, Math.floor(n / COLS) * SIZE, SIZE, SIZE); renderer.setRenderTarget(target);
      renderer.render(scene, cam);
      scene.remove(mesh); await rest();
    }
    renderer.autoClear = true;
    renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, raw);
  };
  // Drawn once from far off to see where the bent film and hanging string really end up, then again to fill the card.
  await draw();
  shots.forEach((s, n) => {
    let l = SIZE, r = 0, b = SIZE, t = 0;
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (raw[at(n, x, y) + 3]) { l = Math.min(l, x); r = Math.max(r, x + 1); b = Math.min(b, y); t = Math.max(t, y + 1); }
    const unit = (WIDE * 2) / SIZE;
    s.centre.addScaledVector(s.side, ((l + r - SIZE) / 2) * unit).addScaledVector(s.top, ((b + t - SIZE) / 2) * unit);
    s.half = ((Math.max(r - l, t - b) + 1) / 2) * unit / (1 - 2 * MARGIN);
  });
  await rest(); await draw(); await rest();
  const out = new Map<string, string>(), canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d')!, image = ctx.createImageData(SIZE, SIZE);
  for (const [n, s] of shots.entries()) {
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const o = at(n, x, y), d = ((SIZE - 1 - y) * SIZE + x) * 4, a = raw[o + 3]!;
      for (let k = 0; k < 3; k++) image.data[d + k] = a ? (raw[o + k]! * 255) / a : 0;       // edges were blended against clear black
      image.data[d + 3] = a;
    }
    ctx.putImageData(image, 0, 0); out.set(s.name, canvas.toDataURL('image/png')); await rest();
  }
  renderer.setRenderTarget(before.target); renderer.autoClear = before.auto; renderer.setClearColor(before.colour, before.alpha);
  target.dispose();
  return out;
}
