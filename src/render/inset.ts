import * as THREE from 'three';
import { BASE } from '../sim/params';
import type { Piece } from '../sim/world';
import { FRONT } from './fx';
import type { Stage } from './stage';

/** CSS pixels, measured from the bottom left like a thumb would. */
export interface Rect { left: number; bottom: number; width: number; height: number }
const SPAN = 3.45, SEE = 1.3, FOV = 24, YAW = 0.3, PITCH = 0.12, RADIUS = 8;
const EVERY = 1 / 31, STILL = 1 / 8, TOP = 4.5, CREEP = 5e-4;      // seconds between two pictures while anything in it moves, and while nothing does. It sees nothing above `TOP`, and less than `CREEP` a tick is two of its pixels a second
const LEAVE = -30, BACK = 60, SURE = 0.4;        // CSS px the machine's top stands above the bottom edge when the window opens, and when it may close, and the seconds it must stay up there first
const FAINT = 0.25, AIR = 6, HOLD = 1.5;         // how much of it is left while a tier is behind it, how near counts, CSS px, and the seconds it stays back after, so a falling piece going past cannot blink it

/** A small window onto the foundation, once it has scrolled away. The bottom of the stack is still what kills you. */
export class Inset {
  /** 0 to 1. The DOM frame should wear the same opacity. */
  alpha = 0;
  /** True once the machine's top is well below the bottom of the screen, until it is back for good. Judged by what the camera shows, so a wobble in the stack cannot blink it. */
  open = false;
  private cam = new THREE.PerspectiveCamera(FOV, 1, 1, 60);
  private target = new THREE.WebGLRenderTarget(1, 1, { samples: 4, stencilBuffer: false });
  private u = { map: { value: this.target.texture }, box: { value: new THREE.Vector4() }, size: { value: new THREE.Vector3() }, a: { value: 0 } };
  private quad: THREE.Mesh;
  private since = 1; private back = 0; private near = 0;
  private spot = new THREE.Vector3();

  constructor(stage: Stage) {
    // Tagged this way three writes display-ready colour here, exactly as it does to the canvas. That keeps one shader per
    // material: without it every material would swap programs twice a frame.
    Object.assign(this.target, { isXRRenderTarget: true });
    this.target.texture.colorSpace = THREE.SRGBColorSpace; this.target.texture.internalFormat = 'RGBA8';
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthTest: false, depthWrite: false,
      vertexShader: 'uniform vec4 box; varying vec2 v; void main(){ v = position.xy; gl_Position = vec4(box.xy + position.xy * box.zw, 0., 1.); }',
      fragmentShader: `uniform sampler2D map; uniform vec3 size; uniform float a; varying vec2 v;
        void main(){ vec2 q = abs(v) * size.xy - size.xy + size.z; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - size.z;
          gl_FragColor = vec4(texture2D(map, v * .5 + .5).rgb, a * clamp(.5 - d, 0., 1.)); }`,
    }));
    this.quad.frustumCulled = false; this.quad.renderOrder = 30; this.quad.layers.set(FRONT); this.quad.visible = false;
    stage.scene.add(this.quad);
  }
  /** Lower left, clear of the home indicator. On a short phone it is smaller and lower, so the top three tiers are always above it. The hairline round it goes to the same place. */
  static rect(): Rect {
    const safe = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sb')) || 0, short = innerHeight < 700;
    const r = { left: 14, bottom: safe + (short ? 20 : 96), width: short ? 72 : 88, height: short ? 92 : 112 }, line = document.querySelector<HTMLElement>('.hud .inset');
    if (line) for (const k of ['left', 'bottom', 'width', 'height'] as const) line.style[k] = `${r[k]}px`;
    return r;
  }

  /** Call after the main render, so the shadow map is already done and is only read here. It steps back while any of `pieces` is behind it, and is gone in a blink once the run is `over`. */
  render(stage: Stage, rect: Rect, dt: number, pieces: readonly Piece[], over: boolean): void {
    const up = (this.spot.set(BASE.halfWidth - 0.05, 0, -0.4).project(stage.camera).y + 1) * stage.height / 2;
    this.back = this.open && up > BACK ? this.back + dt : 0;
    if (up < LEAVE) this.open = true; else if (this.back > SURE) this.open = false;
    if (this.open && this.behind(stage, rect, pieces)) this.near = HOLD; else if (!this.back) this.near = Math.max(0, this.near - dt);      // on its way out it does not come forward again first
    const to = !this.open || over ? 0 : this.near ? FAINT : 1;
    this.alpha += (to - this.alpha) * (1 - Math.exp(-dt * (over ? 18 : to ? 5 : 9)));
    if (!to && this.alpha < 0.01) { this.alpha = 0; this.quad.visible = false; this.since = 1; return; }
    const r = stage.pixelRatio, w = Math.round(rect.width * r), h = Math.round(rect.height * r);
    this.u.a.value = this.alpha; this.quad.visible = true;
    this.u.size.value.set(w / 2, h / 2, RADIUS * r);
    this.u.box.value.set(((rect.left + rect.width / 2) / stage.width) * 2 - 1, ((rect.bottom + rect.height / 2) / stage.height) * 2 - 1, rect.width / stage.width, rect.height / stage.height);
    // It costs as much to draw as the pile itself, and a landing fifty pieces up does not stir the foot of it.
    if ((this.since += dt) < (this.stirs(pieces) ? EVERY : STILL)) return;
    this.since = 0;
    this.draw(stage, w, h);
  }
  private stirs(pieces: readonly Piece[]): boolean {
    for (const { pos: a, prevPos: b } of pieces) if (a.y < TOP && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > CREEP) return true;
    return false;
  }
  /** Is any piece drawn where the window is? */
  private behind(stage: Stage, rect: Rect, pieces: readonly Piece[]): boolean {
    const v = this.spot, right = rect.left + rect.width + AIR, high = rect.bottom + rect.height + AIR;
    for (const p of pieces) {
      // How far it reaches to the left, whichever way it is turned. A pad on its side still has its wings.
      const q = p.rot, along = Math.abs(1 - 2 * (q.y * q.y + q.z * q.z)), wide = p.kind === 'pad' ? 0.81 + 0.39 * along : p.spec.reach * along + 0.07;
      v.set(p.pos.x - wide, p.pos.y, p.pos.z).project(stage.camera);
      const y = ((v.y + 1) / 2) * stage.height;
      if (((v.x + 1) / 2) * stage.width < right && y > rect.bottom - AIR && y < high) return true;
    }
    return false;
  }
  /** Run once while loading so the target exists before it is needed. */
  warm(stage: Stage): void { this.draw(stage, 88, 112); }

  private draw(stage: Stage, w: number, h: number): void {
    const c = this.cam, gl = stage.renderer;
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    c.aspect = w / h;
    const dist = SPAN / (2 * Math.tan((FOV * Math.PI) / 360) * c.aspect);
    c.position.set(Math.sin(YAW) * Math.cos(PITCH) * dist, SEE + Math.sin(PITCH) * dist, Math.cos(YAW) * Math.cos(PITCH) * dist);
    c.lookAt(0, SEE, 0); c.near = dist - 6; c.far = dist + 20; c.updateProjectionMatrix();
    gl.setRenderTarget(this.target); gl.render(stage.scene, c); gl.setRenderTarget(null);
  }
}
