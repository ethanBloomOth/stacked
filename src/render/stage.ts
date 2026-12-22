import * as THREE from 'three';
import { CANVAS } from './palette';
import { comparesDepth } from './shadowcheck';

/** Owns the canvas, the renderer and resolution. Everything else hangs off `scene`. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(24, 0.46, 1, 120);
  width = 1; height = 1;
  private scale = 1;
  private slow = 0; private fast = 0;

  constructor(host: HTMLElement) {
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance', stencil: false }));
    r.setClearColor(CANVAS, 1);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping;       // brand hexes must land exactly
    r.shadowMap.enabled = true;
    r.shadowMap.type = comparesDepth(r.getContext() as WebGL2RenderingContext) ? THREE.PCFShadowMap : THREE.BasicShadowMap;
    r.resetState();
    r.shadowMap.autoUpdate = false;
    r.domElement.className = 'gl';
    host.appendChild(r.domElement);
    this.resize();
    addEventListener('resize', () => this.resize());
  }
  get pixelRatio(): number { return Math.min(devicePixelRatio || 1, 2) * this.scale; }
  resize(): void {
    this.width = Math.max(1, innerWidth); this.height = Math.max(1, innerHeight);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
  }
  /** Trade resolution for frame rate, slowly and only when a device keeps missing. Never bounces back and forth. */
  adapt(frameMs: number): void {
    if (frameMs > 19 && frameMs < 80) { this.slow++; this.fast = 0; } else if (frameMs < 17.2) { this.fast++; this.slow = Math.max(0, this.slow - 0.5); }
    if (this.slow > 45 && this.scale > 0.62) { this.scale = Math.max(0.62, this.scale - 0.12); this.slow = 0; this.resize(); }
  }
  render(): void { this.renderer.render(this.scene, this.camera); }
}
