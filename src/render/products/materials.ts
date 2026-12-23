import * as THREE from 'three';
import { CM } from '../../sim/params';
import { DIM, type Kind } from '../../sim/pieces';
import { KEY, LAMP, LIT_AT, v3 } from '../room/shared';
import { CORD, FLAT } from './soft';

/** Shared by every product shader, so the picture and its shadow always bend together. */
export const uTime = { value: 0 };
const f = (n: number): string => n.toFixed(5);

/**
 * Pads and liners. `kit` is painted by the model builder: x open sky, y thin film, z distance out along a wing (on film) or
 * how hard the cover is pressed in (on cotton), w cushion.
 * aSoft: squash, load from above, sideways bulge, flutter. aLimp: lift of the +z wing tip, of the -z tip, of both ends, phase.
 * aBack: how much cotton lies close behind each wing. Its z: how tightly a cover shuts the light out.
 * aOver, aRoof: from which z to which a sheet lies right on top, at the -x end, the middle and the +x end, and w from where to where along the length.
 * Nothing below the resting face ever moves, so a piece never lifts off what it stands on.
 */
const SHEET = /* glsl */`
attribute vec4 kit, aSoft, aLimp; attribute vec3 aBack; attribute vec4 aOver, aRoof;
uniform float uTime, uThick, uHalf;
void soften(inout vec3 p, inout vec3 n) {
  float face = instanceMatrix[1].y < 0.0 ? -1.0 : 1.0, rest = face > 0.0 ? 0.0 : uThick, puff = 1.0 - kit.y;
  p.y += kit.w * 0.0075 * (1.0 - aSoft.y);
  float d = (p.y - rest) * face;
  if (d > 0.0) p.y = rest + d * (1.0 - aSoft.x) * face;
  p.xz += n.xz * puff * (aSoft.x * 0.085 + aSoft.z + aSoft.y * 0.006);
  float e = max(0.0, abs(p.x) / uHalf - 0.6);
  p.y += face * aLimp.z * e * e * 6.0;
  float t = kit.z * kit.y;
  if (t > 0.0) {
    float s = p.z > 0.0 ? 1.0 : -1.0, tip = s > 0.0 ? aLimp.x : aLimp.y, r = sqrt(t);
    float w = uTime * 23.0 + p.x * 8.0 * s + aLimp.w + t * 2.6;
    p.y += face * t * (tip * r + aSoft.w * sin(w));
    p.z -= s * tip * tip * t * 1.3;
    n.z -= n.y * s * face * (tip * 1.5 * r + aSoft.w * (sin(w) + t * 2.6 * cos(w))) * ${f(1 / 0.41)};
    n.x -= n.y * face * aSoft.w * t * 8.0 * cos(w) * s;
    n = normalize(n);
  }
}
`;

/**
 * The tampon's string. The applicator never moves; the string is a rope lowered from the plunger's open end: it leaves
 * along the barrel, turns to hang, and what is longer than the drop runs along whatever is there, link by link.
 * aLay: swing x, swing z, clear drop beneath the open end, heading; curl; then the dip of each link.
 */
const TAMPON = /* glsl */`
attribute vec4 kit; attribute mat4 aLay;
const float FOOT = ${f(((DIM.tampon.barrel + DIM.tampon.plunger) / 2) * CM)};
float down, laid, tucked, dim;       // each 1 where the string: has touched down; lies on something; has the foot standing on it; is in the dark just outside the rim
float past(float x, float r) { return x > 20.0 * r ? x : r * log(1.0 + exp(x / r)); }          // max(x, 0) with its corner rounded
/* Length spent turning a corner of radius r after travelling u past it. The rest has gone the new way. */
float corner(float u, float r) { return r * (1.0 - exp(-u / r)); }
vec2 link(int i) { i += 5; float dip = aLay[i >> 2][i & 3]; return vec2(cos(dip), sin(dip)); }
/* How far on and how far down the string is, q past its touchdown: a smooth curve through the joints. */
vec2 trail(float q) {
  float at = min(q / ${f(CORD.link)}, ${f(CORD.links - 0.001)}), t = fract(at); int n = int(at);
  vec2 p = vec2(0.0), way = link(n), from = n > 0 ? link(n - 1) : way, to = n < ${CORD.links - 1} ? link(n + 1) : way;
  for (int i = 0; i < n; i++) p += link(i);
  down = smoothstep(0.0, 0.03, q); laid = down * smoothstep(0.5, 0.85, way.x);
  return (p + way * t * t * (3.0 - 2.0 * t) + ((from + way) * (1.0 - t) - (way + to) * t) * 0.5 * t * (1.0 - t)) * ${f(CORD.link)};
}
vec3 cord(float s, vec3 g, vec3 h, vec3 b) {
  float e = s < 0.0 ? s : corner(s, 0.055), left = s - e;
  vec3 p = vec3(0.0, -e, 0.0);
  float q = past(dot(p, g) + left - aLay[0].z, 0.02), hung = s - q;
  p += g * (left - q) + (b * sin(hung * 13.0) + h * 0.7 * sin(hung * 8.0 + 2.0)) * 0.02 * smoothstep(0.02, 0.35, hung);
  vec2 run = trail(q);
  float k = aLay[1].x + 0.01, a = k * run.x, wave = 0.013 * sin(run.x * 17.0) * min(1.0, run.x * 5.0);
  float stood = 1.0 - smoothstep(-0.0125, 0.01, aLay[0].z);
  tucked = stood * (1.0 - smoothstep(0.04, 0.15, s)); dim = stood * (1.0 - smoothstep(0.045, 0.085, s));
  return p + h * (sin(a) / k - sin(a) * wave) + b * ((1.0 - cos(a)) / k + cos(a) * wave) + g * (run.y + tucked * ${f(CORD.r * 1.1)});
}
void soften(inout vec3 p, inout vec3 n) {
  down = laid = tucked = dim = 0.0;
  if (kit.y < 0.5) return;
  mat3 turn = mat3(instanceMatrix);
  vec3 g = normalize(vec3(aLay[0].x, -1.0, aLay[0].y)), h = vec3(sin(aLay[0].w), 0.0, cos(aLay[0].w));
  h = normalize(h - g * dot(h, g)) * turn; g = g * turn;
  vec3 b = cross(g, h);
  float s = -FOOT - p.y;
  vec3 t = normalize(cord(s + 0.006, g, h, b) - cord(s - 0.006, g, h, b)), c = cord(s, g, h, b);
  vec3 u = normalize(cross(t, b + g * 0.31)), v = cross(t, u), w = u * p.x + v * p.z;
  n = u * n.x - t * n.y + v * n.z;
  #ifdef CASTS
  w *= 1.0 - down;                   // string this close to the ground throws a shadow too thin for the map, which would leave only scraps of it
  #endif
  float low = dot(w, g);
  // Pressed flat and into the ground under the foot, so it comes out from beneath the rim and never through its wall. The knot and the tuft are fatter than the string, and lie flat side down.
  p = vec3(0.0, -FOOT, 0.0) + c + w - g * (low * 0.6 * tucked + max(0.0, low - ${f(CORD.r)}) * laid);
}
`;

/** Colours in linear light. Shade leans to plum, never to grey; the knee keeps white cotton just under paper white. */
const LIGHT = /* glsl */`
const vec3 SKY = vec3(0.470, 0.430, 0.452), GROUND = vec3(0.150, 0.112, 0.132), NOOK = vec3(0.275, 0.212, 0.246), FILL = vec3(-0.54, 0.25, 0.80);
vec3 knee(vec3 c) {
  float m = max(c.r, max(c.g, c.b)) + 1e-4;
  c = mix(c, vec3(c.g * 0.88), 0.62 * saturate((c.g - c.b) / m));         // lime arrives as a whisper
  return c * (m <= 0.7 ? 1.0 : (0.7 + 0.25 * (1.0 - exp((0.7 - m) / 0.25))) / m);
}
vec3 shelter(float open) { return mix(NOOK, vec3(1.0), open); }
/* Bounce light: bright from above, dim from below, a touch stronger from the camera's left so round things look round in shade. */
vec3 ambient(vec3 n) { return mix(GROUND, SKY, dot(n, normalize(viewMatrix[1].xyz)) * 0.5 + 0.5) * (0.70 + 0.45 * saturate(dot(n, FILL))); }
`;

/**
 * The key light's shadow on white. Where two sheets touch, the faint light that leaks in between is cut off, so the edge is one clean line.
 * From whatever hangs higher the edge is soft, and draws tight as it comes down: see how high that is, then blur by as much. In the clear, or
 * deep in shade, five looks settle it. The looks keep still from pixel to pixel, for noise shows on white and crawls when the view moves.
 */
const SHADE = /* glsl */`${LIT_AT}
#if NUM_DIR_LIGHT_SHADOWS > 0
float soft;                        // light left by what hangs higher, and how much of the answer that is
float overhead(vec4 c, vec3 n) {
  const vec3 ACROSS = ${v3(LAMP.right)} * ${f(LAMP.halfW * 2)}, UP = ${v3(LAMP.up)} * ${f(LAMP.halfH * 2)}, KEY = ${v3(KEY)};
  const float UNIT = ${f(1 / (LAMP.far - LAMP.near))};
  soft = 1.0;
  vec3 p = c.xyz / c.w;
  vec2 e = min(p.xy, 1.0 - p.xy), slope = vec2(dot(n, ACROSS), dot(n, UP)) * UNIT / max(dot(n, KEY), 0.35);
  if (min(e.x, e.y) <= 0.0 || p.z >= 1.0 || dot(n, KEY) < -0.3) return 0.0;
  float hit = 0.0, high = 0.0, s = 0.0;
  p.z -= 0.0004;
  vec3 at[5];
  for (int i = 0; i < 5; i++) {
    float k = float(i) + 0.5, a = k * 2.39996;
    vec2 o = vec2(cos(a), sin(a) * 0.52) * sqrt(k * 0.2) * 0.024;
    at[i] = p + vec3(o, dot(o, slope) - 0.10 * UNIT);
    hit += 1.0 - litAt(at[i]);
  }
  if (hit <= 0.0) return 0.0;
  if (hit > 4.99) { soft = 0.0; return 1.0; }
  for (int i = 0; i < 5; i++) high += 1.0 - litAt(at[i] - vec3(0.0, 0.0, 0.3 * UNIT));
  float spread = mix(0.008, 0.024, min(high / hit, 1.0));
  for (int i = 0; i < 9; i++) {
    float k = float(i) + 0.5, a = k * 2.39996;
    vec2 o = vec2(cos(a), sin(a) * 0.52) * sqrt(k / 9.0) * spread;
    s += litAt(p + vec3(o, dot(o, slope)));
  }
  soft = mix(1.0, smoothstep(0.08, 0.98, s / 9.0), smoothstep(0.0, 0.06, min(e.x, e.y)));
  return smoothstep(0.0, 0.6, hit);
}
float firm(float s) { return smoothstep(0.55, 1.0, s); }
#endif
`;

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];
const use = (s: Shader, find: string, text: string): void => { s.vertexShader = s.vertexShader.replace(find, text); };
/** Bends the drawn mesh. `pars` and `main` carry what the fragment side needs across. */
function bend(s: Shader, body: string, uniforms: Shader['uniforms'], pars: string, main: string): void {
  Object.assign(s.uniforms, uniforms, { uTime });
  use(s, '#include <common>', `#include <common>\n${body}${pars}`);
  use(s, '#include <beginnormal_vertex>', 'vec3 bent = position, objectNormal = normal; soften(bent, objectNormal);');
  use(s, '#include <begin_vertex>', `vec3 transformed = bent;${main}`);
}
/** Bends the shadow the same way. */
function bendShadow(s: Shader, body: string, uniforms: Shader['uniforms']): void {
  Object.assign(s.uniforms, uniforms, { uTime });
  use(s, '#include <common>', `#include <common>\n${body}`);
  use(s, '#include <begin_vertex>', 'vec3 transformed = position, bentNormal = normal; soften(transformed, bentNormal);');
}
const sheetUniforms = (kind: 'pad' | 'liner'): Shader['uniforms'] => ({
  uThick: { value: DIM[kind].centre * CM }, uHalf: { value: (DIM[kind].length / 2) * CM },
  uKeep: { value: kind === 'pad' ? new THREE.Vector2(0.3, 0.45) : new THREE.Vector2(0.8, 1) }, uWide: { value: new THREE.Vector2(FLAT[kind].waist, FLAT[kind].lobe) },
});

/** Off-screen targets stay linear, so a material drawn for a picture file encodes its own colour. */
const PRINT = 'gl_FragColor = sRGBTransferOETF(gl_FragColor);';

/** Soft white cotton: light wraps past the edge, thin film lets some through, and a faint fuzz catches at grazing angles. */
export function cotton(kind: 'pad' | 'liner', relief: THREE.Texture, print = false): THREE.Material {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  m.onBeforeCompile = (s) => {
    bend(s, SHEET, { ...sheetUniforms(kind), uRelief: { value: relief } }, 'centroid varying vec2 vMap; centroid varying float vHigh, vAlong, vAcross; centroid varying vec4 vKit; flat varying vec3 vX, vZ; flat varying vec4 vOver, vRoof; flat varying float vSeal;', `
      float out_ = kit.z * kit.y;
      vMap = uv; vX = normalMatrix * instanceMatrix[0].xyz; vZ = normalMatrix * instanceMatrix[2].xyz;
      vOver = aOver; vRoof = aRoof; vSeal = aBack.z; vHigh = position.y / uThick; vAlong = position.x / uHalf; vAcross = position.z;
      vKit = vec4(kit.x, kit.y, kit.z - out_, mix(0.45, position.z > 0.0 ? aBack.x : aBack.y, smoothstep(0.0, 0.2, out_)) + out_ * (0.7 - 1.3 * out_));`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${LIGHT}\n
        uniform sampler2D uRelief; uniform vec2 uKeep, uWide; uniform float uHalf; centroid varying vec2 vMap; centroid varying float vHigh, vAlong, vAcross; centroid varying vec4 vKit; flat varying vec3 vX, vZ; flat varying vec4 vOver, vRoof; flat varying float vSeal; float open, press, near, under;
        // White layers light each other: in shade a cushion gets this much more than the room alone gives. Film lets it through instead.
        const vec3 BOUNCE = vec3(1.42, 1.45, 1.42);
        float across(float from, float to) { return saturate((vAcross - from) * 9.0) * saturate((to - vAcross) * 9.0); }
        const vec3 BARE = vec3(0.595, 0.568, 0.615), BACKED = vec3(0.735, 0.715, 0.750), PRESSED = vec3(0.440, 0.425, 0.437);`)
      .replace('#include <normal_fragment_maps>', `
        vec3 relief = texture2D(uRelief, vMap, 0.35).rgb; vec2 slope = (relief.rg - 0.50196) * 3.2;
        // Seen edge-on the fine quilting melts away, or it would sparkle. uKeep: how much slope and shade stays even then.
        float level = smoothstep(0.12, 0.5, abs(dot(normal, normalize(vViewPosition)))), steep = length(slope);
        // Film keeps none of it, nor the shade along the cushion's foot: edge-on both are thinner than a pixel and would break up into specks.
        float flat_ = vKit.y * (1.0 - level); vec2 keep = uKeep * (1.0 - vKit.y);
        slope *= min(1.0, mix(keep.x, 1.6, level) / max(steep, 1e-3));
        // Crimps closer together than two pixels would crawl as dots, so there they fade out.
        vec2 texels = fwidth(vMap) * vec2(textureSize(uRelief, 0));
        slope *= 1.0 - vKit.y * smoothstep(3.0, 7.0, max(texels.x, texels.y));
        normal = normalize(normal - vX * slope.x - vZ * slope.y);
        // The pressed oval is what says pad, so it is drawn from the shape itself and holds at any angle and any size.
        float blur = fwidth(vKit.z); press = smoothstep(0.1 - blur, 0.5 + blur, vKit.z);
        // Up close a flat line reads as cord laid on top, so there the tint gives way to the groove's own walls and the stitches along its floor.
        near = 1.0 - smoothstep(0.10, 0.20, blur);
        open = mix(vKit.x, 1.0, 0.8 * flat_) * mix(1.0, relief.b, mix(keep.y, 1.0, level) * (1.0 - 0.8 * press * (1.0 - near)));
        // Shade gathers in the two seams of a cushion: right under whatever lies on top, and along its own foot. Under a cover no direct light
        // gets in at all. The shadow map cannot see a gap that thin, and would let it through as a row of dashes.
        // What is blended from the middle to an end is the shade, not where it stops: that may be nowhere, and would sweep over the edge of the pad in a millimetre.
        under = vSeal * (1.0 - vKit.y) * mix(across(vOver.y, vRoof.y), vAlong > 0.0 ? across(vOver.z, vRoof.z) : across(vOver.x, vRoof.x), smoothstep(0.30, 0.62, abs(vAlong)))
          * saturate(saturate((vAlong - vOver.w) * 8.0) + saturate((vRoof.w - vAlong) * 8.0) - step(vOver.w, vRoof.w));
        open *= (1.0 - under * (0.12 + 0.78 * smoothstep(0.5, 0.86, vHigh))) * (1.0 - 0.45 * (1.0 - vKit.y) * level * (1.0 - smoothstep(0.15, 0.6, vHigh)));`)
      .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${SHADE}`)
      // The near shadow is asked for 2 mm closer to the light, or a cushion's foot catches its own as a row of specks.
      .replace('#include <lights_fragment_begin>', `float over_;\n${THREE.ShaderChunk.lights_fragment_begin.replace(/(getShadow\( directional[^;]+)vDirectionalShadowCoord\[ i \] \) : 1\.0;/, '( ( over_ = overhead( vDirectionalShadowCoord[ i ], inverseTransformDirection( normalize( vNormal ), viewMatrix ) ) ) >= 1.0 ? soft : mix( firm( $1vDirectionalShadowCoord[ i ] - vec4( 0.0, 0.0, 0.0008, 0.0 ) ) ), soft, over_ ) ) : 1.0;')}`)
      .replace('#include <lights_lambert_pars_fragment>', `
        varying vec3 vViewPosition;
        struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
        void RE_Direct_Lambert(const in IncidentLight l, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in LambertMaterial m, inout ReflectedLight r) {
          float d = dot(n, l.direction), wrap = pow(saturate((d + 0.24) / 1.24), 1.8), graze = 1.0 - saturate(dot(n, v));
          float fuzz = graze * graze * graze * 0.16 * (0.25 + wrap);
          r.directDiffuse += l.color * RECIPROCAL_PI * (wrap + fuzz + vKit.y * 0.22 * saturate(-d));
        }
        #define RE_Direct RE_Direct_Lambert`)
      .replace('#include <envmap_fragment>', '')
      .replace(/vec3 outgoingLight = [^;]+;/, `
        vec3 bounce = mix(BOUNCE, vec3(1.0), max(vKit.y, smoothstep(0.0, 0.5, reflectedLight.directDiffuse.g)));
        vec3 outgoingLight = knee((reflectedLight.directDiffuse * mix(1.0, open, 0.6) * (1.0 - under) + ambient(normal) * bounce) * shelter(open)) * mix(vec3(1.0), mix(BARE, BACKED, vKit.w), vKit.y) * mix(vec3(1.0), PRESSED, press * (1.0 - 0.8 * near));
        // The back of a sheet: a strip of peel-off paper down the middle, then the film going round the cushion's shoulder to a crimped rim that catches the light, so
        // backs that overlap part from each other. There is a whole cushion behind that film, so nothing dark shows through it as it does through a wing.
        float back = vKit.y * step(dot(normal, cross(vZ, vX)), 0.0), strip = max((abs(vAlong) - 0.76) * 1.15, abs(vAcross) - 0.15), edge = fwidth(strip) * 0.7 + 0.003, tail = abs(vAlong) * uHalf - uHalf + uWide.y;
        float in_ = mix(uWide.x, uWide.y, smoothstep(0.07, 0.59, abs(vAlong))) - abs(vAcross); if (tail > 0.0) in_ = min(in_, uWide.y - length(vec2(tail, vAcross)));
        float body = smoothstep(0.0, 0.012, in_), rim = 1.0 - smoothstep(0.018, 0.045, in_), round_ = 1.0 - smoothstep(0.03, 0.17, in_);
        outgoingLight *= 1.0 + back * (body * (0.24 + 0.17 * rim - 0.20 * round_ * (1.0 - rim)) + 0.05 * step(strip, 0.0) - 0.34 * (1.0 - smoothstep(edge, edge + 0.010, abs(strip))));`);
    if (print) s.fragmentShader = s.fragmentShader.replace('#include <colorspace_fragment>', PRINT);
  };
  m.customProgramCacheKey = () => (print ? 'cotton-print' : 'cotton');
  return m;
}

/** Pearl plastic with a soft clear highlight, and the cotton string. Slits and twist are drawn from the shape itself, so they stay sharp. */
export function pearl(print = false): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.34, metalness: 0 });
  m.onBeforeCompile = (s) => {
    bend(s, TAMPON, {}, 'varying vec3 vAt; varying vec4 vKit; flat varying vec3 vAxis;', `
      vAt = position; vKit = vec4(kit.x * (1.0 - 0.75 * dim), kit.yz, laid); vAxis = normalMatrix * instanceMatrix[1].xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${LIGHT}
        varying vec3 vAt; varying vec4 vKit; flat varying vec3 vAxis; float open, thread;
        const float CROWN = ${f(((DIM.tampon.barrel + DIM.tampon.plunger) / 2) * CM)};`)
      .replace('#include <roughnessmap_fragment>', 'thread = step(0.5, vKit.y); float roughnessFactor = mix(roughness, 0.95, thread);')
      .replace('#include <normal_fragment_maps>', `
        open = vKit.x;
        float turn = atan(vAt.z, vAt.x);
        if (thread > 0.5) {
          float lay = turn * 2.0 + vAt.y * 260.0, twist = sin(lay) * (1.0 - smoothstep(1.0, 3.5, abs(dFdx(vAt.y) * 260.0) + abs(dFdy(vAt.y) * 260.0)));
          float strand = sin(turn * 7.0 + 1.3 * sin(vAt.y * 60.0));
          open *= mix(0.88 + 0.16 * twist, 0.8 + 0.2 * strand, vKit.z);
          // Where it lies on something its underside is in its own shade. That dark hairline is what lifts white string off white cotton.
          open *= 1.0 - 0.8 * vKit.w * smoothstep(0.45, -0.35, dot(normal, normalize(viewMatrix[1].xyz)));
          normal = normalize(normal + vAxis * twist * 0.22 * (1.0 - vKit.z));
        } else {
          float r = length(vAt.xz), cell = turn * ${f(6 / (Math.PI * 2))}, off = (cell - floor(cell + 0.5)) * ${f((Math.PI * 2) / 6)} * r;
          float reach = CROWN - 0.118 - abs(off), px = max(fwidth(vAt.x), fwidth(vAt.z)) + 1e-5;
          float along = smoothstep(reach, reach + 0.03, vAt.y), half_ = 0.0019 * along, polar = smoothstep(0.012, 0.022, r);
          float slit = (1.0 - smoothstep(half_, half_ + max(px, 0.0009), abs(off))) * along;
          open *= 1.0 - 0.66 * slit;
          normal = normalize(normal + normalize(cross(vAxis, normal)) * sign(off) * 0.4 * polar * (1.0 - smoothstep(0.0015, 0.008, abs(off))) * along);
        }`)
      .replace('#include <lights_fragment_end>', 'irradiance = vec3(0.0);\n#include <lights_fragment_end>')
      .replace(/vec3 outgoingLight = [^;]+;/, `
        // Pearl turns from cool to pink across the barrel. Cotton never does, and that is how the two whites are told apart.
        float facing = saturate(dot(normal, geometryViewDir)), lit = saturate(dot(totalDiffuse, vec3(1.2)));
        vec3 sheen = mix(vec3(0.850, 0.892, 0.930), vec3(0.950, 0.868, 0.905), smoothstep(-0.75, 0.6, normal.x)) * mix(0.80, 1.03, smoothstep(0.0, 0.7, facing));
        vec3 body = (totalDiffuse * mix(0.36, 0.94, thread) + ambient(normal) * mix(1.50, 1.40, thread)) * shelter(open);
        // One broad highlight, a third of the barrel wide with no edge to it: a softbox seen in satin, not in glass.
        float glow = pow(saturate(dot(normal, normalize(vec3(-0.36, 0.28, 0.89)))), 11.0) * mix(0.55, 1.0, lit);
        vec3 glint = totalSpecular / (1.0 + totalSpecular * 4.0);
        vec3 outgoingLight = knee(body * mix(sheen, vec3(0.900, 0.835, 0.760), thread) + (glow * 0.95 + glint * 0.9) * open * (1.0 - thread));`);
    if (print) s.fragmentShader = s.fragmentShader.replace('#include <colorspace_fragment>', PRINT);
  };
  m.customProgramCacheKey = () => (print ? 'pearl-print' : 'pearl');
  return m;
}
export function shadowOf(kind: Kind): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = (s) => (kind === 'tampon' ? bendShadow(s, `#define CASTS\n${TAMPON}`, {}) : bendShadow(s, SHEET, sheetUniforms(kind)));
  m.customProgramCacheKey = () => (kind === 'tampon' ? 'tampon-shadow' : 'sheet-shadow');
  return m;
}

const RING = 8;
export const GHOST_COPIES = 1 + RING * 2;
/**
 * The landing outline. The silhouette is drawn once as a faint fill, then again shifted around a small circle in lime,
 * then around a slightly bigger one in dark, each a hair further back. What is left showing is an even line of lime with a
 * dark hairline outside it, so it reads on white cotton and on plum alike. One draw call.
 */
export function outlineMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, side: THREE.DoubleSide, depthFunc: THREE.LessDepth,
    uniforms: { uPixel: { value: new THREE.Vector2(0.005, 0.0025) } },
    vertexShader: /* glsl */`
      uniform vec2 uPixel; flat varying vec4 vInk;
      void main() {
        int i = gl_InstanceID;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        float ring = i == 0 ? 0.0 : i <= ${RING} ? 1.0 : 2.0, a = float(i) * ${f((Math.PI * 2) / RING)};
        vec2 off = vec2(cos(a), sin(a)) * uPixel * (ring == 1.0 ? 1.4 : ring == 2.0 ? 2.2 : 0.0);
        gl_Position = vec4(p.xy / p.w + off, -1.0 + ring * 1e-4, 1.0);
        vInk = ring == 0.0 ? vec4(0.5271, 1.0, 0.1651, 0.0) : ring == 1.0 ? vec4(0.5271, 1.0, 0.1651, 1.0) : vec4(0.0075, 0.0018, 0.0027, 0.62);
      }`,
    fragmentShader: 'flat varying vec4 vInk; void main() { gl_FragColor = linearToOutputTexel(vInk); }',
  });
}
