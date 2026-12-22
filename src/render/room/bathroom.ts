import * as THREE from 'three';
import { clocks, FLOOR_Y, GLSL, SOFT_SHADOW, WALL_TOP, WALL_Z } from './shared';

const HEIGHT = WALL_TOP - FLOOR_Y, WIDTH = HEIGHT * (2000 / 1278);
/** Placed so the best of the photo is on screen and it still covers the widest look at the first screen, which is from the right. */
export const WALL_LEFT = -7.96, WALL_RIGHT = WALL_LEFT + WIDTH;
/** The photo's own grout lines, in its pixels: 62.4 apart, with one narrow tile. */
export const PITCH = (62.4 / 2000) * WIDTH, FIRST = WALL_LEFT + (50 / 2000) * WIDTH;

const LIT = /* glsl */`
uniform mat4 directionalShadowMatrix[1];`;

/** Light blocked by the cabinet: its outline swept back along the key light, softer the further it travels. */
const MACHINE_SHADE = /* glsl */`
float machineShade(vec3 w) {
  float s = 0.0;
  for (int i = 0; i < 4; i++) {
    float z = mix(-0.95, 0.95, float(i) / 3.0), t = (z - w.z) / KEY.z;
    if (t <= 0.0) continue;
    vec2 q = w.xy + KEY.xy * t;
    float b = 0.06 + 0.26 * t;
    s = max(s, 1.0 - smoothstep(-b, b, sdBox(q - vec2(0.0, -2.5), vec2(1.5, 2.5), 0.12)));
  }
  return 1.0 - s;
}`;

/** The wall's broken crown: photo plane, a clay edge, then masonry with a ragged top you can see the depth of. */
function wallGeometry(rand: () => number): THREE.BufferGeometry {
  const p: number[] = [], uv: number[] = [], part: number[] = [], nor: number[] = [], idx: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[], n: number[], kind: number, uvs?: number[][]): void => {
    const i = p.length / 3;
    [a, b, c, d].forEach((v, k) => { p.push(...v); nor.push(...n); part.push(kind); uv.push(...(uvs ? uvs[k]! : [0, 0])); });
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  const L = WALL_LEFT, R = WALL_RIGHT, T = WALL_TOP, face = WALL_Z, bed = WALL_Z - 0.09, back = WALL_Z - 1.15;
  quad([L, FLOOR_Y, face], [R, FLOOR_Y, face], [R, T, face], [L, T, face], [0, 0, 1], 0, [[0, 0], [1, 0], [1, 0.9965], [0, 0.9965]]);
  // The room's corner: plain dark plaster coming forward from the photo's left edge, for screens wide enough to see that far.
  quad([L, FLOOR_Y, 9], [L, FLOOR_Y, face], [L, T, face], [L, T, 9], [1, 0, 0], 3);
  quad([L, T - 0.01, face - 0.02], [R, T - 0.01, face - 0.02], [R, T + 0.03, face - 0.02], [L, T + 0.03, face - 0.02], [0, 0, 1], 1);
  // Masonry blocks, two tiles wide, each broken off at its own height.
  for (let x = FIRST - PITCH * 1.5, last = 0; x < R; x += PITCH * 2) {
    const h = rand() < 0.3 ? 0.3 : 0.4 + rand() * 0.55, e = PITCH * 2, front = bed - rand() * 0.12, y0 = T - 0.12, y1 = T + h;
    quad([x, y0, front], [x + e, y0, front], [x + e, y1, front], [x, y1, front], [0, 0, 1], 2);
    quad([x, y1, front], [x + e, y1, front], [x + e, y1, back], [x, y1, back], [0, 1, 0], 2);
    const lo = T + Math.min(h, last), hi = T + Math.max(h, last);
    quad([x, lo, front], [x, lo, back], [x, hi, back], [x, hi, front], [h < last ? 1 : -1, 0, 0], 2);
    last = h;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1)); g.setIndex(idx);
  return g;
}

const lit = (extra: Record<string, THREE.IUniform>): Record<string, THREE.IUniform> => Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.lights), extra, clocks);

export function buildWall(photo: THREE.Texture, cloud: THREE.Texture, rand: () => number): THREE.Mesh {
  const mesh = new THREE.Mesh(wallGeometry(rand), new THREE.ShaderMaterial({
    lights: true, side: THREE.DoubleSide, uniforms: lit({ uPhoto: { value: photo }, uCloud: { value: cloud } }),
    vertexShader: `attribute float aPart; varying vec3 vW, vN; varying vec2 vUv; varying float vPart; varying vec4 vS;${LIT}
      void main() { vW = position; vN = normal; vUv = uv; vPart = aPart; vS = directionalShadowMatrix[0] * vec4(position, 1.0); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `${GLSL}${SOFT_SHADOW}${MACHINE_SHADE}
      uniform sampler2D uPhoto, uCloud; varying vec3 vW, vN; varying vec2 vUv; varying float vPart; varying vec4 vS;
      void main() {
        float shade = min(softShadow(vS, 0.02), machineShade(vW));
        // The pool of light the machine stands in. It falls off into the photo's own dark edges, and climbs with the stack.
        float pool = poolAt(vW.xy);
        vec3 col;
        if (vPart < 0.5) {
          vec2 px = vec2(vUv.x * 2000.0, (1.0 - vUv.y) * 1278.0);
          // Counts tiles from the left. The narrow one, number ten, is a wedge in the photo: its sides lean apart further down and push
          // their neighbours along, so every change of tile lands under a grout line and none inside a tile.
          float fan = max(px.y - 600.0, 0.0) * 0.0112, a = 675.0 - 0.85 * fan, b = 725.0 + fan, on = px.x - b;
          float run = px.x < a ? 10.0 + (px.x - a) / (62.5 - 0.04 * fan) : on < 0.0 ? 10.0 + (px.x - a) / (b - a) : 11.0 + (on + fan * min(on / 560.0, 1.0)) / 62.35;
          float cy = step(188.0, px.y) + step(437.0, px.y) + step(638.0, px.y) + step(867.0, px.y) + step(990.0, px.y) + step(1171.0, px.y);
          vec2 tilt = hash2(vec2(floor(run), cy) + 3.0) - 0.5;
          float bow = fract(run) - 0.5;
          vec2 wave = texture2D(uCloud, vW.xy * vec2(0.23, 0.11) + tilt).rg - 0.5;
          vec3 photo = texture2D(uPhoto, vUv).rgb;
          // The photo carries two small tinted marks, one orange and one green. They keep their light and take the wall's own plum.
          float mark = min(sdBox(px - vec2(483.0, 1051.5), vec2(43.0, 23.0), 1.0), sdBox(px - vec2(30.0, 541.0), vec2(37.0, 12.0), 1.0));
          photo = mix(dot(photo, vec3(0.2126, 0.7152, 0.0722)) * vec3(1.57, 0.81, 1.18), photo, smoothstep(-1.0, 2.0, mark));
          float glaze = 1.0 - smoothstep(0.024, 0.05, photo.g);
          col = photo * mix(vec3(0.34, 0.25, 0.32), vec3(1.95, 1.58, 1.90), pool * (0.16 + 0.84 * shade));
          col += glaze * glint(vW, tilt * vec2(0.07, 0.05) + wave * vec2(0.05, 0.03) + vec2(bow * 0.045, 0.0)) * (0.4 + 0.6 * shade);
          // The tiles go dark where the cabinet stands close to them, and down into the corner of the floor.
          col *= 1.0 - 0.62 * exp(-max(sdBox(vW.xy - vec2(0.0, -2.5), vec2(1.5, 2.5), 0.12), 0.0) * 3.2);
          col *= 0.35 + 0.65 * smoothstep(0.0, 0.9, vW.y - FLOOR_Y);
        } else {
          float rough = vPart > 2.5 ? 0.3 : texture2D(uCloud, vec2(vW.x + vW.z * 0.7, vW.y + vW.z) * 0.9).r;
          vec3 body = mix(vec3(0.050, 0.040, 0.046), CARD * 0.8, step(1.5, vPart)) * (0.3 + 1.2 * rough);
          col = body * (0.3 + 1.9 * max(dot(vN, KEY), 0.0) * shade * (0.3 + 0.7 * pool));
          // Open sky behind the wall spills forward over the top of the break, brightest at the back.
          col += LIME * 0.34 * dawn() * max(vN.y, 0.0) * step(1.5, vPart) * pow(smoothstep(0.05, 1.15, WALL_Z - vW.z), 2.0) * (0.5 + rough);
        }
        gl_FragColor = vec4(col, 1.0);
        FINISH
      }`,
  }));
  mesh.receiveShadow = true;
  return mesh;
}

/** Large dark glazed tiles, five of the wall's wide. The cabinet and its screen are mirrored by tracing one ray, so the reflection costs no extra pass. */
export function buildFloor(cloud: THREE.Texture): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(34, 32).rotateX(-Math.PI / 2).translate(2, FLOOR_Y, WALL_Z + 16), new THREE.ShaderMaterial({
    lights: true, uniforms: lit({ uCloud: { value: cloud } }),
    vertexShader: `varying vec3 vW; varying vec4 vS;${LIT}
      void main() { vW = position; vS = directionalShadowMatrix[0] * vec4(position, 1.0); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `${GLSL}${SOFT_SHADOW}
      uniform sampler2D uCloud; varying vec3 vW; varying vec4 vS;
      void main() {
        float shade = softShadow(vS, 0.016);
        vec2 q = vW.xz + KEY.xz * (2.2 / KEY.y);
        float near = max(sdBox(vW.xz, vec2(1.5, 0.95), 0.1), 0.0), far = sdBox(q, vec2(1.7, 1.3), 0.3);
        shade = min(shade, 0.25 + 0.75 * smoothstep(-0.5, 0.7, far));
        // Where it stands: black at the foot, open again within a hand's width, further out on the side the key light never reaches.
        float lee = smoothstep(-0.4, 0.8, dot(normalize(vW.xz - clamp(vW.xz, vec2(-1.45, -0.9), vec2(1.45, 0.9)) + 1e-4), vec2(0.6, -0.8)));
        float stand = (1.0 - 0.95 * exp(-near * mix(5.0, 2.2, lee))) * (1.0 - 0.4 * exp(-near * 0.9));
        float stone = texture2D(uCloud, vW.xz * 0.31).r * 0.7 + texture2D(uCloud, vW.xz * 1.7).g * 0.3;
        vec2 c = (vW.xz - vec2(-0.5, 0.6)) * vec2(0.24, 0.3);
        float pool = exp(-dot(c, c));
        vec3 col = CARD * (0.3 + 0.9 * stone) * (0.25 + 1.2 * pool * shade) * stand;
        // Joints line up with the wall's. Each is measured across the whole pixel, so far ones thin out to nothing instead of crawling.
        const float TILE = ${(PITCH * 5).toFixed(4)};
        vec2 grid = (vW.xz - vec2(${(FIRST + PITCH / 2).toFixed(4)}, WALL_Z)) / TILE, d = abs(fract(grid - 0.5) - 0.5) * TILE, wide = fwidth(vW.xz) + 1e-4;
        vec2 line = clamp((min(d + wide * 0.5, 0.016) - max(d - wide * 0.5, -0.016)) / wide, 0.0, 1.0), id = hash2(floor(grid) + 5.0) - 0.5;
        float joint = max(line.x, line.y);
        col = mix(col * (1.0 + 0.5 * id.x), CARD * 3.0 * (0.25 + 1.2 * pool * shade) * stand, joint);
        // No two tiles lie quite level, so the mirror breaks a little at every joint.
        vec3 v = normalize(vW - cameraPosition), n = normalize(vec3((stone - 0.5) * 0.012 + id.x * 0.012, 1.0, (stone - 0.5) * 0.02 + id.y * 0.012)), r = reflect(v, n);
        float fres = 0.08 + 0.55 * pow(1.0 - max(-v.y, 0.0), 4.0);
        vec3 mirror = CARD * 0.5;
        float t = (0.95 - vW.z) / r.z;
        if (t > 0.0) {
          vec2 h = (vW + r * t).xy; float blur = 0.03 + 0.10 * t;
          float body = 1.0 - smoothstep(-blur, blur, sdBox(h - vec2(0.0, -2.5), vec2(1.5, 2.5), 0.12));
          float lit = 1.0 - smoothstep(-blur, blur, sdBox(h - vec2(0.0, -2.12), vec2(0.97, 1.74), 0.05));
          mirror = mix(mirror, vec3(0.028, 0.026, 0.028), body);
          // Lime dimmed over plum goes olive, so the glaze passes its green and holds back the red. It thins out with distance.
          mirror = mix(mix(mirror, PLUM * 0.5, lit), screenColour((h - vec2(-0.97, -3.86)) / vec2(1.94, 3.48), 0.0) * vec3(0.62, 0.92, 0.70) * exp(-t * 0.03), lit * lit);
        }
        col += mirror * fres * (0.2 + 0.8 * stand) * (1.0 - 0.8 * joint);
        col *= 0.3 + 0.7 * smoothstep(0.0, 0.7, vW.z - WALL_Z);
        gl_FragColor = vec4(col, 1.0);
        FINISH
      }`,
  }));
  mesh.receiveShadow = true;
  return mesh;
}
