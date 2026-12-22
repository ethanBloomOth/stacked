import * as THREE from 'three';
import { CM } from '../../sim/params';
import { DIM, type Kind } from '../../sim/pieces';

/** Shared by every product shader, so the picture and its shadow always bend together. */
export const uTime = { value: 0 };
const f = (n: number): string => n.toFixed(5);

/**
 * Pads and liners. `kit` is painted by the model builder: x open sky, y thin film, z distance out along a wing (on film) or
 * how hard the cover is pressed in (on cotton), w cushion.
 * aSoft: squash, load from above, sideways bulge, flutter. aLimp: lift of the +z wing tip, of the -z tip, of both ends, phase.
 * aBack: how much cotton lies close behind each wing.
 * Nothing below the resting face ever moves, so a piece never lifts off what it stands on.
 */
const SHEET = /* glsl */`
attribute vec4 kit, aSoft, aLimp; attribute vec2 aBack;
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
 * along the barrel, turns to hang, and what is longer than the drop runs along the surface, either to an edge, where the
 * rest falls over it, or round in a curl.
 * aSoft: swing x, swing z, clear drop beneath the open end, heading. aLimp: distance to the edge, drop beyond it, curl.
 */
const TAMPON = /* glsl */`
attribute vec4 kit, aSoft, aLimp;
const float FOOT = ${f(((DIM.tampon.barrel + DIM.tampon.plunger) / 2) * CM)};
float laid;                                                                 // 1 where the string lies on something
/* Length spent turning a corner of radius r after travelling u past it. The rest has gone the new way. */
float corner(float u, float r) { return r * (1.0 - exp(-u / r)); }
vec3 cord(float s, vec3 g, vec3 h, vec3 b) {
  float e = s < 0.0 ? s : corner(s, 0.055), left = s - e;
  vec3 p = vec3(0.0, -e, 0.0);
  float over = (dot(p, g) + left - aSoft.z) / 0.02, q = over > 20.0 ? over * 0.02 : 0.02 * log(1.0 + exp(over)), hung = s - q;
  p += g * (left - q) + (b * sin(hung * 13.0) + h * 0.7 * sin(hung * 8.0 + 2.0)) * 0.02 * smoothstep(0.02, 0.35, hung);
  float k = aLimp.z + 0.01, m = min(q, aLimp.x), a = k * m, u = q - m, x = corner(u, 0.09), v = u - x, o = max(v - aLimp.y, 0.0);
  laid = smoothstep(0.0, 0.03, q) * (1.0 - smoothstep(0.0, 0.04, v - o));
  p += (h * sin(a) + b * (1.0 - cos(a))) / k + b * 0.013 * sin(m * 17.0) * smoothstep(0.0, 0.2, m);
  return p + (h * cos(a) + b * sin(a)) * (x + o) + g * (v - o);
}
void soften(inout vec3 p, inout vec3 n) {
  laid = 0.0;
  if (kit.y < 0.5) return;
  mat3 turn = mat3(instanceMatrix);
  vec3 g = normalize(vec3(aSoft.x, -1.0, aSoft.y)), h = vec3(sin(aSoft.w), 0.0, cos(aSoft.w));
  h = normalize(h - g * dot(h, g)) * turn; g = g * turn;
  vec3 b = cross(g, h);
  float s = -FOOT - p.y;
  vec3 t = normalize(cord(s + 0.006, g, h, b) - cord(s - 0.006, g, h, b)), c = cord(s, g, h, b);
  vec3 u = normalize(cross(t, b + g * 0.31)), v = cross(t, u);
  n = u * n.x - t * n.y + v * n.z;
  p = vec3(0.0, -FOOT, 0.0) + c + u * p.x + v * p.z;
}
`;

/** Colours in linear light. Shade leans to plum, never to grey; the knee keeps white cotton just under paper white. */
const LIGHT = /* glsl */`
const vec3 SKY = vec3(0.470, 0.430, 0.452), GROUND = vec3(0.150, 0.112, 0.132), NOOK = vec3(0.30, 0.200, 0.250), FILL = vec3(-0.54, 0.25, 0.80);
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
const sheetUniforms = (kind: 'pad' | 'liner'): Shader['uniforms'] => ({
  uThick: { value: DIM[kind].centre * CM }, uHalf: { value: (DIM[kind].length / 2) * CM },
  uKeep: { value: kind === 'pad' ? new THREE.Vector2(0.3, 0.45) : new THREE.Vector2(0.8, 1) },
});

/** Off-screen targets stay linear, so a material drawn for a picture file encodes its own colour. */
const PRINT = 'gl_FragColor = sRGBTransferOETF(gl_FragColor);';

/** Soft white cotton: light wraps past the edge, thin film lets some through, and a faint fuzz catches at grazing angles. */
export function cotton(kind: 'pad' | 'liner', relief: THREE.Texture, print = false): THREE.Material {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  m.onBeforeCompile = (s) => {
    bend(s, SHEET, { ...sheetUniforms(kind), uRelief: { value: relief } }, 'varying vec2 vMap; varying vec4 vKit; flat varying vec3 vX, vZ;', `
      float out_ = kit.z * kit.y;
      vMap = uv; vX = normalMatrix * instanceMatrix[0].xyz; vZ = normalMatrix * instanceMatrix[2].xyz;
      vKit = vec4(kit.x * (1.0 - 0.8 * aSoft.y * (1.0 - kit.y) * (1.0 - kit.w) * smoothstep(0.1, 0.9, position.y / uThick)),
        kit.y, kit.z - out_, mix(0.45, position.z > 0.0 ? aBack.x : aBack.y, smoothstep(0.0, 0.2, out_)));`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${LIGHT}\n
        uniform sampler2D uRelief; uniform vec2 uKeep; varying vec2 vMap; varying vec4 vKit; flat varying vec3 vX, vZ; float open, press;
        const vec3 BARE = vec3(0.595, 0.568, 0.615), BACKED = vec3(0.735, 0.715, 0.750), PRESSED = vec3(0.560, 0.500, 0.535);`)
      .replace('#include <normal_fragment_maps>', `
        vec3 relief = texture2D(uRelief, vMap, 0.35).rgb; vec2 slope = (relief.rg - 0.50196) * 3.2;
        // Seen edge-on the fine quilting melts away, or it would sparkle. uKeep: how much slope and shade stays even then.
        float level = smoothstep(0.12, 0.5, abs(dot(normal, normalize(vViewPosition)))), steep = length(slope);
        slope *= min(1.0, mix(uKeep.x, 1.6, level) / max(steep, 1e-3));
        normal = normalize(normal - vX * slope.x - vZ * slope.y);
        // The pressed oval is what says pad, so it is drawn from the shape itself and holds at any angle and any size.
        float blur = fwidth(vKit.z); press = smoothstep(0.1 - blur, 0.5 + blur, vKit.z);
        open = vKit.x * mix(1.0, relief.b, mix(uKeep.y, 1.0, level) * (1.0 - 0.65 * press));`)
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
        vec3 outgoingLight = knee((reflectedLight.directDiffuse * mix(1.0, open, 0.6) + ambient(normal)) * shelter(open)) * mix(vec3(1.0), mix(BARE, BACKED, vKit.w), vKit.y) * mix(vec3(1.0), PRESSED, press);`);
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
      vAt = position; vKit = vec4(kit.xyz, laid); vAxis = normalMatrix * instanceMatrix[1].xyz;`);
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
        vec3 sheen = mix(vec3(0.850, 0.892, 0.930), vec3(0.950, 0.868, 0.905), smoothstep(-0.75, 0.6, normal.x)) * mix(0.93, 1.03, facing);
        vec3 body = (totalDiffuse * 0.94 + ambient(normal) * mix(1.72, 1.05, thread)) * shelter(open);
        vec3 mirror = reflect(-geometryViewDir, normal);
        float window = 0.30 * smoothstep(0.24, 0.0, abs(mirror.x + 0.58)) * smoothstep(-0.8, -0.1, mirror.y) + 0.16 * smoothstep(0.2, 0.0, abs(mirror.y - 0.72));
        vec3 outgoingLight = knee(body) * mix(sheen, vec3(0.900, 0.835, 0.760), thread) + (min(totalSpecular, vec3(0.25)) + window * mix(0.5, 1.0, lit)) * open * (1.0 - thread) * 0.6;`);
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
