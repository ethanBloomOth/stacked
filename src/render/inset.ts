import * as THREE from 'three';
import { BASE } from '../sim/params';
import { FRONT } from './fx';
import type { Stage } from './stage';

/** CSS pixels, measured from the bottom left like a thumb would. */
export interface Rect { left: number; bottom: number; width: number; height: number }
const SPAN = 3.45, SEE = 1.3, FOV = 24, YAW = 0.3, PITCH = 0.12, RADIUS = 8, EVERY = 1 / 31;

/** A small window onto the foundation, once it has scrolled away. The bottom of the stack is still what kills you. */
export class Inset {
  /** 0 to 1. The DOM frame should wear the same opacity. */
  alpha = 0;
  /** True from the moment the machine's top has sunk to the bottom edge of the screen. Whoever was standing on it can stand on this. */
  open = false;
  private cam = new THREE.PerspectiveCamera(FOV, 1, 1, 60);
  private target = new THREE.WebGLRenderTarget(1, 1, { samples: 4, stencilBuffer: false });
  private u = { map: { value: this.target.texture }, box: { value: new THREE.Vector4() }, size: { value: new THREE.Vector3() }, a: { value: 0 } };
  private quad: THREE.Mesh;
  private wait = 0;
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
  /** The default window: 88 by 112, bottom left, clear of the home indicator. */
  static rect(): Rect { return { left: 14, bottom: 96 + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sb')) || 0), width: 88, height: 112 }; }

  /** Call after the main render, so the shadow map is already done and is only read here. */
  render(stage: Stage, rect: Rect, topY: number, dt: number): void {
    // Measured where Pip stands: she leaves with her feet still showing, and only goes back once there is room for her.
    const y = this.spot.set(BASE.halfWidth - 0.05, 0, -0.4).project(stage.camera).y * stage.height / 2, gone = this.open = topY > 2 && y < (this.open ? 70 : 22) - stage.height / 2;
    this.alpha += ((gone ? 1 : 0) - this.alpha) * (1 - Math.exp(-dt * (gone ? 5 : 9)));
    if (!gone && this.alpha < 0.01) { this.alpha = 0; this.quad.visible = false; this.wait = 0; return; }
    const r = stage.pixelRatio, w = Math.round(rect.width * r), h = Math.round(rect.height * r);
    this.u.a.value = this.alpha; this.quad.visible = true;
    this.u.size.value.set(w / 2, h / 2, RADIUS * r);
    this.u.box.value.set(((rect.left + rect.width / 2) / stage.width) * 2 - 1, ((rect.bottom + rect.height / 2) / stage.height) * 2 - 1, rect.width / stage.width, rect.height / stage.height);
    if ((this.wait -= dt) > 0) return;
    this.wait = EVERY;
    this.draw(stage, w, h);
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
