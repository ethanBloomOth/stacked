import * as THREE from 'three';
import { CANVAS } from './palette';
import { comparesDepth } from './shadowcheck';

const LEAST = 0.62, LOOK = 40;                    // the softest the picture may get, and how many frames make one look at the speed
const IDEAL = 1000 / 60, SLOW = 19.5, CLEAN = 45;  // ms a frame should take, and may on average before a look counts as slow, and how many clean looks in a row, half a minute, earn some sharpness back
const SOON = 28, CAPPED = 37;                      // a phone saving its battery hands out 30 frames a second, dead even and never one sooner. One that cannot keep up stutters between that and 60, and only that one is helped by fewer pixels

/** Owns the canvas, the renderer and resolution. Everything else hangs off `scene`. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(24, 0.46, 1, 120);
  width = 1; height = 1;
  private scale = 1; private stale = true;
  /** This look so far: frames, their milliseconds, and how many came sooner than a capped phone could manage. Then how many looks in a row were slow, and how many clean. */
  private n = 0; private sum = 0; private soon = 0; private slow = 0; private clean = 0;
  /** The last cut in resolution, until it has proved itself: how slow frames were before it, and what to go back to. How many may still fail, and how many clean looks it takes to give some back. */
  private was = 0; private back = 1; private tries = 2; private patience = CLEAN;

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
  /** The canvas itself waits for `render`. Changing its size wipes it, so that only ever happens on the way into the next picture. */
  resize(): void {
    this.width = Math.max(1, innerWidth); this.height = Math.max(1, innerHeight); this.stale = true;
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
  }
  /** Trades resolution for frame rate, only while a phone keeps missing and only if it works. Whatever buys no speed is given straight back. A long clean spell earns some back too, until that proves too much once, and then it stays where it is. */
  adapt(frameMs: number): void {
    if (frameMs > 80) return;                                                // not a slow frame but a gap: she was somewhere else
    this.sum += frameMs; if (frameMs < SOON) this.soon++;
    if (++this.n < LOOK) return;
    const ms = this.sum / LOOK, late = ms > SLOW && (this.soon > 1 || ms > CAPPED), was = this.was;
    this.n = this.sum = this.soon = this.was = 0;
    if (was && ms > Math.max((was + IDEAL) / 2, was * 0.8)) { this.tries--; this.slow = -20; this.to(this.back); return; }      // and it is not asked again for a while
    this.slow = late ? this.slow + 1 : 0; this.clean = ms < IDEAL + 1 ? this.clean + 1 : 0;
    if (this.slow > 1 && this.tries && this.scale > LEAST) {
      this.was = ms; this.back = this.scale; this.slow = 0; if (this.patience > CLEAN) this.patience = Infinity;
      this.to(Math.max(LEAST, this.scale * Math.min(0.9, Math.sqrt(IDEAL / ms))));      // straight to the size that would do it
    } else if (this.scale < 1 && this.tries && this.clean > this.patience) { this.clean = 0; this.patience *= 2; this.to(Math.min(1, this.scale / 0.88)); }
  }
  private to(scale: number): void { this.scale = scale; this.stale = true; }
  render(): void {
    if (this.stale) { this.stale = false; this.renderer.setDrawingBufferSize(this.width, this.height, this.pixelRatio); }
    this.renderer.render(this.scene, this.camera);
  }
}
