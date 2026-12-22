import * as THREE from 'three';
import { CM } from '../../sim/params';
import { DIM, type Kind } from '../../sim/pieces';

/** Shared by every product shader, so the picture and its shadow always bend together. */
export const uTime = { value: 0 };
const f = (n: number): string => n.toFixed(5);

/**
 * Pads and liners. `kit` is painted by the model builder: x open sky, y thin film, z distance out along a wing, w cushion.
 * aSoft: squash, load from above, sideways bulge, flutter. aLimp: lift of the +z wing tip, of the -z tip, of both ends, phase.
 * Nothing below the resting face ever moves, so a piece never lifts off what it stands on.
 */
const SHEET = /* glsl */`
attribute vec4 kit, aSoft, aLimp;
uniform float uTime, uThick, uHalf;
void soften(inout vec3 p, inout vec3 n) {
  float face = instanceMatrix[1].y < 0.0 ? -1.0 : 1.0, rest = face > 0.0 ? 0.0 : uThick, puff = 1.0 - kit.y;
  p.y += kit.w * 0.0075 * (1.0 - aSoft.y);
  float d = (p.y - rest) * face;
  if (d > 0.0) p.y = rest + d * (1.0 - aSoft.x) * face;
  p.xz += n.xz * puff * (aSoft.x * 0.085 + aSoft.z + aSoft.y * 0.006);
  float e = max(0.0, abs(p.x) / uHalf - 0.6);
  p.y += face * aLimp.z * e * e * 6.0;
  if (kit.z > 0.0) {
    float s = p.z > 0.0 ? 1.0 : -1.0, t = kit.z, tip = s > 0.0 ? aLimp.x : aLimp.y, r = sqrt(t);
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
 * along the barrel, turns to hang, and whatever is longer than the drop lies curled on the surface below.
 * aSoft: swing x, swing z, clear drop beneath the plunger, heading.
 */
const TAMPON = /* glsl */`
attribute vec4 kit, aSoft;
const float FOOT = ${f(((DIM.tampon.barrel + DIM.tampon.plunger) / 2) * CM)};
vec3 cord(float s, vec3 g, vec3 a, vec3 b, float drop) {
  float e = 0.055 * (1.0 - exp(-s / 0.055));
  vec3 p = vec3(0.0, -1.0, 0.0) * e + g * (s - e);
  float over = dot(p, g) - drop, q = over > 0.0 ? over : 0.0, k = q / 0.145;
  p += g * (0.004 * sin(s * 31.0) * step(q, 0.0) - q) + (b * sin(s * 13.0) + a * 0.7 * sin(s * 8.0 + 2.0)) * 0.02 * smoothstep(0.02, 0.35, s) * step(q, 0.0);
  return p + a * 0.145 * sin(k) * (1.0 + 0.3 * k) + b * 0.145 * (1.0 - cos(k)) * 1.15;
}
void soften(inout vec3 p, inout vec3 n) {
  if (kit.y < 0.5) return;
  mat3 turn = mat3(instanceMatrix);
  vec3 g = normalize(vec3(aSoft.x, -1.0, aSoft.y)) * turn, h = vec3(sin(aSoft.w), 0.0, cos(aSoft.w)) * turn, out_ = vec3(0.0, -1.0, 0.0);
  vec3 a = out_ - g * dot(out_, g); a += (h - g * dot(h, g)) * 0.35; a = normalize(a);
  vec3 b = cross(g, a) * (aSoft.w > 0.0 ? 1.0 : -1.0);
  float s = -FOOT - p.y, drop = max(0.0, aSoft.z - 0.013);
  vec3 c = cord(s, g, a, b, drop), t = normalize(cord(s + 0.006, g, a, b, drop) - cord(s - 0.006, g, a, b, drop));
  vec3 u = normalize(cross(t, b + g * 0.31)), v = cross(t, u);
  n = u * n.x - t * n.y + v * n.z;
  p = vec3(0.0, -FOOT, 0.0) + c + u * p.x + v * p.z;
}
`;

/** Colours in linear light. Shade leans to plum, never to grey; the knee keeps white cotton just under paper white. */
const LIGHT = /* glsl */`
const vec3 SKY = vec3(0.385, 0.350, 0.370), GROUND = vec3(0.150, 0.112, 0.132), NOOK = vec3(0.30, 0.200, 0.250), FILL = vec3(-0.54, 0.25, 0.80);
vec3 knee(vec3 c) {
  float m = max(c.r, max(c.g, c.b)) + 1e-4;
  c = mix(c, vec3(c.g * 0.88), 0.62 * saturate((c.g - c.b) / m));         // lime arrives as a whisper
  return c * (m <= 0.7 ? 1.0 : (0.7 + 0.25 * (1.0 - exp((0.7 - m) / 0.25))) / m);
}
vec3 shelter(float open) { return mix(NOOK, vec3(1.0), open); }
/* Bounce light: bright from above, dim from below, a touch stronger from the camera's left so round things look round in shade. */
vec3 ambient(vec3 n) { return mix(GROUND, SKY, dot(n, normalize(viewMatrix[1].xyz)) * 0.5 + 0.5) * (0.70 + 0.45 * saturate(dot(n, FILL))); }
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
const sheetUniforms = (kind: 'pad' | 'liner'): Shader['uniforms'] => ({ uThick: { value: DIM[kind].centre * CM }, uHalf: { value: (DIM[kind].length / 2) * CM } });

/** Off-screen targets stay linear, so a material drawn for a picture file encodes its own colour. */
const PRINT = 'gl_FragColor = sRGBTransferOETF(gl_FragColor);';

/** Soft white cotton: light wraps past the edge, thin film lets some through, and a faint fuzz catches at grazing angles. */
export function cotton(kind: 'pad' | 'liner', relief: THREE.Texture, print = false): THREE.Material {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  m.onBeforeCompile = (s) => {
    bend(s, SHEET, { ...sheetUniforms(kind), uRelief: { value: relief } }, 'varying vec2 vMap; varying vec4 vKit; flat varying vec3 vX, vZ;', `
      vMap = uv; vX = normalMatrix * instanceMatrix[0].xyz; vZ = normalMatrix * instanceMatrix[2].xyz;
      vKit = vec4(kit.x * (1.0 - 0.8 * aSoft.y * (1.0 - kit.y) * (1.0 - kit.w) * smoothstep(0.1, 0.9, position.y / uThick)), kit.yzw);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${LIGHT}\nuniform sampler2D uRelief; varying vec2 vMap; varying vec4 vKit; flat varying vec3 vX, vZ; float film, open;`)
      .replace('#include <normal_fragment_maps>', `
        vec3 relief = texture2D(uRelief, vMap, 0.35).rgb; vec2 slope = (relief.rg - 0.50196) * 3.2;
        // Seen edge-on, a pressed line closes up instead of flashing its far wall.
        float level = smoothstep(0.12, 0.5, abs(dot(normal, normalize(vViewPosition)))), steep = length(slope);
        slope *= min(1.0, mix(0.3, 1.6, level) / max(steep, 1e-3));
        normal = normalize(normal - vX * slope.x - vZ * slope.y);
        film = vKit.y; open = vKit.x * mix(1.0, relief.b, 0.55 + 0.45 * level);`)
      .replace('#include <lights_lambert_pars_fragment>', `
        varying vec3 vViewPosition;
        struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
        void RE_Direct_Lambert(const in IncidentLight l, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in LambertMaterial m, inout ReflectedLight r) {
          float d = dot(n, l.direction), wrap = pow(saturate((d + 0.24) / 1.24), 1.8), graze = 1.0 - saturate(dot(n, v));
          float fuzz = graze * graze * graze * 0.16 * (0.25 + wrap);
          r.directDiffuse += l.color * RECIPROCAL_PI * (wrap + fuzz + film * 0.22 * saturate(-d));
        }
        #define RE_Direct RE_Direct_Lambert`)
      .replace('#include <envmap_fragment>', '')
      .replace(/vec3 outgoingLight = [^;]+;/, 'vec3 outgoingLight = knee((reflectedLight.directDiffuse * mix(1.0, open, 0.6) + ambient(normal)) * shelter(open) * mix(vec3(1.0), vec3(0.87, 0.845, 0.865), film));');
    if (print) s.fragmentShader = s.fragmentShader.replace('#include <colorspace_fragment>', PRINT);
  };
  m.customProgramCacheKey = () => (print ? 'cotton-print' : 'cotton');
  return m;
}

/** Pearl plastic with a soft clear highlight, and the cotton string. Slits and twist are drawn from the shape itself, so they stay sharp. */
export function pearl(print = false): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.34, metalness: 0 });
  m.onBeforeCompile = (s) => {
    bend(s, TAMPON, {}, 'varying vec3 vAt; varying vec2 vKit; flat varying vec3 vAxis;', `
      vAt = position; vKit = kit.xy; vAxis = normalMatrix * instanceMatrix[1].xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${LIGHT}
        varying vec3 vAt; varying vec2 vKit; flat varying vec3 vAxis; float open, thread;
        const float CROWN = ${f(((DIM.tampon.barrel + DIM.tampon.plunger) / 2) * CM)};`)
      .replace('#include <roughnessmap_fragment>', 'thread = step(0.5, vKit.y); float roughnessFactor = mix(roughness, 0.95, thread);')
      .replace('#include <normal_fragment_maps>', `
        open = vKit.x;
        float turn = atan(vAt.z, vAt.x);
        if (thread > 0.5) {
          float lay = turn * 2.0 + vAt.y * 260.0, twist = sin(lay) * (1.0 - smoothstep(1.0, 3.5, abs(dFdx(vAt.y) * 260.0) + abs(dFdy(vAt.y) * 260.0)));
          open *= 0.88 + 0.16 * twist;
          normal = normalize(normal + vAxis * twist * 0.22);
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
        float facing = saturate(dot(normal, geometryViewDir));
        vec3 pearl = mix(vec3(0.94, 0.925, 0.945), vec3(1.0), pow(facing, 1.5));
        vec3 body = (totalDiffuse * 0.94 + ambient(normal) * 1.05) * shelter(open) * mix(pearl, vec3(1.0), thread);
        vec3 mirror = reflect(-geometryViewDir, normal);
        float window = 0.16 * smoothstep(0.2, 0.0, abs(mirror.x + 0.62)) * smoothstep(-0.8, -0.1, mirror.y) + 0.14 * smoothstep(0.2, 0.0, abs(mirror.y - 0.72));
        vec3 outgoingLight = knee(body + (totalSpecular + window) * open * (1.0 - thread));`);
    if (print) s.fragmentShader = s.fragmentShader.replace('#include <colorspace_fragment>', PRINT);
  };
  m.customProgramCacheKey = () => (print ? 'pearl-print' : 'pearl');
  return m;
}
export function shadowOf(kind: Kind): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = (s) => (kind === 'tampon' ? bendShadow(s, TAMPON, {}) : bendShadow(s, SHEET, sheetUniforms(kind)));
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
        vInk = ring == 0.0 ? vec4(0.5271, 1.0, 0.1651, 0.13) : ring == 1.0 ? vec4(0.5271, 1.0, 0.1651, 1.0) : vec4(0.0075, 0.0018, 0.0027, 0.62);
      }`,
    fragmentShader: 'flat varying vec4 vInk; void main() { gl_FragColor = linearToOutputTexel(vInk); }',
  });
}
