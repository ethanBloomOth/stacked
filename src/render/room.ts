import * as THREE from 'three';
import { rng } from '../sim/director';
import { buildFloor, buildWall } from './room/bathroom';
import { buildMachine } from './room/machine';
import { buildMotes, buildSky, buildTiles } from './room/open';
import { buildEnvironment, cleanShadows, clocks, cloudTexture, FILL, grainTexture, KEY, LAMP, levelShadows } from './room/shared';

const MAP_W = 768, MAP_H = 1536, TEXEL_X = (LAMP.halfW * 2) / MAP_W, TEXEL_Y = (LAMP.halfH * 2) / MAP_H;   // the shadow map, and the size of its texels

const DOWN = 2.8;                      // seconds from the wall letting go to the last of it settled

/** The address of the photo of the wall. When it is lost on the way she plays with the small one from inside the page, and the real one goes up when it lands. */
export interface Photo { now: string; later?: Promise<string> }

/** The bathroom, the machine you stack on, the light, and the open dark above the wall. */
export class Room {
  readonly group = new THREE.Group();
  readonly key = new THREE.DirectionalLight(0xffffff, 2.75);
  /** A white bounce from the player's side. The room only gives back plum, so this leans a hair the other way and shaded white stays white. */
  private fill = new THREE.DirectionalLight(new THREE.Color(0.90, 1.0, 0.95), 0.92);
  private mending = false;

  static async prepare(wall: Photo): Promise<Room> {
    const photo = new THREE.Texture(), hang = async (url: string): Promise<void> => {
      const i = new Image(); i.src = url; await i.decode();
      photo.dispose(); photo.image = i; photo.needsUpdate = true;
    };
    photo.colorSpace = THREE.SRGBColorSpace; photo.anisotropy = 4;
    await (wall.later ? hang(wall.now).catch(() => {}) : hang(wall.now));
    void wall.later?.then(hang).catch(() => {});
    return new Room(photo);
  }
  private constructor(photo: THREE.Texture) {
    cleanShadows(); levelShadows();
    const rand = rng(41), cloud = cloudTexture(), grain = grainTexture();
    this.group.add(buildMachine(cloud, grain), buildWall(photo, cloud), buildFloor(cloud), buildTiles(photo, cloud, grain, rand), buildSky(cloud, grain), buildMotes(rand));

    this.key.castShadow = true;
    const s = this.key.shadow, c = s.camera;
    s.mapSize.set(MAP_W, MAP_H); s.bias = -0.0001; s.normalBias = 0.012; s.radius = 1.8;
    c.left = -LAMP.halfW; c.right = LAMP.halfW; c.bottom = -LAMP.halfH; c.top = LAMP.halfH; c.near = LAMP.near; c.far = LAMP.far;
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
    const t = this.key.target.position.set(0, topY - 1.9, -0.2), a = t.dot(LAMP.right), b = t.dot(LAMP.up);
    t.addScaledVector(LAMP.right, Math.round(a / TEXEL_X) * TEXEL_X - a).addScaledVector(LAMP.up, Math.round(b / TEXEL_Y) * TEXEL_Y - b);
    this.key.position.copy(KEY).multiplyScalar(13).add(t);
    this.fill.target.position.copy(t); this.fill.position.copy(FILL).multiplyScalar(10).add(t);
  }
}
