import * as THREE from 'three';
import type { Loader } from '../boot/loader';
import { rng } from '../sim/director';
import { buildFloor, buildWall } from './room/bathroom';
import { buildMachine } from './room/machine';
import { buildMotes, buildSky, buildTiles } from './room/open';
import { buildEnvironment, cleanShadows, clocks, cloudTexture, FILL, grainTexture, KEY, levelShadows } from './room/shared';
import wallAvif from '../assets/wall.avif';
import wallBytes from '../assets/wall.avif?bytes';
import wallWebp from '../assets/wall.webp';

const HALF_W = 2.5, HALF_H = 4.8, MAP_W = 768, MAP_H = 1536;   // what the shadow map covers, and its texels
const TEXEL_X = (HALF_W * 2) / MAP_W, TEXEL_Y = (HALF_H * 2) / MAP_H;

const DOWN = 2.8;                      // seconds from the wall letting go to the last of it settled

/** The bathroom, the machine you stack on, the light, and the open dark above the wall. */
export class Room {
  readonly group = new THREE.Group();
  readonly key = new THREE.DirectionalLight(0xffffff, 2.75);
  /** A white bounce from the player's side. The room only gives back plum, so this leans a hair the other way and shaded white stays white. */
  private fill = new THREE.DirectionalLight(new THREE.Color(0.90, 1.0, 0.95), 0.92);
  private mending = false;
  private right = new THREE.Vector3(); private up = new THREE.Vector3();

  static prepare(loader: Loader): () => Promise<Room> {
    const t = loader.task(wallBytes);
    return async () => {
      const unpack = (b: ArrayBuffer, type: string) => { const u = URL.createObjectURL(new Blob([b], { type })); return new THREE.TextureLoader().loadAsync(u).finally(() => URL.revokeObjectURL(u)); };
      const photo = await loader.fetch(wallAvif, t).then((b) => unpack(b, 'image/avif')).catch(async () => unpack(await loader.fetch(wallWebp, t), 'image/webp'));
      photo.colorSpace = THREE.SRGBColorSpace; photo.anisotropy = 4;
      return new Room(photo);
    };
  }
  private constructor(photo: THREE.Texture) {
    cleanShadows(); levelShadows();
    const rand = rng(41), cloud = cloudTexture(), grain = grainTexture();
    this.group.add(buildMachine(cloud, grain), buildWall(photo, cloud), buildFloor(cloud), buildTiles(photo, cloud, grain, rand), buildSky(cloud, grain), buildMotes(rand));

    this.key.castShadow = true;
    const s = this.key.shadow, c = s.camera;
    s.mapSize.set(MAP_W, MAP_H); s.bias = -0.0001; s.normalBias = 0.012; s.radius = 1.8;
    c.left = -HALF_W; c.right = HALF_W; c.bottom = -HALF_H; c.top = HALF_H; c.near = 1; c.far = 26;
    this.right.crossVectors(THREE.Object3D.DEFAULT_UP, KEY).normalize(); this.up.crossVectors(KEY, this.right);
    this.group.add(this.key, this.key.target, this.fill, this.fill.target);
    this.aim(0);
  }
  /** Reflections for anything shiny. Build it once, after the renderer exists. */
  environment(renderer: THREE.WebGLRenderer): THREE.Texture { return (this.env ??= buildEnvironment(renderer)); }
  env: THREE.Texture | null = null;
  /** 0 in the bathroom, 1 out in the open. Set by the wall coming down, not by how high the stack is. */
  get altitude(): number { return clocks.uAlt.value; }

  /** Light and shadow travel with the stack top. `t` is seconds. `read` is that same top on the ruler, where bonuses count: two stacks with one number are in one place. */
  update(dt: number, topY: number, t: number, read = topY): void {
    const ease = Math.min(1, dt * 3);
    clocks.uTime.value = t;
    clocks.uTop.value += (topY - clocks.uTop.value) * ease; clocks.uRead.value += (read - clocks.uRead.value) * ease;
    const gone = clocks.uGone;
    if (this.mending) { gone.value = Math.max(0, gone.value - dt * 3); this.mending = gone.value > 0; } else if (gone.value) gone.value = Math.min(DOWN, gone.value + dt);
    clocks.uAlt.value = THREE.MathUtils.smoothstep(gone.value, 0.1, 1.5);
    this.aim(topY);
  }
  /** A new run starts in the bathroom. Whatever came down flies back up into place, quickly, while the camera comes back to the machine. */
  reset(): void { this.mending = clocks.uGone.value > 0; }

  /** The shadow camera only ever moves by whole texels of its own map, so shadow edges stay put while it climbs. */
  private aim(topY: number): void {
    const t = this.key.target.position.set(0, topY - 1.9, -0.2), a = t.dot(this.right), b = t.dot(this.up);
    t.addScaledVector(this.right, Math.round(a / TEXEL_X) * TEXEL_X - a).addScaledVector(this.up, Math.round(b / TEXEL_Y) * TEXEL_Y - b);
    this.key.position.copy(KEY).multiplyScalar(13).add(t);
    this.fill.target.position.copy(t); this.fill.position.copy(FILL).multiplyScalar(10).add(t);
  }
}
