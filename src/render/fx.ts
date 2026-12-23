import * as THREE from 'three';
import { DIM, SPECS, extents, type Kind, type Quat } from '../sim/pieces';
import { BASE, CM, RULES } from '../sim/params';
import type { Held, Piece, Vec } from '../sim/world';

/** Camera layer for things that belong to the main view only, never to the foundation window. */
export const FRONT = 1;

const MAX = 1024, STRIDE = 16;
// What a particle is. One shader draws them all, so the whole system is one draw call.
const PUFF = 0, FIBRE = 1, SPARK = 2, MOTE = 3, DENT = 4, RING = 5, CRACK = 6, COIL = 7, BEAM = 8;
const WHITE = 0, LIME = 1, RED = 2, PLUM = 3;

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
  if (c.y == 4.) {                          // the shade of a dimple pressed into cotton, easing out as it fills
    v = position.xy; glow = (1. - q) * (1. - q); gl_Position = projectionMatrix * viewMatrix * vec4(a.xyz + vec3(v.x * b.x, 0., v.y * b.y), 1.); return;
  }
  if (c.y == 5.) {                          // a flat ring lying in the plane of the contact. k.z: how much of its near side shows
    k.z = d.w;
    float g = z * (1. - pow(1. - q, 4.)), m = g + .05; vec2 h = b.xy; v = position.xy * (h + m); s = vec4(h, g, z);
    glow = (1. - q) * (1. - q) * d.z;
    gl_Position = projectionMatrix * viewMatrix * vec4(a.xyz + vec3(v.x * cos(b.z), v.x * sin(b.z) + .014, v.y), 1.); return;
  }
  vec3 w = path(t); vec4 p = viewMatrix * vec4(w, 1.);
  if (c.y == 0.) {                          // cotton: opens fast, then hangs and thins. It comes to rest on the floor, or the floor would cut it off in a straight line
    float r = z * (.5 + .7 * (1. - exp(-8. * t)) + .35 * q), n = c.z * 6.2832 + t * .35 * (c.z - .5);
    p.xy += r * position.xy; p.y += max(0., r * .95 - w.y - ${BASE.height.toFixed(1)}); p.z += r * .6; v = mat2(cos(n), sin(n), -sin(n), cos(n)) * position.xy; s.xy = position.xy;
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
const vec3 LIME = vec3(192., 255., 113.) / 255., RED = vec3(237., 63., 33.) / 255., PLUM = vec3(21., 6., 9.) / 255.;
float grad(float d) { return max(length(vec2(dFdx(d), dFdy(d))), 1e-5); }
float line(float d, float px) { return clamp(px * .5 + .5 - abs(d) / grad(d), 0., 1.); }
float zig(float y) { float n = y * 6.5 + k.z * 17., i = floor(n); vec2 h = fract(sin(vec2(i, i + 1.) * 127.1) * 43758.55) * 2. - 1.; return mix(h.x, h.y, fract(n)) * .42; }
void main() {
  vec3 c = k.y < .5 ? vec3(1.) : k.y < 1.5 ? LIME : k.y < 2.5 ? RED : PLUM; float a = 0., add = 0.;
  if (k.x == 0.) {
    vec2 cell = vec2(mod(floor(k.z * 4.), 2.), floor(k.z * 2.)); a = texture2D(lint, (clamp(v, -.98, .98) * .5 + .5 + cell) * .5).r;
    c *= .74 + .26 * smoothstep(-.7, .6, s.y - s.x * .55);         // lit from the upper left, like everything else in the room
  } else if (k.x == 1.) { float y = v.y - s.x * (v.x * v.x - .45) - s.x * .6 * v.x * (1. - v.x * v.x); a = line(y, 1.1) * smoothstep(1., .3, abs(v.x)) * .6; }
  else if (k.x == 2. || k.x == 7.) {
    bool on = k.x == 7.; float x = clamp(v.x, 0., s.x), n = on || s.x < .001 ? 1. : x / s.x, r = s.y * n, y = abs(v.y), l = on ? y : length(vec2(v.x - x, y)), e = grad(l);
    a = clamp(.5 + (r - l) / e, 0., 1.) * n; float h = exp(-l * l / (s.y * s.y * 1.6)) * .38 * n * n * (1. - a); a += h; add = h / max(a, 1e-4);
  } else if (k.x == 3.) { a = smoothstep(1., .35, length(v)); add = k.y > .5 ? .5 : 0.; }
  else if (k.x == 4.) a = smoothstep(1., .2, length(v)) * .72;
  else if (k.x == 5.) {
    float r = min(s.x, s.y); vec2 q = abs(v) - s.xy + r; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r, o = d - s.z;      // ends as round as the piece's own
    float wash = o < 0. && d > 0. ? exp(o / (s.w * .22 + .01)) * .46 : 0.; float n = line(o, 1.4 + 2.8 * glow); a = max(n, wash); add = .6 * (1. - n);
    if (v.y > 0.) a *= mix(smoothstep(s.x - .1, s.x + .08, abs(v.x - v.y * .31)), 1., k.z);      // it comes out from under the piece, so its near side never runs across the face. .31 is SKEW
  } else if (k.x == 6.) {
    float y = v.y, x = v.x - zig(y), open = step(1. - s.x * 2., -y), w = 1. - abs(y);
    a = line(x, 1. + 3.5 * w) * smoothstep(0., .25, w) * open; float h = exp(-x * x * 18.) * .3 * w * open; add = h * (1. - a) / max(a + h, 1e-4); a = max(a, h);
  } else { float y = v.y * .5 + .5; a = exp(-v.x * v.x * 5.) * smoothstep(0., .08, y) * smoothstep(1., .2, y) * smoothstep(0., .35, s.x - y); add = -2.5; }          // darkens what is behind it first: lime over plum goes khaki
  a = min(1., a * glow); gl_FragColor = vec4(c * a, a * (1. - add));
}`;

type Foot = { hx: number; hz: number; lo: number; hi: number };
const KINDS: Kind[] = ['pad', 'tampon', 'liner'];
/** Half width, half depth, underside and top of every kind in every pose, worked out once. */
const FOOT = Object.fromEntries(KINDS.map((k) => [k, SPECS[k].poses.map((q, i): Foot => {
  const e = extents(SPECS[k], q), turned = k !== 'tampon' && i === 1, w = k === 'pad' ? 0.36 : 0.3;
  return { hx: (e.right - e.left) / 2, hz: k === 'tampon' ? (i === 0 ? 0.475 : 0.065) : turned ? (k === 'pad' ? 0.42 : 0.75) : w, lo: k === 'tampon' ? e.lo : 0, hi: e.hi };
})])) as Record<Kind, Foot[]>;
export const foot = (p: { kind: Kind; pose: number }): Foot => FOOT[p.kind][p.pose]!;
const SKEW = Math.tan(0.3);            // the camera's turn to the side in play
const R = Math.random, clamp = THREE.MathUtils.clamp, spread = (n: number): number => (R() * 2 - 1) * n;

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
    const f = foot(p), sheet = p.kind !== 'tampon', tilt = 2 * Math.atan2(p.rot.z, p.rot.w), seam = sheet && !p.pose ? DIM[p.kind as 'pad' | 'liner'].rise * CM : 0;      // both ends curve down, and that is where it shows. Never under the machine's top
    this.put(RING, LIME, p.pos.x, Math.max(0, p.pos.y + f.lo - seam), 0, f.hx, f.hz, sheet ? tilt : 0, life, grow, delay, 0, 1, power, sheet ? 0 : 1);
  }
  private spark(tint: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, delay = 0, gravity = 6): void { this.put(SPARK, tint, x, y, z, vx, vy, vz, life, size, delay, gravity, 2.2); }
  /** One ribbon climbing around a centre line, thinning to nothing at its tail. It is born with half a turn behind it, round the front from right to left and out of sight at both ends: any less of it, seen from the side, is a bent stick. */
  private coil(x: number, y: number, radius: number, rise: number, turns: number, life: number, size: number, count: number, step: number, from = -0.25): void {
    const born = 0.5 / turns;
    for (let j = 0; j < count; j++) this.put(COIL, LIME, x, y, 0, radius, rise, turns * 6.2832, life + born, size * (1 - (j / count) * 0.9), j * step - born, life + born, step, 0, from);
  }
  /** A scrap of fluff that comes loose and floats: mostly tufts, now and then one long thread. */
  private fluff(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, delay: number, sink: number, drag: number, wander: number): void {
    if (R() < 0.7) this.put(PUFF, WHITE, x, y, z, vx, vy, vz, life, 0.022 + R() * 0.05, delay, sink, drag, wander, 1.05);
    else this.put(FIBRE, WHITE, x, y, z, vx, vy, vz, life, 0.06 + R() * 0.08, delay, sink * 0.7, drag, wander, spread(0.3));
  }

  /** Air and fluff squeezed out at both ends. Gone within a third of a second, so the landing itself is what you watch. */
  land(x: number, y: number, p: Piece, impact: number): void {
    const f = foot(p), k = Math.max(0.35, impact);
    if (p.kind === 'tampon') {
      if (y > 0.03) this.put(DENT, PLUM, p.pos.x, p.pos.y + f.lo + 0.012, 0, f.hx + 0.16, Math.min(0.3, f.hz + 0.2), 0, 0.42, 1);
      for (let i = 0; i < 10; i++) { const s = i & 1 ? 1 : -1; this.put(MOTE, WHITE, x + s * (0.05 + R() * 0.05), y + 0.02, f.hz + 0.02, s * (0.7 + R() * 2.4) * k, 0.15 + R() * 1.1, 0.2 + R() * 0.5, 0.2 + R() * 0.14, 0.013 + R() * 0.013, 0, 2, 7); }
      return;
    }
    this.last = p;
    // The camera stands to the right, so depth reads as a shift to the left. Cancelling it makes the two ends match.
    const pad = p.kind === 'pad', n = pad ? 14 + Math.round(16 * k) : 16;
    for (let i = 0; i < n; i++) {
      const s = i & 1 ? 1 : -1, u = Math.sqrt(R()), z = f.hz * (0.2 + R() * 0.8), out = (0.5 + (pad ? 2.6 : 3.4) * u * u) * k, vz = (0.1 + R() * 0.5) * k;
      this.put(PUFF, WHITE, p.pos.x + s * f.hx * (0.5 + 0.5 * u) + z * SKEW, y + spread(0.025), z, s * out + vz * SKEW, (R() * (pad ? 0.8 : 0.3) - 0.1) * k, vz, 0.2 + R() * 0.16, (0.06 + R() * 0.09) * (pad ? 1 : 0.62), R() * 0.02, 0.12, 6, 0, 0.8);
    }
    for (let i = 0; i < (pad ? 5 : 3); i++) {
      const s = i & 1 ? 1 : -1;
      this.fluff(p.pos.x + s * f.hx * (0.6 + R() * 0.4), y + 0.03, f.hz * (0.6 + R() * 0.6), s * (0.5 + R() * 1.4) * k, (0.5 + R()) * k, 0.3 + R() * 0.4, 0.7 + R() * 0.7, 0.02, 0.32, 2.8, 0.16);
    }
  }
  /** None is a nod. One is a click. It builds to five, which ripples down through every piece that earned it, then holds a steady small ring between fives. */
  clean(p: Piece, streak: number): void {
    const five = streak > 0 && streak % RULES.streakLength === 0, n = five ? 5 : streak < 5 ? streak : 2, f = foot(p);
    if (streak <= 1) this.recent.fill(null);
    this.recent[this.n = (this.n + 1) % 5] = p;
    this.ring(p, 0.2 + n * 0.07, 0.3 + n * 0.02, 0, 0.6 + n * 0.08);
    if (five) for (let i = 1; i < n; i++) { const q = this.recent[(this.n - i + 5) % 5]; if (q && !q.lost) this.ring(q, 0.3, 0.36, i * 0.055, 0.85 - i * 0.12); }
    for (let i = 0, count = five ? 34 : 3 + n * 2; i < count; i++) {
      const s = i & 1 ? 1 : -1, u = R(), go = (0.6 + 1.7 * R() * R()) * (1.7 + n * 0.42), up = R() * 1.25;
      this.spark(LIME, p.pos.x + s * f.hx * (1 - 0.55 * u * u), p.pos.y + f.lo + 0.03, f.hz * spread(1), s * Math.cos(up) * go, (0.15 + Math.sin(up)) * go, spread(0.8), 0.2 + R() * 0.2 + (five ? 0.2 : 0), 0.0055 + R() * 0.006, R() * 0.04);
    }
  }
  /** Rises up and off the top: around the stack for a streak, tight around the column for the hero. */
  bonus(p: Piece): void {
    const hero = p.kind === 'tampon', y = p.pos.y + foot(p).lo;
    if (hero) this.coil(p.pos.x, y, 0.2, 2.2, 2.4, 0.9, 0.018, 44, 0.009); else this.coil(p.pos.x, y - 0.55, 1.12, 2.5, 1.7, 1.05, 0.024, 64, 0.0085);
    this.put(BEAM, LIME, p.pos.x, y - 0.4, -0.95, 0, 0, 0, 1.1, hero ? 0.5 : 1.25, 0.05, 0, 1, 0.24, hero ? 2.4 : 4);
    for (let i = 0; i < 16; i++) this.put(MOTE, LIME, p.pos.x + spread(hero ? 0.2 : 0.95), y + R() * 0.6, spread(0.5), spread(0.25), 1 + R() * 1.6, spread(0.2), 0.8 + R() * 0.8, 0.012 + R() * 0.014, R() * 0.35, -0.2, 1.4, 0.1);
  }
  /** `x` only says which side it went. The mark is made where the player is looking. */
  strike(x: number, n: number): void {
    const tone = n < 3 ? WHITE : RED;                    // red is the last warning's alone
    const s = x < 0 ? -1 : 1, top = this.topY, px = s * 1.36, py = top < 2.6 ? 0.3 + top * 0.45 : top - 0.95;
    this.put(CRACK, tone, px, py + 0.05, 0.4, 0, 0, 0, 0.6, 1.05, 0, 0, 1, 0, s * 0.3);
    this.put(CRACK, tone, px, py - 0.1, 0.4, 0, 0, 0, 0.42, 0.55, 0.04, 0, 1, 0, s * -0.75);
    for (let i = 0; i < 46; i++) this.spark(tone, px, py + spread(0.35), 0.3 + spread(0.3), s * (0.6 + R() * R() * 8), -1.4 + R() * 6, spread(1.6), 0.4 + R() * 0.55, 0.0045 + R() * 0.007, R() * 0.04, 11);
  }
  /** Over the top of the wall and into the open. */
  milestone(y: number): void {
    for (let i = 0; i < 3; i++) this.put(RING, LIME, 0, y, 0, 0.3, 0.3, 0, 1.25 + i * 0.12, 5 - i * 0.8, i * 0.13, 0, 1, 1 - i * 0.2, 1);
    this.coil(0, y - 1.8, 1.2, 4.6, 1.5, 1.6, 0.034, 84, 0.009); this.coil(0, y - 1.8, 1.45, 4.2, 1.2, 1.6, 0.02, 70, 0.009, 2.9);
    for (let i = 0; i < 80; i++) this.spark(LIME, spread(1.15), y + 0.05, spread(0.35), spread(3.4), 3.4 + R() * 7.4, spread(1.6), 0.8 + R() * 0.9, 0.0055 + R() * 0.006, 0.08 + R() * 0.22, 8.5);
    for (let i = 0; i < 46; i++) this.put(MOTE, LIME, spread(2.2), y + spread(1.6), spread(1), spread(0.7), 0.7 + R() * 2, spread(0.4), 1.8 + R() * 1.8, 0.012 + R() * 0.018, 0.2 + R() * 0.9, -0.12, 1, 0.22);
    for (let i = 0; i < 34; i++) this.fluff(spread(1.6), y - R() * 2.4, 0.3 + R() * 0.8, spread(0.8), 1 + R() * 2.2, 0.2, 2.4 + R() * 1.6, R() * 0.5, -0.05, 1.3, 0.3);
  }
  /** Every storey throws out its stuffing as it goes. */
  collapse(pieces: readonly Piece[]): void {
    const every = Math.max(1, pieces.length / 42);
    for (let i = 0; i < pieces.length; i += every) { const p = pieces[Math.floor(i)]!; if (p.pos.y > 0) this.tufts(p, p.kind === 'tampon' ? 1 : 2, 1, 2); }
  }
  /** Something came down hard, `force` 0 to 1. Cotton on whatever it met. */
  knock(p: Piece, force: number): void { this.tufts(p, p.kind === 'tampon' ? 1 : 1 + Math.round(force * 2.4), 0.45 + force * 0.75, 1); }
  /** Dense white tufts off both ends of a piece and towards the player: out fast, stopped by the air, then slowly down. Never up, where the number is. */
  private tufts(p: Piece, n: number, power: number, loose: number): void {
    const { x, y, z } = p.pos, hx = foot(p).hx, floor = 0.12 - BASE.height;
    for (let i = 0; i < n; i++) {
      const s = R() < 0.5 ? -1 : 1, big = R();
      this.put(PUFF, WHITE, x + s * hx * R(), Math.max(floor, y + spread(0.12)), z + 0.15 + R() * 0.45, s * (0.6 + R() * 4.4) * power, (R() * 2 - 0.5) * power, (0.3 + R() * 1.6) * power, 0.7 + R() * 0.9, (0.2 + 0.36 * big * big) * (0.5 + 0.5 * power), 0, 1.5, 3.4, 0.1, 2.8);
    }
    for (let i = 0; i < loose; i++) this.fluff(x + spread(hx), Math.max(floor, y), z + 0.3, spread(4) * power, (0.4 + R() * 1.8) * power, R() * power, 1.2 + R() * 1.2, 0, 0.7, 2.2, 0.2);
  }

  /** Fine dashed pair from the held piece to where it will land. `half` is half the piece's width. */
  guide(x: number, yFrom: number, yTo: number, on: boolean, half = 0.5): void {
    this.on = on && yFrom - yTo > 0.12;
    if (this.on) this.drop.from.value.set(x, yFrom, yTo, half);
  }
  /** The same, straight from what is in the player's hand, `down` from where it hangs. It stands on the outline, which is where the thumb is. */
  aim(h: Held | null, down: number): void {
    if (!h) { this.on = false; return; }
    const f = foot(h);
    this.guide(h.x, h.y - down + f.lo, h.ghostY + f.hi, h.ghostOn, f.hx);
  }

  /** Nothing is held up there any more, so nothing hangs from it: the dashes go at once instead of fading. */
  unaim(): void { this.on = false; this.drop.a.value = 0; }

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

/**
 * Is a landing as good as certain to be judged clean? `worst` is the greatest danger since contact, `lean` the one now, and `spare` the degrees of tilt the pile has left:
 * within one of its edge it stands quite calmly until it goes, so there the verdict is waited for.
 * A tall tower can stand quite still with a steady lean, so what gives a doubtful landing away is the piece itself: it is
 * still rocking, or lying on a slope. scripts/lab/sure.ts counts how often this is right.
 */
export function sure(p: Piece, worst: number, lean: number, spare: number): boolean { return worst < RULES.alarmOn && lean < 0.6 && spare > 1 && poised(p); }
/**
 * While a tower is on the move past the alarm line nothing set on it can be clean, however well it is placed.
 * This is the landing that still deserves a nod: level, still, and the lean no worse than `before` the touch. `stir` is the fastest
 * thing in the pile. While something is on its way off, a nod would come just ahead of the warning.
 */
export function tidy(p: Piece, worst: number, lean: number, before: number, stir: number): boolean { return worst >= RULES.alarmOn && lean < RULES.criticalOn && lean <= before + 0.02 && stir < 0.3 && poised(p); }
function poised(p: Piece): boolean {
  const q = p.rot, slope = p.kind === 'tampon' ? 0 : 2 * (q.x * q.y + q.w * q.z);
  return p.supported && Math.abs(p.spin) + 2 * Math.abs(slope) < 0.6;
}

/** Seconds a tampon spends in the air after its first touch. Its second tick is timed to this. */
export const HOP = 0.085;
/** How a piece differs from a falling brick, `q` of the way down: it floats, rocks and slides, and is back on the true line as it lands. */
const FLOAT: Record<Kind, number> = { pad: 0, tampon: -0.05, liner: 0.17 };
/** An upright tampon is held this much higher than it hangs in the simulation, or its plunger would hide inside its own landing outline. The fall gives it back evenly. */
export const HOIST = 0.25, hoist = (p: { kind: Kind; pose: number }): number => (p.kind === 'tampon' && p.pose === 1 ? HOIST : 0);
export const glide = { x: 0, y: 0, turn: 0 };
export function falling(p: { kind: Kind; pose: number }, q: number): typeof glide {
  const kind = p.kind, t = clamp((Math.sqrt(0.021 + Math.max(0, q)) - 0.145) / 0.865, 0, 1), arc = Math.sin((kind === 'liner' ? t ** 1.5 : t) * 3.1416), rock = kind === 'liner' ? Math.sin(t * 6.2832) * arc : 0;   // t: the share of the fall's time that has gone
  glide.y = FLOAT[kind] * arc + hoist(p) * (1 - t); glide.x = rock * 0.08; glide.turn = rock * -0.19;
  return glide;
}
/** Squash given to the piece that lands, and to the first soft layer under it. Each layer further down gets less than half of the one above. */
const OWN: Record<Kind, number> = { pad: 1.3, tampon: 1, liner: 1.2 }, UNDER: Record<Kind, number> = { pad: 1.25, tampon: 0.95, liner: 0.4 }, LAYERS = 3;
const THICK: Record<Kind, number> = { pad: DIM.pad.centre * CM, tampon: 0, liner: DIM.liner.centre * CM };
interface Stand { sink: number; v: number; from: number; far: number; since: number; hit: number; side: number; pos: Vec; prev: Vec; rot: Quat; prevRot: Quat }

/**
 * Weight, for show. The simulation is hard and fair and stays that way: this only decides where each piece is drawn.
 * Soft layers under a landing are pressed, and everything standing on them sinks and rides back up by exactly that much.
 * A tampon ticks up off what it hit. A liner floats down, slaps flat and ripples once.
 */
export class Weight {
  /** Every piece as it is drawn: the real one, in its own slightly different place. */
  readonly shown: Piece[] = [];
  private all: Stand[] = [];
  private from = 0; private far = 1;
  /** `press` squashes one piece. */
  constructor(private press: (p: Piece, strength: number) => void) {}

  /** Where the next piece fell from, and how far it has to go. Call as it leaves the hand. */
  hold(y: number, far: number): void { this.from = y; this.far = Math.max(0.1, far); }
  clear(): void { this.shown.length = this.all.length = 0; }

  land(p: Piece, impact: number): void {
    const s = this.all[p.id];
    if (!s) return;
    s.since = 0; s.hit = impact;
    this.press(p, OWN[p.kind] * impact);
    let y = p.pos.y, push = UNDER[p.kind] * impact;
    for (let k = 0; k < LAYERS; k++, push *= 0.42) {
      let best: Piece | null = null;
      for (const q of this.shown) if (q.id !== p.id && q.kind !== 'tampon' && q.landed && !q.lost && q.pos.y < y - 0.004 && over(p, q) && (!best || q.pos.y > best.pos.y)) best = q;
      if (!best) return;
      this.press(best, push); y = best.pos.y;
      for (const q of this.shown) if (q.landed && !q.lost && q.pos.y > y + 0.004 && over(q, best)) this.all[q.id]!.v += 14 * push * THICK[best.kind];
    }
  }
  /**
   * Call before drawing, with the same blend between physics ticks that the drawing uses. Each piece is put exactly where
   * it is drawn, between its last two ticks, so a piece leaving the hand is met where the eye last saw it.
   */
  update(pieces: readonly Piece[], alpha: number, dt: number): void {
    for (let i = this.shown.length; i < pieces.length; i++) {
      const s: Stand = { sink: 0, v: 0, from: this.from, far: this.far, since: 9, hit: 0, side: i & 1 ? 1 : -1, pos: { x: 0, y: 0, z: 0 }, prev: { x: 0, y: 0, z: 0 }, rot: { x: 0, y: 0, z: 0, w: 1 }, prevRot: { x: 0, y: 0, z: 0, w: 1 } };
      this.all.push(s); this.shown.push(Object.assign(Object.create(pieces[i]!) as Piece, { pos: s.pos, prevPos: s.prev, rot: s.rot, prevRot: s.prevRot }));
    }
    const n = Math.ceil(dt / 0.012), h = dt / n;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i]!, s = this.all[i]!, a = p.prevPos, b = p.pos, z = a.z + (b.z - a.z) * alpha;
      let x = a.x + (b.x - a.x) * alpha, y = a.y + (b.y - a.y) * alpha, turn = 0;
      if (p.lost) s.sink = s.v = 0;
      else if (!p.landed) { const g = falling(p, (s.from - y) / s.far); x += g.x * s.side; y += g.y; turn = g.turn * s.side; }
      else {
        const t = s.since; s.since += dt;
        if (p.kind === 'tampon' && t < HOP * 1.6) { const first = t < HOP, k = first ? t / HOP : (t - HOP) / (HOP * 0.6); y += (first ? 0.17 : 0.045) * s.hit * k * (1 - k); }
        else if (p.kind === 'liner' && t < 0.3) { turn = 0.075 * s.side * s.hit * Math.exp(-t * 15) * Math.sin(t * 50); y += Math.abs(turn) * 0.66; }   // rocks on its own two ends
        // The same spring that squashes cotton, step for step, so a piece never parts from the layer it is riding on.
        if (s.sink || s.v) { for (let k = 0; k < n; k++) { s.v += (-s.sink * 420 - s.v * 15) * h; s.sink += s.v * h; } if (Math.abs(s.sink) < 1e-4 && Math.abs(s.v) < 2e-3) s.sink = s.v = 0; y -= s.sink; }
      }
      const moved = Math.abs(x - s.pos.x) + Math.abs(y - s.pos.y) + Math.abs(z - s.pos.z) > 1e-6;
      s.pos.x = s.prev.x = x; s.pos.y = s.prev.y = y; s.pos.z = z; s.prev.z = moved ? z + 2e-6 : z;      // a hair of depth is what tells the renderer this piece moved
      lean(p.rot, turn, s.rot); lean(p.prevRot, turn, s.prevRot);
    }
  }
}
const over = (p: Piece, q: Piece): boolean => Math.abs(p.pos.x - q.pos.x) < foot(p).hx + foot(q).hx - 0.04;
/** `q` turned a little further in the plane of play. */
function lean(q: Quat, turn: number, out: Quat): void {
  const s = Math.sin(turn / 2), c = Math.cos(turn / 2), { x, y, z, w } = q;
  out.x = c * x - s * y; out.y = c * y + s * x; out.z = c * z + s * w; out.w = c * w - s * z;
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
