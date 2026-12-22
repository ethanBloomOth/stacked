import * as THREE from 'three';
import { SPECS, extents, type Kind } from '../sim/pieces';
import { BASE, RULES } from '../sim/params';
import type { Held, Piece } from '../sim/world';

/** Camera layer for things that belong to the main view only, never to the foundation window. */
export const FRONT = 1;

const MAX = 1024, STRIDE = 16;
// What a particle is. One shader draws them all, so the whole system is one draw call.
const PUFF = 0, FIBRE = 1, SPARK = 2, MOTE = 3, GLINT = 4, RING = 5, CRACK = 6, COIL = 7, BEAM = 8;
const WHITE = 0, LIME = 1, RED = 2;

/** Everything is solved from its birth in the vertex shader: the CPU writes a particle once and never touches it again. */
const VERT = `
attribute vec4 a, b, c, d;                  // position + birth, velocity + life, size kind seed tint, gravity drag wander extra
uniform float uT;
varying vec2 v; varying vec4 s; varying float glow; flat varying vec3 k;   // k: kind, tint, seed
vec3 path(float t) {
  if (c.y == 7.) { float r = b.x * (1. + .5 * t), h = d.w + b.z * t; return a.xyz + vec3(cos(h) * r, b.y * t * (1. - .18 * t), sin(h) * r); }
  float e = (1. - exp(-d.y * t)) / d.y, u = c.z * 6.2832, w = d.z * (1. - exp(-1.6 * t));
  return a.xyz + b.xyz * e - vec3(0., d.x * (t - e) / d.y, 0.) + w * vec3(sin(t * 1.7 + u), .45 * sin(t * 1.3 + u * 2.1), cos(t * 1.4 + u * 1.7));
}
void main() {
  float t = uT - a.w, life = c.y == 7. ? d.x : b.w, q = t / life, z = c.x;
  v = position.xy; s = vec4(0.); k = vec3(c.y, c.w, c.z); glow = 0.;
  if (t < 0. || q >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  if (c.y == 5.) {                          // a flat ring lying in the plane of the contact
    float g = z * (1. - pow(1. - q, 4.)), m = g + .05; vec2 h = b.xy; v = position.xy * (h + m); s = vec4(h, g, z);
    glow = (1. - q) * (1. - q) * d.z;
    gl_Position = projectionMatrix * viewMatrix * vec4(a.xyz + vec3(v.x * cos(b.z), v.x * sin(b.z) + .014, v.y), 1.); return;
  }
  vec4 p = viewMatrix * vec4(path(t), 1.);
  if (c.y == 0.) {                          // cotton: opens fast, then hangs and thins
    float r = z * (.5 + .7 * (1. - exp(-8. * t)) + .35 * q), n = c.z * 6.2832 + t * .35 * (c.z - .5);
    p.xy += r * position.xy; p.z += r * .6; v = mat2(cos(n), sin(n), -sin(n), cos(n)) * position.xy; s.xy = position.xy;
    glow = smoothstep(0., .035, t) * pow(1. - q, 1.3) * d.w;
  } else if (c.y == 1.) {                   // a loose fibre, tumbling
    float n = c.z * 6.2832 + sin(t * 1.1 + c.z * 9.) * 1.1 + t * .5; vec2 f = vec2(position.x * mix(.45, 1., abs(cos(t * 1.6 + c.z * 5.))), position.y) * z;
    p.xy += mat2(cos(n), sin(n), -sin(n), cos(n)) * f; s.x = d.w;
    glow = smoothstep(0., .12, t) * smoothstep(1., .55, q);
  } else if (c.y == 7.) {                   // one link of a ribbon. Neighbours share their end points and tangents, so it has no joints
    float u = position.x > 0. ? t : max(0., t - d.y), r = z * (1. - .6 * u / life) * (.75 + .4 * sin(d.w + b.z * u));
    vec2 f = normalize((viewMatrix * vec4(path(u + .004) - path(u - .004), 0.)).xy + 1e-5);
    p = viewMatrix * vec4(path(u), 1.); v = vec2(0., position.y * r * 3.); p.xy += vec2(-f.y, f.x) * v.y; s = vec4(1., r, 0., 0.); glow = pow(1. - u / life, .8);
  } else if (c.y == 2.) {                   // a streak from where it was to where it is
    vec4 o = viewMatrix * vec4(path(max(0., t - .06)), 1.);
    float r = z * (1. - q * .6); vec2 m = p.xy - o.xy; float l = length(m); vec2 f = l > 1e-4 ? m / l : vec2(1., 0.);
    v = vec2(position.x > 0. ? l + r * 3. : -r * 3., position.y * r * 3.); s = vec4(l, r, 0., 0.);
    p.xy = o.xy + f * v.x + vec2(-f.y, f.x) * v.y; glow = pow(1. - q, .7) * smoothstep(0., .02, t);
  } else if (c.y == 3.) {                   // a dot: dust when white, an ember when lime
    p.xy += position.xy * z; glow = smoothstep(0., .04, t) * (1. - q) * (c.w > .5 ? .65 + .35 * sin(t * 11. + c.z * 40.) : 1.);
  } else if (c.y == 4.) {                   // a glint: out, then gone
    float r = z * sin(3.1416 * pow(q, .38)); p.xy += position.xy * r; p.z += .12; glow = 1. - q * q;
  } else if (c.y == 6.) {                   // a crack
    vec2 f = position.xy * vec2(z * .34, z); p.xy += mat2(cos(d.w), sin(d.w), -sin(d.w), cos(d.w)) * f; p.z += .5; s = vec4(t / .07, z, 0., 0.); glow = pow(1. - q, 1.4);
  } else {                                  // a wash of light behind the stack
    p = viewMatrix * vec4(a.xyz + vec3(position.x * z, (position.y * .5 + .5) * d.w, 0.), 1.); s.x = t * 1.9; glow = sin(3.1416 * pow(q, .45)) * d.z;
  }
  gl_Position = projectionMatrix * p;
}`;
const FRAG = `
uniform sampler2D lint;
varying vec2 v; varying vec4 s; varying float glow; flat varying vec3 k;
const vec3 LIME = vec3(192., 255., 113.) / 255., RED = vec3(237., 63., 33.) / 255.;
float grad(float d) { return max(length(vec2(dFdx(d), dFdy(d))), 1e-5); }
float line(float d, float px) { return clamp(px * .5 + .5 - abs(d) / grad(d), 0., 1.); }
float zig(float y) { float n = y * 4.5 + k.z * 17., i = floor(n); vec2 h = fract(sin(vec2(i, i + 1.) * 127.1) * 43758.55) * 2. - 1.; return mix(h.x, h.y, fract(n)) * .55; }
void main() {
  vec3 c = k.y < .5 ? vec3(1.) : k.y < 1.5 ? LIME : RED; float a = 0., add = 0.;
  if (k.x == 0.) {
    vec2 cell = vec2(mod(floor(k.z * 4.), 2.), floor(k.z * 2.)); a = texture2D(lint, (clamp(v, -.98, .98) * .5 + .5 + cell) * .5).r;
    c *= .74 + .26 * smoothstep(-.7, .6, s.y - s.x * .55);         // lit from the upper left, like everything else in the room
  } else if (k.x == 1.) { float y = v.y - s.x * (v.x * v.x - .45) - s.x * .6 * v.x * (1. - v.x * v.x); a = line(y, 1.1) * smoothstep(1., .3, abs(v.x)) * .6; }
  else if (k.x == 2. || k.x == 7.) {
    bool on = k.x == 7.; float x = clamp(v.x, 0., s.x), n = on || s.x < .001 ? 1. : x / s.x, r = s.y * n, y = abs(v.y), l = on ? y : length(vec2(v.x - x, y)), e = grad(l);
    a = clamp(.5 + (r - l) / e, 0., 1.) * n; float h = exp(-l * l / (s.y * s.y * 1.6)) * .38 * n * n * (1. - a); a += h; add = h / max(a, 1e-4);
  } else if (k.x == 3.) { a = smoothstep(1., .35, length(v)); add = k.y > .5 ? .5 : 0.; }
  else if (k.x == 4.) { vec2 q = abs(v); a = clamp(max(0., 1. - q.x) * exp(-q.y * 26.) + max(0., 1. - q.y) * exp(-q.x * 26.) + exp(-dot(q, q) * 60.), 0., 1.); add = .4; }
  else if (k.x == 5.) {
    vec2 q = abs(v) - s.xy + .14; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .14, o = d - s.z;
    float wash = o < 0. && d > 0. ? exp(o / (s.w * .22 + .01)) * .34 : 0.; float n = line(o, 1.1 + 1.6 * glow); a = max(n, wash); add = .6 * (1. - n);
  } else if (k.x == 6.) {
    float y = v.y, x = v.x - zig(y), open = step(1. - s.x * 2., -y + 0.) , w = 1. - abs(y);
    a = line(x, 1. + 3.5 * w) * smoothstep(0., .25, w) * open; float h = exp(-x * x * 18.) * .3 * w * open; add = h * (1. - a) / max(a + h, 1e-4); a = max(a, h);
  } else { float y = v.y * .5 + .5; a = exp(-v.x * v.x * 5.) * smoothstep(0., .08, y) * smoothstep(1., .2, y) * smoothstep(0., .35, s.x - y); add = 1.; }
  a *= glow; gl_FragColor = vec4(c * a, a * (1. - add));
}`;

type Foot = { hx: number; hz: number; lo: number; hi: number };
const KINDS: Kind[] = ['pad', 'tampon', 'liner'];
/** Half width, half depth, underside and top of every kind in every pose, worked out once. */
const FOOT = Object.fromEntries(KINDS.map((k) => [k, SPECS[k].poses.map((q, i): Foot => {
  const e = extents(SPECS[k], q), turned = k !== 'tampon' && i === 1, w = k === 'pad' ? 0.36 : 0.3;
  return { hx: (e.right - e.left) / 2, hz: k === 'tampon' ? (i === 0 ? 0.475 : 0.065) : turned ? (k === 'pad' ? 0.42 : 0.75) : w, lo: k === 'tampon' ? e.lo : 0, hi: e.hi };
})])) as Record<Kind, Foot[]>;
const foot = (p: { kind: Kind; pose: number }): Foot => FOOT[p.kind][p.pose]!;
const R = Math.random, spread = (n: number): number => (R() * 2 - 1) * n;

/** Particles and light flourishes. Everything is pooled: nothing allocates during play. */
export class Fx {
  readonly group = new THREE.Group();
  private data = new Float32Array(MAX * STRIDE);
  private buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE).setUsage(THREE.DynamicDrawUsage);
  private mesh: THREE.Mesh; private lines: THREE.Mesh;
  private time = { value: 0 };
  private drop = { from: { value: new THREE.Vector4() }, a: { value: 0 }, t: this.time };
  private on = false;
  private i = 0; private until = 0; private topY = 0; private shed = 0;
  private recent: (Piece | null)[] = [null, null, null, null, null]; private n = 0; private last: Piece | null = null;

  constructor() {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
    'abcd'.split('').forEach((n, i) => geo.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    geo.instanceCount = MAX;
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { uT: this.time, lint: { value: lint() } }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide }));
    this.mesh.renderOrder = 10;
    // Two hairlines, one at each edge of the held piece. Dashes are fixed in the world and walk slowly down.
    this.lines = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 1, -1, -1, 1, -1, -1, 0, 1, 1, 0, 1, 1, 1, 1, -1, 1, 1]), 3)).setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]),
      new THREE.ShaderMaterial({ uniforms: this.drop, transparent: true, depthWrite: false,
        vertexShader: 'uniform vec4 from; varying vec3 v; void main(){ float y = mix(from.z, from.y, position.y); v = vec3(position.xy, y); gl_Position = projectionMatrix * viewMatrix * vec4(from.x + position.z * from.w + position.x * .02, y, 0., 1.); }',
        fragmentShader: `uniform float a, t; varying vec3 v;
          void main(){ float w = fwidth(v.x), f = fract(v.z * 9. + t * 1.1), e = fwidth(v.z * 9.);
            gl_FragColor = vec4(192. / 255., 1., 113. / 255., a * clamp(1.1 - abs(v.x) / w, 0., 1.) * clamp((.28 - abs(f - .5)) / e + .5, 0., 1.) * smoothstep(0., .12, v.y) * smoothstep(1., .75, v.y)); }` }));
    this.lines.renderOrder = 9; this.lines.visible = false;
    for (const m of [this.mesh, this.lines]) { m.frustumCulled = false; m.layers.set(FRONT); this.group.add(m); }
    this.reset();
  }

  private put(kind: number, tint: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, delay = 0, gravity = 0, drag = 1, wander = 0, extra = 0): void {
    const o = this.i * STRIDE, d = this.data, born = this.time.value + delay;
    this.i = (this.i + 1) % MAX;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = born; d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = life;
    d[o + 8] = size; d[o + 9] = kind; d[o + 10] = R(); d[o + 11] = tint; d[o + 12] = gravity; d[o + 13] = drag; d[o + 14] = wander; d[o + 15] = extra;
    this.until = Math.max(this.until, born + life); this.buffer.needsUpdate = true;
  }
  private ring(p: Piece, grow: number, life: number, delay: number, power: number): void {
    const f = foot(p), tilt = 2 * Math.atan2(p.rot.z, p.rot.w), y = p.kind === 'pad' || p.kind === 'liner' ? p.pos.y : p.pos.y + f.lo;
    this.put(RING, LIME, p.pos.x, y, 0, f.hx, f.hz, p.kind === 'tampon' ? 0 : tilt, life, grow, delay, 0, 1, power);
  }
  private spark(tint: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, delay = 0, gravity = 6): void { this.put(SPARK, tint, x, y, z, vx, vy, vz, life, size, delay, gravity, 2.2); }
  /** One ribbon climbing around a centre line, thinning to nothing at its tail. */
  private coil(x: number, y: number, radius: number, rise: number, turns: number, life: number, size: number, count: number, step: number, from = 2.6): void {
    for (let j = 0; j < count; j++) this.put(COIL, LIME, x, y, 0, radius, rise, turns * 6.2832, life, size * (1 - (j / count) * 0.9), j * step, life, step, 0, from);
  }
  /** A scrap of fluff that comes loose and floats: mostly tufts, now and then one long thread. */
  private fluff(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, delay: number, sink: number, drag: number, wander: number): void {
    if (R() < 0.7) this.put(PUFF, WHITE, x, y, z, vx, vy, vz, life, 0.022 + R() * 0.05, delay, sink, drag, wander, 1.05);
    else this.put(FIBRE, WHITE, x, y, z, vx, vy, vz, life, 0.06 + R() * 0.08, delay, sink * 0.7, drag, wander, spread(0.3));
  }

  land(x: number, y: number, p: Piece, impact: number): void {
    const f = foot(p), k = Math.max(0.35, impact);
    if (p.kind === 'tampon') {
      for (let i = 0; i < 9; i++) { const s = i & 1 ? 1 : -1; this.put(MOTE, WHITE, x + s * 0.05, y + 0.02, f.hz + 0.02, s * (0.5 + R() * 1.7) * k, 0.1 + R() * 0.7, 0.2 + R() * 0.5, 0.2 + R() * 0.2, 0.011 + R() * 0.012, 0, 2, 7); }
      return;
    }
    this.last = p;
    const soft = p.kind === 'pad' ? 1 : 0.55, n = Math.round((14 + 22 * k) * soft);
    for (let i = 0; i < n; i++) {
      const s = i & 1 ? 1 : -1, u = Math.sqrt(R()), out = (0.3 + 2.9 * u * u) * k;
      this.put(PUFF, WHITE, p.pos.x + s * f.hx * (0.25 + 0.75 * u), y + spread(0.03), f.hz * (0.5 + R() * 0.6), s * out, (R() * 0.75 - 0.12) * k, (0.2 + R() * 0.9) * k, 0.5 + R() * 0.75, (0.09 + R() * 0.13) * (0.65 + 0.5 * k) * (0.6 + soft * 0.4), R() * 0.03, 0.12, 5.2, 0.03, 0.9);
    }
    for (let i = 0; i < Math.round((5 + 7 * k) * soft); i++) {
      const s = i & 1 ? 1 : -1;
      this.fluff(p.pos.x + s * f.hx * (0.4 + R() * 0.6), y + 0.03, f.hz * (0.6 + R() * 0.6), s * (0.5 + R() * 1.6) * k, (0.5 + R() * 1.2) * k, 0.3 + R() * 0.4, 1.7 + R() * 1.7, 0.02, 0.32, 2.8, 0.16);
    }
  }
  /** One is a click. Five ripples down through every piece that earned it. */
  clean(p: Piece, streak: number): void {
    const n = ((streak - 1) % RULES.streakLength) + 1, f = foot(p), y = p.pos.y + f.lo;
    if (streak <= 1) this.recent.fill(null);
    this.recent[this.n = (this.n + 1) % 5] = p;
    this.ring(p, 0.16 + n * 0.07, 0.34 + n * 0.045, 0, 0.75 + n * 0.05);
    if (n >= 4) this.ring(p, 0.5 + n * 0.12, 0.5 + n * 0.05, 0.07, 0.7);
    for (let i = 1; i < n; i++) { const q = this.recent[(this.n - i + 5) % 5]; if (q && !q.lost) this.ring(q, 0.12 + n * 0.03, 0.36, i * 0.055, 0.85 - i * 0.09); }
    const count = 4 + n * n * 1.4 + n * 2;
    for (let i = 0; i < count; i++) {
      const s = i & 1 ? 1 : -1, u = R(), go = (0.5 + 1.7 * R() * R()) * (1.3 + n * 0.45), up = R() * 1.25;
      this.spark(LIME, p.pos.x + s * f.hx * (1 - 0.55 * u * u), y + 0.03, f.hz * spread(1), s * Math.cos(up) * go, (0.15 + Math.sin(up)) * go, spread(0.8), 0.24 + R() * 0.3 + n * 0.04, 0.0038 + R() * 0.0045 + n * 0.0004, R() * 0.05);
    }
  }
  /** Rises up and off the top: around the stack for a streak, tight around the column for the hero. */
  bonus(p: Piece): void {
    const hero = p.kind === 'tampon', y = p.pos.y + foot(p).lo;
    if (hero) this.coil(p.pos.x, y, 0.2, 2.2, 2.4, 0.9, 0.018, 44, 0.009); else this.coil(p.pos.x, y - 0.55, 1.12, 2.5, 1.7, 1.05, 0.024, 64, 0.0085);
    this.put(BEAM, LIME, p.pos.x, y - 0.4, -0.95, 0, 0, 0, 1.1, hero ? 0.5 : 1.25, 0.05, 0, 1, 0.24, hero ? 2.4 : 4);
    for (let i = 0; i < 16; i++) this.put(MOTE, LIME, p.pos.x + spread(hero ? 0.2 : 0.95), y + R() * 0.6, spread(0.5), spread(0.25), 1 + R() * 1.6, spread(0.2), 0.8 + R() * 0.8, 0.012 + R() * 0.014, R() * 0.35, -0.2, 1.4, 0.1);
  }
  /** Both wing tips catch the light the moment they grip. */
  interlock(p: Piece): void {
    const { x, y, z, w } = p.rot;
    for (const s of [-0.91, 0.91]) this.put(GLINT, LIME, p.pos.x + s * 2 * (x * z + w * y), p.pos.y + 0.02 + s * 2 * (y * z - w * x), s * (1 - 2 * (x * x + y * y)), 0, 0, 0, 0.42, 0.18, 0.04);
  }
  /** `x` only says which side it went. The mark is made where the player is looking. */
  strike(x: number): void {
    const s = x < 0 ? -1 : 1, low = this.topY < 3.6, px = s * (low ? 1.5 : 1.28), py = low ? 0 : this.topY - 0.55;
    this.put(CRACK, RED, px, py + 0.05, 0.4, 0, 0, 0, 0.55, 0.95, 0, 0, 1, 0, s * 0.3);
    this.put(CRACK, RED, px, py - 0.1, 0.4, 0, 0, 0, 0.42, 0.55, 0.04, 0, 1, 0, s * -0.75);
    for (let i = 0; i < 46; i++) this.spark(RED, px, py + spread(0.35), 0.3 + spread(0.3), s * (0.4 + R() * 4.6), -0.6 + R() * 4, spread(1.4), 0.4 + R() * 0.55, 0.0045 + R() * 0.007, R() * 0.04, 11);
  }
  /** Over the top of the wall and into the open. */
  milestone(y: number): void {
    for (let i = 0; i < 3; i++) this.put(RING, LIME, 0, y, 0, 0.3, 0.3, 0, 1.25 + i * 0.12, 5 - i * 0.8, i * 0.13, 0, 1, 1 - i * 0.2);
    this.put(BEAM, LIME, 0, y - 3.2, -0.95, 0, 0, 0, 2.3, 2.1, 0, 0, 1, 0.42, 11);
    this.coil(0, y - 1.8, 1.2, 4.6, 1.5, 1.6, 0.034, 84, 0.009); this.coil(0, y - 1.8, 1.45, 4.2, 1.2, 1.6, 0.02, 70, 0.009, 5.4);
    for (let i = 0; i < 80; i++) this.spark(LIME, spread(1.15), y + 0.05, spread(0.35), spread(3.4), 3.4 + R() * 7.4, spread(1.6), 0.8 + R() * 0.9, 0.0055 + R() * 0.006, 0.08 + R() * 0.22, 8.5);
    for (let i = 0; i < 46; i++) this.put(MOTE, LIME, spread(2.2), y + spread(1.6), spread(1), spread(0.7), 0.7 + R() * 2, spread(0.4), 1.8 + R() * 1.8, 0.012 + R() * 0.018, 0.2 + R() * 0.9, -0.12, 1, 0.22);
    for (let i = 0; i < 34; i++) this.fluff(spread(1.6), y - R() * 2.4, 0.3 + R() * 0.8, spread(0.8), 1 + R() * 2.2, 0.2, 2.4 + R() * 1.6, R() * 0.5, -0.05, 1.3, 0.3);
  }
  /** Everything heavy goes down. Everything light goes up. */
  collapse(y: number): void {
    for (let i = 0; i < 100; i++) this.put(PUFF, WHITE, spread(1.35), R() * y, 0.2 + spread(0.6), spread(2.6), 0.2 + R() * 2.2, spread(0.7), 1.6 + R() * 2.2, 0.18 + R() * R() * 0.75, R() * R() * 0.8, -0.45, 1.8, 0.25, 0.85);
    for (let i = 0; i < 150; i++) this.fluff(spread(1.4), R() * y, 0.2 + spread(0.9), spread(3), 0.5 + R() * 2.8, spread(1), 2.4 + R() * 2.2, R() * 0.8, -0.2, 1.5, 0.36);
    // What reaches the floor throws up its own.
    for (let i = 0; i < 40; i++) { const s = spread(3.4); this.put(PUFF, WHITE, s, 0.1 - BASE.height, 0.4 + R() * 1.8, s * 0.5 + spread(1.2), 0.2 + R() * 0.8, 0.3, 1 + R(), 0.18 + R() * 0.3, 0.75 + R() * 1.2, -0.05, 2.4, 0.1, 0.4); }
  }

  /** Fine dashed pair from the held piece to where it will land. `half` is half the piece's width. */
  guide(x: number, yFrom: number, yTo: number, on: boolean, half = 0.5): void {
    this.on = on && yFrom - yTo > 0.12;
    if (this.on) this.drop.from.value.set(x, yFrom, yTo, half);
  }
  /** The same, straight from what is in the player's hand. */
  aim(h: Held | null, x: number): void {
    if (!h) { this.on = false; return; }
    const f = foot(h);
    this.guide(x, h.y + f.lo, h.ghostY + f.hi, h.ghostOn, f.hx);
  }

  update(dt: number, topY: number, danger: number): void {
    this.time.value += dt; this.topY = topY;
    const a = this.drop.a; a.value += ((this.on ? 0.6 : 0) - a.value) * (1 - Math.exp(-dt * (this.on ? 9 : 22)));
    this.lines.visible = a.value > 0.01;
    // A stack under strain shakes a little cotton loose. The player sees it before they know why they are worried.
    this.shed += Math.max(0, danger - RULES.alarmOn) * 26 * dt;
    if (this.shed >= 1) {
      this.shed--;
      const p = this.last, f = p && !p.lost ? foot(p) : null;
      if (p && f) this.fluff(p.pos.x + spread(f.hx), p.pos.y - 0.02, f.hz * R(), spread(0.2), 0, 0.1, 1.2 + R(), 0, 0.8, 1.6, 0.08);
    }
    this.mesh.visible = this.time.value < this.until;
  }
  reset(): void {
    for (let i = 0; i < MAX; i++) this.data[i * STRIDE + 3] = 1e9;
    this.buffer.needsUpdate = true; this.time.value = this.until = this.shed = 0; this.recent.fill(null); this.last = null; this.on = false;
  }
}

/** Four tufts of cotton, drawn as a few hundred fine crossing threads. */
function lint(): THREE.Texture {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = c.height = 256; g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); g.globalCompositeOperation = 'lighter'; g.strokeStyle = '#fff'; g.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const x = (i & 1) * 128 + 64, y = (i >> 1) * 128 + 64;
    for (let b = 0; b < 13; b++) {
      const r = 11 + R() * 17, bx = x + spread(30), by = y + spread(24), s = g.createRadialGradient(bx, by, 0, bx, by, r);
      s.addColorStop(0, 'rgba(255,255,255,.26)'); s.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = s; g.fillRect(bx - r, by - r, r * 2, r * 2);
    }
    for (let j = 0; j < 260; j++) {
      const n = R() * 6.2832, r = 40 * Math.sqrt(R()), px = x + Math.cos(n) * r, py = y + Math.sin(n) * r * 0.9, l = 4 + R() * 8, t = R() * 6.2832;
      g.globalAlpha = 0.03 + 0.13 * (1 - r / 44); g.lineWidth = 0.6 + R() * 0.7; g.beginPath(); g.moveTo(px, py);
      g.quadraticCurveTo(px + Math.cos(t) * l * 0.6 + spread(5), py + Math.sin(t) * l * 0.6 + spread(5), px + Math.cos(t) * l, py + Math.sin(t) * l); g.stroke();
    }
    g.globalAlpha = 1;
  }
  const t = new THREE.CanvasTexture(c);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
