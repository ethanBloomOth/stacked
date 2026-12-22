import * as THREE from 'three';
import { rng } from '../../sim/director';
import { clocks, FLOOR_Y, GLSL, SOFT_SHADOW, WALL_TOP, WALL_Z } from './shared';

const HEIGHT = WALL_TOP - FLOOR_Y, WIDTH = HEIGHT * (2000 / 1278);
/** Placed so the best of the photo is on screen and it still covers the widest look at the first screen, which is from the right. */
export const WALL_LEFT = -7.96, WALL_RIGHT = WALL_LEFT + WIDTH;
/** The photo's own grout lines, in its pixels: 62.4 apart, with one narrow tile. */
export const PITCH = (62.4 / 2000) * WIDTH, FIRST = WALL_LEFT + (50 / 2000) * WIDTH;

/** Where the photo's upright joints cross its top edge. The tenth tile is the narrow one. */
const joint = (i: number): number => WALL_LEFT + (WIDTH / 2000) * (i <= 10 ? 50 + 62.5 * i : 725 + 62.35 * (i - 11));
/** How far above the photo the wall was torn off, by eye: two slow bites and a quicker one. */
const torn = (x: number): number => 0.80 + 0.25 * Math.sin(x * 1.35 + 0.9) + 0.15 * Math.sin(x * 3.1 + 2.2);

/** One column of the course above the photo: what is still stuck to the wall, and how much of the same tile hangs loose above the crack. */
export interface Column { x: number; half: number; top: number; slope: number; id: number; loose: number }
const STUB = 0.34;                     // the least that is left of any tile, so the wall never ends on a straight line
export const COLUMNS: Column[] = ((rand) => {
  const out: Column[] = [];
  for (let i = -1; i < 26; i++) {
    const a = joint(i), b = joint(i + 1), x = (a + b) / 2, half = (b - a) / 2, slope = (torn(b) - torn(a)) / (b - a) * 0.8 + (rand() - 0.5) * 0.5;
    const top = Math.max(STUB + 0.06 + Math.abs(slope) * half, torn(x) + (rand() - 0.5) * 0.18), more = torn(x) + 0.22 + rand() * 0.28;
    out.push({ x, half, top, slope, id: rand(), loose: rand() < 0.8 && more > top + 0.16 ? more : 0 });
  }
  return out;
})(rng(1));

const BRICK = 1.5, COURSE = 0.5, COURSE_UP = -0.12;   // a brick with its joint, and where the courses fall against the photo's top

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

/**
 * The photo, and above it a wall torn open in layers, each ending in its own ragged line: tiles (drawn with the loose ones, in open.ts),
 * the grout between them, the cement they were pressed into, then brick you can see the depth of.
 */
function wallGeometry(): THREE.BufferGeometry {
  const rand = rng(1);
  const p: number[] = [], uv: number[] = [], part: number[] = [], nor: number[] = [], idx: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[], n: number[], kind: number, uvs?: number[][]): void => {
    const i = p.length / 3;
    [a, b, c, d].forEach((v, k) => { p.push(...v); nor.push(...n); part.push(kind); uv.push(...(uvs ? uvs[k]! : [0, 0])); });
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  const L = WALL_LEFT, R = WALL_RIGHT, T = WALL_TOP, face = WALL_Z, bed = face - 0.075, brick = face - 0.15, back = face - 1.15;
  quad([L, FLOOR_Y, face], [R, FLOOR_Y, face], [R, T, face], [L, T, face], [0, 0, 1], 0, [[0, 0], [1, 0], [1, 0.9965], [0, 0.9965]]);
  // The room's corner: plain dark plaster coming forward from the photo's left edge, for screens wide enough to see that far.
  quad([L, FLOOR_Y, 9], [L, FLOOR_Y, face], [L, T, face], [L, T, 9], [1, 0, 0], 3);
  // A layer: its front, and the broken edge running back from it.
  const layer = (line: number[][], front: number, rear: number, kind: number): void => {
    for (let i = 1; i < line.length; i++) {
      const [x0, y0] = line[i - 1]! as [number, number], [x1, y1] = line[i]! as [number, number], k = 1 / Math.hypot(x1 - x0, y1 - y0);
      if (x1 - x0 > 1e-3) quad([x0, T - 0.1, front], [x1, T - 0.1, front], [x1, y1, front], [x0, y0, front], [0, 0, 1], kind);
      quad([x0, y0, front], [x1, y1, front], [x1, y1, rear], [x0, y0, rear], [(y0 - y1) * k, (x1 - x0) * k, 0], kind);
    }
  };
  // Grout stands proud between two tiles, as far up as both of them go.
  const strip = (x: number, half: number, y0: number, y1: number): void => {
    const z = face - 0.014;
    quad([x - half, y0, z], [x + half, y0, z], [x + half, y1, z], [x - half, y1, z], [0, 0, 1], 1, [[-1, 0], [1, 0], [1, 0], [-1, 0]]);
    for (const s of [-1, 1]) quad([x + s * half, y0, z], [x + s * half, y0, bed], [x + s * half, y1, bed], [x + s * half, y1, z], [s, 0, 0], 1);
    quad([x - half, y1, z], [x + half, y1, z], [x + half, y1, bed], [x - half, y1, bed], [0, 1, 0], 1);
  };
  COLUMNS.forEach((c, i) => {
    const left = COLUMNS[i - 1];
    if (left) strip(c.x - c.half, 0.03, T, T + Math.min(c.top - c.slope * c.half, left.top + left.slope * left.half) - 0.02 - rand() * 0.05);
  });
  quad([L, T - 0.004, face - 0.012], [R, T - 0.004, face - 0.012], [R, T + 0.03, face - 0.012], [L, T + 0.03, face - 0.012], [0, 0, 1], 1, [[-0.9, 0], [-0.9, 0], [0.9, 0], [0.9, 0]]);
  const cement: number[][] = [], wall: number[][] = [];
  for (let x = L; x < R; x += 0.07 + rand() * 0.09) cement.push([x, T + Math.max(STUB + 0.1, torn(x) + 0.13 + (rand() - 0.5) * 0.1)]);
  // Bricks come away whole or snap. A course is half a unit, and every other one starts half a brick along.
  for (let x = L - 0.2; x < R; x += BRICK / 2) {
    const course = Math.max(1, Math.round((torn(x + BRICK / 4) + 0.46 + (rand() - 0.5) * 0.4 - COURSE_UP) / COURSE)), top = T + COURSE_UP + course * COURSE - 0.02;
    const snap = rand() < 0.45 ? (rand() - 0.5) * 0.62 : 0, chip = [0.015 + rand() * rand() * 0.13, 0.015 + rand() * rand() * 0.13];
    for (let k = 0; k <= 7; k++) {
      const u = k / 7, worn = (k === 0 ? chip[0]! : k === 7 ? chip[1]! : 0) + rand() * (snap ? 0.035 : 0.01);
      wall.push([x + 0.012 + u * (BRICK / 2 - 0.024), top - worn - Math.max(0, snap * (u - 0.5) * 2 + Math.abs(snap) * 0.4)]);
    }
  }
  layer(cement, bed, brick, 2); layer(wall, brick, back, 4);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1)); g.setIndex(idx);
  return g;
}

const lit = (extra: Record<string, THREE.IUniform>): Record<string, THREE.IUniform> => Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.lights), extra, clocks);

export function buildWall(photo: THREE.Texture, cloud: THREE.Texture): THREE.Mesh {
  const mesh = new THREE.Mesh(wallGeometry(), new THREE.ShaderMaterial({
    lights: true, side: THREE.DoubleSide, uniforms: lit({ uPhoto: { value: photo }, uCloud: { value: cloud } }),
    vertexShader: `attribute float aPart; varying vec3 vW, vN; varying vec2 vUv; varying float vPart; varying vec4 vS;${LIT}
      void main() { vW = position; vN = normal; vUv = uv; vPart = aPart; vS = directionalShadowMatrix[0] * vec4(position, 1.0); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `${GLSL}${SOFT_SHADOW}${MACHINE_SHADE}
      const float WALL_LEFT = ${WALL_LEFT.toFixed(4)}, BRICK = ${BRICK.toFixed(4)}, COURSE = ${COURSE.toFixed(4)}, COURSE_UP = ${COURSE_UP.toFixed(4)};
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
          col = photo * wallLight(pool * (0.16 + 0.84 * shade));
          col += glaze * glint(vW, tilt * vec2(0.07, 0.05) + wave * vec2(0.05, 0.03) + vec2(bow * 0.045, 0.0)) * (0.4 + 0.6 * shade);
          // The tiles go dark where the cabinet stands close to them, and down into the corner of the floor.
          col *= 1.0 - 0.62 * exp(-max(sdBox(vW.xy - vec2(0.0, -2.5), vec2(1.5, 2.5), 0.12), 0.0) * 3.2);
          col *= 0.35 + 0.65 * smoothstep(0.0, 0.9, vW.y - FLOOR_Y);
        } else if (vPart > 2.5 && vPart < 3.5) {
          col = CARD * 0.53 * (0.3 + 1.9 * max(dot(vN, KEY), 0.0) * shade * (0.3 + 0.7 * pool));
        } else {
          // Everything behind the tiles: grout, the combed cement they were pressed into, brick. All in the photo's own light.
          vec2 at = abs(vN.z) > 0.5 ? vW.xy : vec2(vW.x + vW.y, vW.z);
          vec4 grit = texture2D(uCloud, at * 1.9); float soft = texture2D(uCloud, at * 0.42).g;
          vec3 body; vec2 bump = (grit.ba - 0.5) * (vPart < 1.5 ? 0.3 : 0.9);
          if (vPart < 1.5) body = vec3(0.042, 0.031, 0.035) * fade(vW.x) * (0.9 + 0.2 * grit.r) * (1.0 - 0.72 * vUv.x * vUv.x);
          else if (vPart < 2.5) {
            float comb = (vW.y + 0.012 * sin(vW.x * 2.6) + 0.012 * soft) * 104.0;
            body = vec3(0.026, 0.0185, 0.0215) * (0.5 + 0.9 * soft) * (0.9 + 0.1 * sin(comb));
            bump.y += 0.22 * cos(comb) * step(0.5, vN.z);
          } else {
            float row = floor((vW.y - WALL_TOP - COURSE_UP) / COURSE), rise = fract((vW.y - WALL_TOP - COURSE_UP) / COURSE) * COURSE;
            float along = (vW.x - WALL_LEFT + 0.2) / BRICK + 0.5 * mod(row, 2.0), run = fract(along) * BRICK, seam = min(min(run, BRICK - run), min(rise, COURSE - rise));
            float mortar = (1.0 - smoothstep(0.016, 0.034, seam + (grit.r - 0.5) * 0.02)) * step(0.5, vN.z), tone = hash2(vec2(floor(along), row) + 9.0).x;
            body = mix(vec3(0.027, 0.0130, 0.0165) * (0.55 + 0.7 * tone) * (0.55 + 0.9 * soft) * (0.8 + 0.4 * grit.g), vec3(0.017, 0.0125, 0.0145), mortar);
            body *= 1.0 - 0.45 * mortar;
          }
          vec3 n = normalize(vN + (vN.z > 0.5 ? vec3(bump, 0.0) : vec3(bump.x, 0.0, bump.y)));
          col = body * wallLight(pool * max(dot(n, KEY), 0.0) * 1.8 * (0.2 + 0.8 * shade));
          // Open sky behind the wall spills forward over the top of the break, brightest at the back.
          col += LIME * 0.34 * dawn() * max(vN.y, 0.0) * step(3.5, vPart) * pow(smoothstep(0.05, 1.15, WALL_Z - vW.z), 2.0) * (0.5 + grit.r);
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
