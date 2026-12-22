import * as THREE from 'three';
import type { Loader } from '../boot/loader';
import { BASE, CM, RULES } from '../sim/params';
import { CANVAS, CARD, HOUSE, LIME } from './palette';
import wallAvif from '../assets/wall.avif';
import wallWebp from '../assets/wall.webp';

/** The bathroom, the machine you stack on, the light, and the open dark above the wall. */
export class Room {
  readonly group = new THREE.Group();
  readonly key = new THREE.DirectionalLight(0xffffff, 2.1);
  static prepare(loader: Loader): () => Promise<Room> {
    const t = loader.task(50790);
    return async () => {
      const room = new Room();
      const load = (u: string) => new THREE.TextureLoader().loadAsync(u);
      const tex = await load(wallAvif).catch(() => load(wallWebp));
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const top = RULES.wallTopCm * CM + 0.5, h = top + BASE.height, w = h * (2000 / 1278);
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }));
      wall.position.set(0.6, top - h / 2, -BASE.halfDepth - 0.4);
      room.group.add(wall);
      loader.finish(t);
      return room;
    };
  }
  private constructor() {
    const body = new THREE.Mesh(new THREE.BoxGeometry(BASE.halfWidth * 2, BASE.height - 1, BASE.halfDepth * 2), new THREE.MeshStandardMaterial({ color: CARD, roughness: 0.5 }));
    body.position.y = -(BASE.height - 1) / 2; body.receiveShadow = body.castShadow = true;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 20), new THREE.MeshStandardMaterial({ color: HOUSE, roughness: 0.6 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -BASE.height; floor.receiveShadow = true;
    this.group.add(body, floor);
    this.key.position.set(-3, 9, 6); this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024); this.key.shadow.bias = -0.0006; this.key.shadow.normalBias = 0.012; this.key.shadow.radius = 4;
    const c = this.key.shadow.camera; c.left = -4; c.right = 4; c.top = 5; c.bottom = -5; c.near = 1; c.far = 24;
    const rim = new THREE.DirectionalLight(LIME, 1.6); rim.position.set(5, 3, -5);
    this.group.add(this.key, this.key.target, rim, new THREE.HemisphereLight(0xffffff, CANVAS, 0.55));
  }
  /** Light and shadow travel with the stack top. `t` is seconds. */
  update(_dt: number, topY: number, _t: number): void {
    this.key.target.position.set(0, topY - 1, 0); this.key.position.set(-3, topY + 8, 6);
  }
  reset(): void {}
}
