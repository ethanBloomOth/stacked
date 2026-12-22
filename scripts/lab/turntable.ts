// Renders one product large with the game's own mesh, material and shader. Driven by turntable.mjs through window.shoot().
import * as THREE from 'three';
import { Loader } from '../../src/boot/loader';
import { Products } from '../../src/render/products';
import { SPECS, axisAngle, extents, mul, type Kind } from '../../src/sim/pieces';
import type { Held, Piece } from '../../src/sim/world';

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.append(renderer.domElement);
const products = await Products.prepare(new Loader(() => {}))();
products.shoot(renderer);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(20, 1, 0.5, 60), key = new THREE.DirectionalLight(0xffffff, 2.6), rim = new THREE.DirectionalLight(0xc0ff71, 1.3);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.35 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
key.position.set(-4.2, 7.2, 5.6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.018; key.shadow.radius = 2;
Object.assign(key.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 1, far: 20 });
rim.position.set(8.3, -2.7, -5);
scene.add(key, rim, products.group, floor);

export interface Shot { kind: Kind; pose?: number; yaw?: number; pitch?: number; span?: number; at?: [number, number, number]; w?: number; h?: number; bg?: string; ground?: boolean; flip?: boolean; settle?: number; squash?: number; ghost?: boolean; pile?: number }
function shoot(o: Shot): void {
  const { kind, pose = 0, yaw = 0.3, pitch = 0.6, span = 2.7, at = [0, 0, 0], w = 1200, h = 900, bg = '#6d6a6c', ground = true, flip = false, settle = 60, squash = 0, ghost = false, pile = 1 } = o;
  renderer.setSize(w, h); scene.background = new THREE.Color(bg);
  products.clear();
  const spec = SPECS[kind], rot = flip ? mul(axisAngle('x', 180), spec.poses[pose]!) : spec.poses[pose]!, lift = -extents(spec, rot).lo, pieces: Piece[] = [];
  for (let i = 0; i < pile; i++) { const pos = { x: 0, y: lift + (ground ? 0 : 1) + i * 0.0755, z: 0 }; pieces.push({ id: i, kind, spec, pose, pos, prevPos: pos, rot, prevRot: rot, lost: false } as unknown as Piece); }
  floor.visible = ground;
  for (let i = 0; i < settle; i++) products.sync(pieces, 1, 1 / 60);
  if (squash) { products.impact(pieces[pile - 1]!, squash); for (let i = 0; i < 3; i++) products.sync(pieces, 1, 1 / 60); }
  products.setGhost(ghost ? ({ kind, pose, x: 0, ghostY: lift + pile * 0.0755, ghostOn: true, rot } as unknown as Held) : null);
  const d = span / 2 / Math.tan((camera.fov * Math.PI) / 360) / (w / h), look = new THREE.Vector3(at[0], at[1] + (ground ? lift : lift + 1), at[2]);
  camera.aspect = w / h; camera.position.set(look.x + Math.sin(yaw) * Math.cos(pitch) * d, look.y + Math.sin(pitch) * d, look.z + Math.cos(yaw) * Math.cos(pitch) * d);
  camera.up.set(0, pitch > 1.5 ? 0 : 1, pitch > 1.5 ? -1 : 0); camera.lookAt(look); camera.updateProjectionMatrix();
  renderer.render(scene, camera);
}
Object.assign(window, { shoot, thumb: (k: Kind, p: number) => products.thumb(k, p), info: renderer.info, ready: true });
