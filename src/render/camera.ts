import * as THREE from 'three';
import type { Stage } from './stage';

/** Follows the stack top on a spring: a little late, a little past, then still. Sways with real instability. */
export class Rig {
  yaw = 0.3; pitch = 0.15;
  readonly look = new THREE.Vector3(0, 1.2, 0);
  private y = 1.2; private vy = 0;
  private w = 4.4; private vw = 0;
  private roll = 0; private sway = 0; private t = 0;
  private kick = 0; private vkick = 0; private shake = 0;
  span = 4.4;                        // world units visible across the screen at the stack

  constructor(private stage: Stage) {}
  /** The view is asked to put `top` a fixed way up the screen and show `span` units across. */
  update(dt: number, top: number, spanTo: number, danger: number, dir: number, stiff = 26): void {
    const s = this.stage, tall = s.height / s.width;
    const c = 2 * Math.sqrt(stiff) * 0.74; // under-damped on purpose: that is the overshoot
    this.vw += ((spanTo - this.w) * 9 - this.vw * 6) * dt; this.w += this.vw * dt;
    this.span = this.w;
    const high = this.w * tall, want = top + 0.5 - high * 0.5 + high * 0.44;
    this.vy += ((want - this.y) * stiff - this.vy * c) * dt; this.y += this.vy * dt;
    this.vkick += (-this.kick * 420 - this.vkick * 22) * dt; this.kick += this.vkick * dt;
    this.t += dt; this.shake *= Math.exp(-dt * 5);
    const d = Math.max(0, danger - 0.35) / 0.65;
    this.sway += (d - this.sway) * Math.min(1, dt * 3);
    const osc = Math.sin(this.t * 2.1) * 0.6 + Math.sin(this.t * 3.7 + 1) * 0.4;
    this.roll += ((dir * 0.012 + osc * 0.016) * this.sway - this.roll) * Math.min(1, dt * 5);
    const jx = Math.sin(this.t * 71) * this.shake * 0.05, jy = Math.cos(this.t * 83) * this.shake * 0.05;
    const dist = this.w / (2 * Math.tan((s.camera.fov * Math.PI) / 360) * s.camera.aspect);
    this.look.set(jx + osc * this.sway * 0.035, this.y + this.kick + jy, 0);
    const yaw = this.yaw + this.roll * 0.8, cp = Math.cos(this.pitch);
    s.camera.position.set(this.look.x + Math.sin(yaw) * cp * dist, this.look.y + Math.sin(this.pitch) * dist, Math.cos(yaw) * cp * dist);
    s.camera.up.set(Math.sin(this.roll), Math.cos(this.roll), 0);
    s.camera.lookAt(this.look);
    s.camera.far = dist + 40; s.camera.near = Math.max(1, dist - 14);
    s.camera.updateProjectionMatrix();
  }
  thump(v: number): void { this.vkick -= v; }
  rattle(v: number): void { this.shake = Math.max(this.shake, v); }
  snap(top: number, span: number): void { this.w = span; this.vw = 0; this.y = top + 0.5 - span * (this.stage.height / this.stage.width) * 0.06; this.vy = 0; }
  /** World units along x for one CSS pixel of thumb travel. */
  get perPixel(): number { return this.w / this.stage.width / Math.cos(this.yaw); }
}
