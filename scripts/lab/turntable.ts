// Renders one product, or a stack settled by the real simulation, with the game's own mesh, material and shader. Driven by turntable.mjs through window.shoot().
import * as THREE from 'three';
import { Loader } from '../../src/boot/loader';
import { Products } from '../../src/render/products';
import { buildEnvironment } from '../../src/render/room/shared';
import { SPECS, axisAngle, extents, mul, type Kind } from '../../src/sim/pieces';
import { BASE } from '../../src/sim/params';
import { StackSim, type Held, type Piece, type Rapier } from '../../src/sim/world';
import * as RAPIER from '@dimforge/rapier3d';
import { engine } from '../../src/boot/engine';
import { instantiateRapier } from '../../src/sim/rapier-glue';

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.append(renderer.domElement);
await instantiateRapier(await (await fetch(engine.url)).arrayBuffer());
const products = await Products.prepare(new Loader(() => {}))();
products.dress(buildEnvironment(renderer)); void products.shoot(renderer, () => Promise.resolve());
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(20, 1, 0.5, 60), key = new THREE.DirectionalLight(0xffffff, 2.6), rim = new THREE.DirectionalLight(0xc0ff71, 1.3);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.35 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
const machine = new THREE.Mesh(new THREE.BoxGeometry(BASE.halfWidth * 2, 1, BASE.halfDepth * 2), new THREE.MeshLambertMaterial({ color: 0x4a484c }));
machine.position.y = -0.5; machine.receiveShadow = true;
key.position.set(-4.2, 7.2, 5.6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.018; key.shadow.radius = 2;
Object.assign(key.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 1, far: 20 });
rim.position.set(8.3, -2.7, -5);
scene.add(key, rim, products.group, floor, machine);

export interface Shot { kind: Kind; pose?: number; yaw?: number; pitch?: number; span?: number; at?: [number, number, number]; w?: number; h?: number; bg?: string; ground?: boolean; flip?: boolean; settle?: number; squash?: number; ghost?: boolean; pile?: number; stack?: Array<[Kind, number, number]> }
/** Drops the pieces one by one, as a player would, and waits for them to come to rest. */
function built(stack: NonNullable<Shot['stack']>): readonly Piece[] {
  const sim = new StackSim(RAPIER as unknown as Rapier, 7);
  for (const [kind, x, pose] of stack) {
    for (let g = 0; !sim.canDrop && g < 900; g++) sim.step();
    Object.assign(sim.held!, { kind, pose, yaw: 0, rot: SPECS[kind].poses[pose] }); sim.moveTo(x); sim.drop();
  }
  for (let i = 0; i < 240; i++) sim.step();
  return sim.pieces;
}
function shoot(o: Shot): void {
  const { kind, pose = 0, yaw = 0.3, pitch = 0.6, span = 2.7, at = [0, 0, 0], w = 1200, h = 900, bg = '#6d6a6c', ground = true, flip = false, settle = 60, squash = 0, ghost = false, pile = 1, stack } = o;
  renderer.setSize(w, h); scene.background = new THREE.Color(bg);
  products.clear();
  const spec = SPECS[kind], rot = flip ? mul(axisAngle('x', 180), spec.poses[pose]!) : spec.poses[pose]!, lift = -extents(spec, rot).lo, pieces: Piece[] = stack ? [...built(stack)] : [];
  if (!stack) for (let i = 0; i < pile; i++) { const pos = { x: 0, y: lift + (ground ? 0 : 1) + i * 0.0755, z: 0 }; pieces.push({ id: i, kind, spec, pose, pos, prevPos: pos, rot, prevRot: rot, lost: false } as unknown as Piece); }
  floor.visible = ground && !stack; machine.visible = !!stack;
  for (let i = 0; i < settle; i++) products.sync(pieces, 1, 1 / 60);
  if (squash) { products.impact(pieces[pile - 1]!, squash); for (let i = 0; i < 3; i++) products.sync(pieces, 1, 1 / 60); }
  products.setGhost(ghost ? ({ kind, pose, x: 0, ghostY: lift + pile * 0.0755, ghostOn: true, rot } as unknown as Held) : null);
  const d = span / 2 / Math.tan((camera.fov * Math.PI) / 360) / (w / h), look = new THREE.Vector3(at[0], at[1] + (ground ? lift : lift + 1), at[2]);
  camera.aspect = w / h; camera.position.set(look.x + Math.sin(yaw) * Math.cos(pitch) * d, look.y + Math.sin(pitch) * d, look.z + Math.cos(yaw) * Math.cos(pitch) * d);
  camera.up.set(0, pitch > 1.5 ? 0 : 1, pitch > 1.5 ? -1 : 0); camera.lookAt(look); camera.updateProjectionMatrix();
  renderer.render(scene, camera);
}
Object.assign(window, { shoot, thumb: (k: Kind, p: number) => products.thumb(k, p), info: renderer.info, ready: true });
