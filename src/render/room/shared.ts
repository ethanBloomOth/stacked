import * as THREE from 'three';
import { BASE, CM, RULES } from '../../sim/params';

export const WALL_Z = -BASE.halfDepth - 0.4;
export const FLOOR_Y = -BASE.height;
/** The photo's top edge. Plain tiles carry the same wall on up, out of frame, until it goes. */
export const PHOTO_TOP = RULES.wallTopCm * CM + RULES.hover;
/**
 * What is left standing once it has gone: about here. It goes when the readout says 42, and up to ten of those are bonuses, so the last
 * thing to lie flat on a pile of standing tampons may be no higher than 25. All of that has to be out in the open that instant.
 */
export const EDGE = 1.25;

/** Unit vectors pointing from the scene towards each light. */
export const KEY = new THREE.Vector3(-0.42, 0.72, 0.56).normalize();
/** What its shadow map covers, in world units, and which way the map's own right and up point. */
export const LAMP = ((right: THREE.Vector3) => ({ halfW: 2.5, halfH: 4.8, near: 1, far: 26, right, up: new THREE.Vector3().crossVectors(KEY, right) }))(new THREE.Vector3().crossVectors(THREE.Object3D.DEFAULT_UP, KEY).normalize());
export const RIM = new THREE.Vector3(0.83, -0.27, -0.5).normalize();
export const FILL = new THREE.Vector3(0.58, -0.06, 0.81).normalize();

/** Where the glass sits inside the machine's front, in world units. */
export const SCREEN = { x: 0, y: -2.12, halfW: 0.97, halfH: 1.74, radius: 0.03 };

/**
 * One set of clocks for every shader in the room, shared by reference. `uGone` is 0 while the wall is whole, then the seconds since it
 * let go. Everything about the fall is worked out from it, so running it backwards builds the wall again. `uTop` is where the top of the
 * stack really is. `uRead` is the height the player has been told, bonuses and all, and it alone decides what the sky looks like. `uLow` is
 * how far up the machine's glass the bottom of the phone cuts it off, 0 to 1. The camera sets it.
 */
export const clocks = { uTime: { value: 0 }, uAlt: { value: 0 }, uTop: { value: 0 }, uRead: { value: 0 }, uGone: { value: 0 }, uLow: { value: 0 } };
/** The wall comes down, now. The camera calls this as it pulls back for the milestone, so the two are one moment. */
export const letGo = (): void => { clocks.uGone.value ||= 1e-3; };

export const v3 = (v: THREE.Vector3): string => `vec3(${v.x.toFixed(4)}, ${v.y.toFixed(4)}, ${v.z.toFixed(4)})`;
const f = (n: number): string => n.toFixed(4);

/** Helpers every shader here leans on. Colours are the palette in linear light. */
export const GLSL = /* glsl */`
const vec3 LIME = vec3(0.5271, 1.0, 0.1651), LIME_DEEP = vec3(0.1022, 0.2542, 0.0137);
const vec3 CANVAS = vec3(0.0075, 0.0018, 0.0027), CARD = vec3(0.0160, 0.0052, 0.0097), COCOA = vec3(0.0395, 0.0070, 0.0015);
const vec3 PLUM = vec3(0.125, 0.040, 0.075);
const vec3 KEY = ${v3(KEY)}, RIM = ${v3(RIM)};
const float EDGE = ${f(EDGE)}, WALL_Z = ${f(WALL_Z)}, FLOOR_Y = ${f(FLOOR_Y)};
uniform float uTime, uAlt, uTop, uRead, uGone, uLow;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float hash1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
vec2 hash2(vec2 p) { vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
/* How much of the key light's pool reaches a point on the wall. It climbs with the stack, and leaves what is left of the wall in the dark below. */
float poolAt(vec2 p) { vec2 c = (p - vec2(-0.6, max(uTop + 0.8, 0.8))) * vec2(0.29, 0.21); return exp(-dot(c, c) * 1.2); }
/* The photo's exposure for a given share of the key light. Anything set into the wall goes through it too, so it all sits in one light. */
vec3 wallLight(float k) { return mix(vec3(0.34, 0.25, 0.32), vec3(1.95, 1.58, 1.90), k); }
/* How the photo itself goes down, and a little redder, from left to right. */
vec3 fade(float x) { return mix(vec3(1.0), vec3(0.48, 0.50, 0.43), smoothstep(-4.0, 3.4, x)); }
/* The key light's softbox seen in one glazed tile. Handmade tiles sit a hair off true and bow a little, so each catches it differently. */
vec3 glint(vec3 at, vec2 lean) {
  vec3 r = reflect(normalize(at - cameraPosition), normalize(vec3(lean, 1.0)));
  vec2 k = (at.xy + r.xy / r.z * 9.0 - vec2(-4.5, uTop + 0.4)) * vec2(1.25, 0.26);
  return vec3(0.066, 0.043, 0.055) * exp(-dot(k, k));
}
/* The joints round a tile light up in the last moment before it goes, but only faintly up behind the number. */
float heatAt(float go, float y) { return go > 0.0 && uGone > 0.0 ? smoothstep(go - 0.24, go - 0.02, uGone) * (1.0 - 0.82 * smoothstep(1.7, 3.2, y - uTop)) : 0.0; }
/* cell: that heat, then how far across and up the tile this is, -1 to 1. */
vec3 seam(vec3 col, vec3 cell) {
  float d = min((1.0 - abs(cell.y)) * 0.245, (1.0 - abs(cell.z)) * 0.86), near = cell.x * exp(-d * 9.0);
  return col * (1.0 - near) + LIME * 0.62 * cell.x * exp(-d * 40.0);
}
float sdBox(vec2 p, vec2 b, float r) { vec2 d = abs(p) - b + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }
/* Slow folds, the shape of the machine's picture. Roughly 0..1. The dark between two of them is bigger than the glass, so a tide of lime
   lies along the bottom, bent by the same swirl, and a fold runs into it without a crease: the screen is a lamp, and never goes out. That is the
   bottom of what the phone still shows of it. The tide only comes up six tenths of the way, which keeps the picture as lime as it is with all
   of the glass in view: any less and it goes out, any more and it is one flat green. */
float folds(vec2 q, float t) {
  q += 0.34 * vec2(sin(q.y * 2.3 + t * 1.3), cos(q.x * 2.7 - t));
  float a = sin(q.y * 2.05 - q.x * 1.7 + 1.35 * sin(q.x * 1.5 + t * 0.8) - t * 1.6 + 0.6);
  float fold = 0.34 + 0.34 * a + 0.15 * sin(q.x * 2.6 + q.y * 1.1 + t * 0.9 + a * 0.7), tide = min(0.92 - 0.52 * (q.y - uLow * 0.6 * 1.72), 0.86);
  float meet = max(1.0 - abs(fold - tide) * 5.0, 0.0);
  return max(fold, tide) + 0.05 * meet * meet;
}
/* The machine's picture: lime rising out of plum. p runs 0..1 across, y up. The two colours break into grain where
   they meet, so there is never a muddy middle. Reflections pass no grain. */
vec3 screenColour(vec2 p, float g) {
  float v = folds(p * vec2(1.05, 1.72), uTime * 0.11);
  vec3 c = mix(CANVAS, CARD * 1.7, smoothstep(0.0, 0.40, v));
  c = mix(c, LIME_DEEP * 0.8, smoothstep(0.40, 0.60, v + g * 0.20));
  return mix(c, LIME, smoothstep(0.50, 0.86, v + g * 0.30));
}
/* Dark gradients band badly at eight bits, so every surface goes out with a little ordered noise. */
#define FINISH gl_FragColor = linearToOutputTexel(gl_FragColor); gl_FragColor.rgb += (ign(gl_FragCoord.xy) - 0.5) / 255.0;
`;


/** One look into the key light's shadow map. Three declares the map itself in its own materials. */
export const LIT_AT = /* glsl */`
#if NUM_DIR_LIGHT_SHADOWS > 0
  #ifdef SHADOWMAP_TYPE_PCF
  float litAt(vec3 p) { return texture(directionalShadowMap[0], p); }
  #else
  float litAt(vec3 p) { return step(p.z, textureLod(directionalShadowMap[0], p.xy, 0.0).r); }
  #endif
#endif
`;

/**
 * Shadows lying on the machine's top and over its front edge, for a material of Three's own. A piece in the air throws a soft one that draws tight as it comes
 * down to touch: first see how high whatever is in the way hangs, then blur by that much. Every look keeps to the plane of the surface, or
 * the rounded front edge would catch light in the middle of a shadow.
 */
export const TOP_SHADOW = /* glsl */`${LIT_AT}
#if NUM_DIR_LIGHT_SHADOWS > 0
float topShadow(vec4 c, vec3 n) {
  const vec3 ACROSS = ${v3(LAMP.right)} * ${f(LAMP.halfW * 2)}, UP = ${v3(LAMP.up)} * ${f(LAMP.halfH * 2)};
  const float UNIT = ${f(1 / (LAMP.far - LAMP.near))};
  vec3 p = c.xyz / c.w;
  vec2 e = min(p.xy, 1.0 - p.xy), slope = vec2(dot(n, ACROSS), dot(n, UP)) * UNIT / max(dot(n, KEY), 0.25);
  if (min(e.x, e.y) <= 0.0 || p.z >= 1.0) return 1.0;
  float phi = ign(gl_FragCoord.xy) * 6.2832, hit = 0.0, high = 0.0, s = 0.0;
  p.z -= 0.0004;
  for (int i = 0; i < 8; i++) {
    float k = float(i) + 0.5, a = k * 2.39996 + phi;
    vec2 o = vec2(cos(a), sin(a) * 0.52) * sqrt(k * 0.125) * 0.024;
    vec3 at = p + vec3(o, dot(o, slope));
    hit += 1.0 - litAt(at);
    high += 3.0 - litAt(at - vec3(0.0, 0.0, 0.2 * UNIT)) - litAt(at - vec3(0.0, 0.0, 0.5 * UNIT)) - litAt(at - vec3(0.0, 0.0, 0.9 * UNIT));
  }
  if (hit <= 0.0) return 1.0;
  float spread = mix(0.004, 0.024, min(high / (hit * 3.0), 1.0));
  for (int i = 0; i < 16; i++) {
    float k = float(i) + 0.5, a = k * 2.39996 + phi;
    vec2 o = vec2(cos(a), sin(a) * 0.52) * sqrt(k * 0.0625) * spread;
    s += litAt(p + vec3(o, dot(o, slope)));
  }
  return mix(1.0, s * 0.0625, smoothstep(0.0, 0.06, min(e.x, e.y)));
}
#endif
`;

/** Wide, soft lookups into the same map, for surfaces well behind the stack. */
export const SOFT_SHADOW = /* glsl */`
#if NUM_DIR_LIGHT_SHADOWS > 0
  #ifdef SHADOWMAP_TYPE_PCF
  uniform sampler2DShadow directionalShadowMap[NUM_DIR_LIGHT_SHADOWS];
  #else
  uniform sampler2D directionalShadowMap[NUM_DIR_LIGHT_SHADOWS];
  #endif
#endif
${LIT_AT}
float softShadow(vec4 c, float spread) {
  #if NUM_DIR_LIGHT_SHADOWS > 0
  vec3 p = c.xyz / c.w;
  vec2 e = min(p.xy, 1.0 - p.xy);
  if (min(e.x, e.y) <= 0.0 || p.z >= 1.0) return 1.0;
  float phi = ign(gl_FragCoord.xy) * 6.2832, s = 0.0;
  for (int i = 0; i < 8; i++) {
    float k = float(i) + 0.5, a = k * 2.39996 + phi;
    s += litAt(vec3(p.xy + vec2(cos(a), sin(a) * 0.6) * sqrt(k * 0.125) * spread, p.z - 0.002));
  }
  return mix(1.0, s * 0.125, smoothstep(0.0, 0.06, min(e.x, e.y)));
  #else
  return 1.0;
  #endif
}
`;

/**
 * Three's own filter spins five taps by a per-pixel noise, which shows as stipple on white. Nine still taps, each already
 * smoothed over four texels by the hardware, give a clean penumbra for the same cost. Applies to every material.
 */
export function cleanShadows(): void {
  const chunk = THREE.ShaderChunk as Record<string, string>, src = chunk.shadowmap_pars_fragment!;
  const taps = (sample: string): string => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((x) => `${sample}( shadowMap, vec3( shadowCoord.xy + vec2( ${x}.0, ${y}.0 ) * radius, shadowCoord.z ) ) * ${((x ? 0.29 : 0.42) * (y ? 0.29 : 0.42)).toFixed(4)}`)).join(' + ');
  const swap = (s: string, from: string, to: string, by: string): string => { const i = s.indexOf(from), j = s.indexOf(to, i); return i < 0 || j < 0 ? s : `${s.slice(0, i)}${by}${s.slice(j + to.length)}`; };
  let out = swap(src, '// Use IGN to rotate', ') * 0.2;', `shadow = ${taps('texture')};`);
  // The same nine taps for a GPU that cannot compare depths itself (see shadowcheck.ts): four texels blended by hand.
  out = swap(out, 'float depth = textureLod( shadowMap, shadowCoord.xy, 0.0 ).r;', 'shadow = step( shadowCoord.z, depth );', `vec2 radius = shadowRadius / shadowMapSize; shadow = ${taps('litTap')};\n#ifdef USE_REVERSED_DEPTH_BUFFER\n`);
  chunk.shadowmap_pars_fragment = `#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_BASIC )
float litTap( sampler2D m, vec3 p ) {
  vec2 q = p.xy * vec2( textureSize( m, 0 ) ) - 0.5, f = fract( q ); ivec2 i = ivec2( floor( q ) );
  vec4 d = step( vec4( p.z ), vec4( texelFetch( m, i, 0 ).r, texelFetch( m, i + ivec2( 1, 0 ), 0 ).r, texelFetch( m, i + ivec2( 0, 1 ), 0 ).r, texelFetch( m, i + 1, 0 ).r ) );
  return mix( mix( d.x, d.y, f.x ), mix( d.z, d.w, f.x ), f.y );
}
#endif
${out}`;
}

/**
 * Every tap of that filter follows the slope of the surface being lit instead of comparing one flat depth. Otherwise two pads
 * lying a millimetre or three apart come out half in shadow, in speckles. Call after cleanShadows.
 */
export function levelShadows(): void {
  const chunk = THREE.ShaderChunk as Record<string, string>;
  chunk.shadowmap_pars_fragment = chunk.shadowmap_pars_fragment!
    .replaceAll('shadowCoord.xyz /= shadowCoord.w;', `shadowCoord.xyz /= shadowCoord.w;
      vec3 du = dFdx( shadowCoord.xyz ), dv = dFdy( shadowCoord.xyz ); float turn = du.x * dv.y - du.y * dv.x;
      vec2 slope = vec2( dv.y * du.z - du.y * dv.z, du.x * dv.z - dv.x * du.z ) / ( abs( turn ) < 1e-12 ? 1e-12 : turn );`)
    .replace(/(vec2\( -?\d\.0, -?\d\.0 \) \* radius), shadowCoord\.z \)/g, '$1, shadowCoord.z + clamp( dot( $1, slope ), -0.0012, 0.0012 ) )');
}

/** Tileable noise, built once. Red and green are two soft clouds; blue and alpha are the slope of a fine grain, for surface texture. */
export function cloudTexture(size = 128): THREE.DataTexture {
  const out = new Uint8Array(size * size * 4), lattice = new Float32Array(64 * 64), fine = new Float32Array(size * size);
  let seed = 7;
  const next = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < lattice.length; i++) lattice[i] = next();
  const value = (x: number, y: number, n: number, o: number): number => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const at = (a: number, b: number): number => lattice[(((b % n) + o) & 63) * 64 + (((a % n) + o * 3) & 63)]!;
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    for (let c = 0; c < 2; c++) {
      let s = 0;
      for (let n = 4 + c, w = 0.5; n <= 40; n *= 2, w *= 0.5) s += value((x / size) * n, (y / size) * n, n, n + c * 17) * w;
      out[(y * size + x) * 4 + c] = Math.min(255, s * 262);
    }
    fine[y * size + x] = value((x / size) * 56, (y / size) * 56, 56, 5);
  }
  const at = (x: number, y: number): number => fine[((y + size) % size) * size + ((x + size) % size)]!;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    out[(y * size + x) * 4 + 2] = 127.5 + 127 * (at(x + 1, y) - at(x - 1, y)); out[(y * size + x) * 4 + 3] = 127.5 + 127 * (at(x, y + 1) - at(x, y - 1));
  }
  const t = new THREE.DataTexture(out, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/**
 * Grain for the machine's picture and the far sky: round specks scattered over each other like spray, each its own shade. No grid, so it never
 * reads as pixels or worms. Its mipmaps melt it into flat colour wherever it gets too small to draw.
 */
export function grainTexture(size = 256): THREE.DataTexture {
  const shade = new Float32Array(size * size).fill(0.5), out = new Uint8Array(size * size);
  let seed = 11;
  const next = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < size * size * 0.8; i++) {
    const x = next() * size, y = next() * size, r = 0.9 + next() * 0.7, v = next();
    for (let v0 = Math.floor(y - r); v0 <= y + r + 1; v0++) for (let u0 = Math.floor(x - r); u0 <= x + r + 1; u0++) {
      const k = Math.max(0, Math.min(1, r + 0.5 - Math.hypot(u0 - x, v0 - y))), at = ((v0 + size) % size) * size + ((u0 + size) % size);
      shade[at]! += (v - shade[at]!) * k;
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = shade[i]! * 255;
  const t = new THREE.DataTexture(out, size, size, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/** What shiny things see: a softbox where the key light is, a slim pale strip behind for their far edge, plum everywhere else. */
export function buildEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene(), gen = new THREE.PMREMGenerator(renderer), made: THREE.Mesh[] = [];
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh => { const m = new THREE.Mesh(geo, mat); made.push(m); scene.add(m); return m; };
  const panel = (dir: THREE.Vector3, w: number, h: number, r: number, g: number, b: number): void => {
    const m = add(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), side: THREE.DoubleSide }));
    m.position.copy(dir).multiplyScalar(10); m.lookAt(0, 0, 0);
  };
  add(new THREE.SphereGeometry(20, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 vD; void main() { float y = normalize(vD).y * 0.5 + 0.5; gl_FragColor = vec4(mix(vec3(0.034, 0.011, 0.021), vec3(0.108, 0.056, 0.080), smoothstep(0.1, 0.95, y)), 1.0); }',
  }));
  panel(KEY, 3.3, 2.3, 5.4, 5.2, 5.1);
  panel(new THREE.Vector3(-0.95, 0.12, -0.25).normalize(), 1.1, 7, 0.55, 0.34, 0.44);
  panel(new THREE.Vector3(0.9, 0.0, -0.42).normalize(), 0.5, 8, 1.0, 1.15, 0.85);
  const env = gen.fromScene(scene, 0.02, 0.5, 40).texture;
  for (const m of made) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
  gen.dispose();
  return env;
}
