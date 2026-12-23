import * as THREE from 'three';
import { BASE } from '../../sim/params';
import { FRONT } from '../fx';
import { clocks, EDGE, GLSL, PHOTO_TOP, WALL_Z } from './shared';
import { LOOSE, PITCH, WALL_LEFT, WALL_RIGHT } from './bathroom';

/**
 * What there is where there is nothing. The picture belongs to the number on the readout, so a place looks the same whenever and however
 * you get there: lime spilling over the broken wall at 60, clean plum at 90, the first far lights down below at 130, one broad fold of lime
 * low on one side at 180, then nearly black with the lights all around you past two metres. The fold comes round again at 290, on the other side.
 */
const SKY = /* glsl */`
uniform sampler2D uGrain;
vec3 sky(vec3 eye, vec3 rd, sampler2D cloud) {
  vec3 a = eye + rd * ((WALL_Z - 1.6 - eye.z) / rd.z), b = eye + rd * ((-9.0 - eye.z) / rd.z), c = eye + rd * ((-26.0 - eye.z) / rd.z);
  vec2 at = (eye - rd * (eye.z / rd.z)).xy - vec2(0.0, uTop);        // on the stack's own plane, from the top of the stack
  float up = max(a.y - EDGE, 0.0), drift = uTime * 0.0008;
  float n1 = texture2D(cloud, b.xy * vec2(0.034, 0.052) + vec2(drift, -drift)).r, n2 = texture2D(cloud, c.xy * vec2(0.017, 0.027) + vec2(-drift, 0.31)).g;
  float far = smoothstep(11.0, 17.0, uRead);
  // Plum: a glow off the wall, then a deep bloom behind the climb, then less and less of it.
  vec3 col = mix(CANVAS, CARD, smoothstep(0.25, 0.95, n2 * 0.6 + n1 * 0.55) * (1.0 - far));
  vec2 bloom = (at - vec2(0.9, 0.4)) * vec2(0.24, 0.17);
  col += PLUM * (0.34 * smoothstep(0.46, 0.92, n1) * (0.5 + 0.5 * n2) * (1.0 - far) + 0.36 * exp(-up * 0.24) * (0.5 + 0.5 * n1) + 0.62 * exp(-dot(bloom, bloom)) * (0.6 + 0.4 * n1) * smoothstep(6.0, 7.8, uRead) * (1.0 - smoothstep(9.8, 12.0, uRead)));
  // Lime over the break, in shafts. It bursts in as the wall goes, settles to a glow along the edge, and is left behind.
  float shaft = smoothstep(0.36, 0.74, texture2D(cloud, vec2(a.x * 0.105 - up * 0.014 + drift, 0.17)).r), burst = uGone > 0.0 ? exp(-max(uGone - 0.4, 0.0) * 1.6) * smoothstep(1.5, 3.2, uTop) : 0.0;
  float rim = (0.7 + 1.3 * shaft) * (0.45 + 0.55 * exp(-pow((a.x + 0.4) * 0.30, 2.0))) * (1.0 + 1.3 * burst) * (1.0 - 0.6 * smoothstep(4.9, 7.4, uRead)), wash = max(uAlt, burst);
  float leak = pow(max(1.0 - 0.42 * up / rim, 0.0), 3.0) * wash * (1.0 - 0.8 * smoothstep(1.7, 3.2, at.y));       // low behind the number, always
  // And for a breath, as the tiles part, it blazes straight out from behind the top of the stack, so they fall dark across it.
  vec2 k = (at + vec2(0.0, 0.5)) * vec2(0.44, 0.40);
  float blaze = uGone > 0.0 ? exp(-dot(k, k)) * (0.8 + 0.45 * shaft) * smoothstep(1.5, 3.2, uTop) * (1.0 - smoothstep(0.75, 2.4, uGone)) * (1.0 - 0.75 * smoothstep(1.7, 3.2, at.y)) : 0.0;
  // The fold: one long crest across the frame, low on one side, its light running down off it into the dark. It sinks as you climb past.
  float turn = (uRead - 14.0) / 14.0, f = fract(turn) * 1.5556, side = fract(floor(turn) * 0.5) < 0.25 ? -1.0 : 1.0, x = at.x * side;
  float show = step(0.0, turn) * smoothstep(0.03, 0.24, f) * (1.0 - smoothstep(0.51, 0.67, f)), clear = smoothstep(0.0, 0.65, show); show = smoothstep(0.5, 1.0, show);
  float d = 0.62 * x - 3.1 + 0.42 * sin(x * 1.25 + 0.9 + uTime * 0.03) - at.y - (f - 0.38) * 6.3 + (n1 - 0.5) * 1.8;
  // Its edge breaks into the same round specks as the machine's screen, lying out there on the fold.
  float sand = texture2D(uGrain, c.xy * 0.25).r - 0.5, fold = smoothstep(0.0, 1.0, d + sand * 0.8) * exp(-max(d - 0.7, 0.0) * 0.62) * smoothstep(-3.4, 1.6, x) * show;
  // Lime and plum never mix, or they make khaki. Plum goes down to nothing before lime comes up out of it.
  col *= mix(1.0, smoothstep(2.1 * rim, 2.9 * rim + 2.6, up), min(wash * 6.0, 1.0)) * (1.0 - clear * smoothstep(-3.4, -0.2, d)) * (1.0 - smoothstep(0.0, 0.045, blaze));
  float lime = 0.38 * leak * (1.0 - smoothstep(9.0, 12.0, uRead)) + 0.34 * fold * fold;
  lime = max(lime, 0.52 * blaze);
  return max(col, CANVAS * 0.3 * exp(-lime * 60.0)) + LIME * lime;
}`;

/** Fills only the pixels nothing else has covered: it draws last of the solids, at the very back. */
export function buildSky(cloud: THREE.Texture, grain: THREE.Texture): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 1, 3, -1, 1, -1, 3, 1], 3));
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    depthWrite: false, uniforms: { ...clocks, uCloud: { value: cloud }, uGrain: { value: grain } },
    vertexShader: `varying vec3 vRay; void main() {
      vec3 v = vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.0);
      vRay = transpose(mat3(viewMatrix)) * v; gl_Position = vec4(position.xy, 1.0, 1.0); }`,
    fragmentShader: `${GLSL}${SKY} uniform sampler2D uCloud; varying vec3 vRay;
      void main() { gl_FragColor = vec4(sky(cameraPosition, normalize(vRay), uCloud), 1.0); FINISH }`,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 5;
  return mesh;
}

const ACROSS = 7;                    // slices across a tile, so a break can wander on its way over

/** One glazed tile with chamfered edges, in slices. Its ends can be snapped off along a ragged line per instance. */
function tileGeometry(): THREE.BufferGeometry {
  const w = PITCH / 2 - 0.017, h = 0.86, d = 0.045, c = 0.02, p: number[] = [], n: number[] = [], glaze: number[] = [], idx: number[] = [];
  const quad = (v: number[][], nor: number[], g: number): void => { const i = p.length / 3; for (const q of v) { p.push(...q); n.push(...nor); glaze.push(g); } idx.push(i, i + 1, i + 2, i, i + 2, i + 3); };
  const S = Math.SQRT1_2, x0 = w - c, y0 = h - c, z0 = d - c, side = (s: number, a: number[][]): number[][] => (s > 0 ? a : a.reverse());
  for (let i = 0; i < ACROSS; i++) {
    const a = -x0 + (2 * x0 * i) / ACROSS, b = -x0 + (2 * x0 * (i + 1)) / ACROSS, wa = i ? a : -w, wb = i < ACROSS - 1 ? b : w;
    quad([[a, -y0, d], [b, -y0, d], [b, y0, d], [a, y0, d]], [0, 0, 1], 1);
    quad([[wb, -h, -d], [wa, -h, -d], [wa, h, -d], [wb, h, -d]], [0, 0, -1], 0);
    for (const s of [-1, 1]) {
      quad(side(s, [[a, s * y0, d], [b, s * y0, d], [wb, s * h, z0], [wa, s * h, z0]]), [0, s * S, S], 2);
      quad(side(s, [[wa, s * h, z0], [wb, s * h, z0], [wb, s * h, -d], [wa, s * h, -d]]), [0, s, 0], 0);
    }
  }
  for (const s of [-1, 1]) {
    quad(side(s, [[s * x0, -y0, d], [s * w, -h, z0], [s * w, h, z0], [s * x0, y0, d]]), [s * S, 0, S], 2);
    quad(side(s, [[s * w, -h, z0], [s * w, -h, -d], [s * w, h, -d], [s * w, h, z0]]), [s, 0, 0], 0.35);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('aGlaze', new THREE.Float32BufferAttribute(glaze, 1)); g.setIndex(idx);
  return g;
}

/** Where a drifting shard is snapped at each end, and how steeply. However the two breaks slope they stay this far apart, so it is always one solid piece. */
const SOLID = 0.45;
const snap = (rand: () => number): number[] => {
  const deep = rand() * 1.2, top = (rand() - 0.5) * 2.4, rise = rand() * 0.6, low = (rand() - 0.5) * 2;
  return [-Math.min(deep, 1.72 - rise - SOLID - (Math.abs(top) + Math.abs(low)) * (PITCH / 2)), top, rise, low];
};
const ADRIFT = 26, SPAN = 9.8, LANE = 1.9, AWAY = 23.3, TURN = 0.3, ASIDE = Math.tan(TURN);      // the camera, near enough: how far off it stands, its angle, and so how far left the middle of the screen is for every unit further back

/** Plain plum tiles: every one the wall lets go of, and a few that went long ago, thinning out as you climb and always clear of the stack. */
export function buildTiles(photo: THREE.Texture, cloud: THREE.Texture, grain: THREE.Texture, rand: () => number): THREE.Mesh {
  const home: number[] = [], size: number[] = [], spin: number[] = [], cut: number[] = [], misc: number[] = [];
  for (const t of LOOSE) {
    const low = t.photo ? t.low : t.low + 0.017, high = t.photo ? t.high : t.high - 0.017, tall = (high - low) / 1.72, y = (high + low) / 2, nod = 1 - rand() * 0.1, k = Math.sqrt(1 - nod * nod), a = rand() * 6.283;
    home.push(t.x, y, WALL_Z - 0.045); size.push(t.half / (PITCH / 2), tall); misc.push(1, t.go, t.id, t.photo ? 1 : 0);
    // Tops first, away from the player.
    spin.push(nod, k * Math.cos(a), k * Math.sin(a), -(0.9 + rand() * 2.4)); cut.push(0, 0, t.crack ? (t.crack - y) / tall + 0.86 : 0, t.crack ? t.slope / tall : 0);
  }
  for (let i = 0; i < ADRIFT; i++) {
    const u = (i + rand()) / ADRIFT, z = -4 - rand() * 13, side = i % 2 ? 1 : -1, seen = side * (LANE + ((i >> 1) % 2 + rand()) * 0.75), shard = rand() < 0.7, a = rand() * 6.283, h = rand() * 1.4 - 0.7, k = Math.sqrt(1 - h * h);
    // `seen` is where it should look to be, on the stack's own plane, near and far by turns so no two on one side cross. Worked back from there to where it has to stand.
    const x = (seen * (1 - (z * Math.cos(TURN)) / AWAY) + z * Math.sin(TURN)) / (Math.cos(TURN) + (seen * Math.sin(TURN)) / AWAY);
    home.push(x, EDGE + 1.4 + SPAN * u ** 1.35, z); size.push(1, 1); misc.push(shard ? 0.4 + rand() * 0.35 : 0.62 + rand() * 0.2, -1, rand(), 0);
    spin.push(k * Math.cos(a), k * Math.sin(a), h, (0.03 + rand() * 0.07) * side); cut.push(...(shard ? snap(rand) : [0, 0, 0, 0]));
  }
  const src = tileGeometry(), g = new THREE.InstancedBufferGeometry();
  for (const k of ['position', 'normal', 'aGlaze']) g.setAttribute(k, src.getAttribute(k));
  g.setIndex(src.index); g.instanceCount = misc.length / 4;
  const inst = (name: string, a: number[], n: number): void => { g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(a), n)); };
  inst('aHome', home, 3); inst('aSize', size, 2); inst('aSpin', spin, 4); inst('aCut', cut, 4); inst('aMisc', misc, 4);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...clocks, uCloud: { value: cloud }, uGrain: { value: grain }, uPhoto: { value: photo } },
    vertexShader: `${GLSL}
      attribute vec3 aHome; attribute vec2 aSize; attribute vec4 aSpin, aCut, aMisc; attribute float aGlaze;      // aMisc: scale, when it goes (-1 long gone), seed, whether it is one of the photo's
      varying vec3 vW, vN, vPhoto, vCell; varying float vGlaze, vEdge, vSeed, vHome, vGleam; varying vec2 vFace;
      // How a break wanders. The clay behind the glaze breaks a little higher.
      float rag(float x, float s) { float a = hash1(floor(x * 31.0 + 0.5) + s * 57.0) - 0.5; return a * 0.034 + 0.026 * sin(x * 8.0 + s * 40.0); }
      vec3 turn(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
      void main() {
        float go = aMisc.y, age = go < 0.0 ? 1.0 : uGone - go, id = aMisc.z;
        vHome = go < 0.0 ? 0.0 : clamp(1.0 - age * 2.5, 0.0, 1.0);
        // Until it goes, the photo itself is what you see there. Two seconds later it is down behind what is left of the wall.
        if (go >= 0.0 && (age > 2.0 || (aMisc.w > 0.5 && age <= 0.0))) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        vec3 p = position, n = normal, at = aHome;
        float back = p.z < 0.0 ? 0.014 + 0.034 * hash1(floor(p.x * 31.0 + 0.5) + id * 91.0) : 0.0;
        float topY = 0.86 + (aCut.x < 0.0 ? aCut.x + aCut.y * p.x + rag(p.x, id + 0.37) + back : 0.0), lowY = -0.86 + (aCut.z > 0.0 ? aCut.z + aCut.w * p.x + rag(p.x, id) + back : 0.0);
        p.y = p.y > 0.0 ? min(p.y, topY) : max(p.y, lowY);
        vCell = vec3(heatAt(go, aHome.y + p.y * aSize.y) * vHome, p.x / ${(PITCH / 2).toFixed(4)}, p.y / 0.86);
        p.xy *= aSize; vFace = p.xy;
        vPhoto = vec3((aHome.x + p.x - ${WALL_LEFT.toFixed(4)}) / ${(WALL_RIGHT - WALL_LEFT).toFixed(4)}, min(0.9965, (aHome.y + p.y - FLOOR_Y) / ${(BASE.height + PHOTO_TOP).toFixed(4)}), aMisc.w);
        float a;
        if (go < 0.0) { a = id * 6.0 + aSpin.w * uTime; at.xy += vec2(sin(uTime * 0.21 + id * 40.0), cos(uTime * 0.27 + id * 60.0)) * 0.08; }
        else {
          // It hangs for a breath, tips back, and drops away behind the wall.
          float s = hash1(id * 91.0), q = hash1(id * 37.0); age = max(age, 0.0);
          at += vec3(aHome.x * 0.22 + (s - 0.5) * 1.2, 0.8 + 1.5 * q, -2.6 - 2.6 * s) * age; at.y -= 6.2 * age * age;
          a = aSpin.w * age;
        }
        p = turn(p * aMisc.x, aSpin.xyz, a) + at; n = turn(n, aSpin.xyz, a);
        vW = p; vN = n; vGlaze = min(aGlaze, 1.0); vEdge = max(aGlaze - 1.0, 0.0); vSeed = id; vGleam = go < 0.0 ? 0.25 : 1.0;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `${GLSL}${SKY}
      uniform sampler2D uCloud, uPhoto; varying vec3 vW, vN, vPhoto, vCell; varying float vGlaze, vEdge, vSeed, vHome, vGleam; varying vec2 vFace;
      void main() {
        vec3 v = normalize(vW - cameraPosition), facet = normalize(cross(dFdx(vW), dFdy(vW))), n = vGlaze > 0.01 ? normalize(vN) : facet;
        vec2 cloud = texture2D(uCloud, vFace * vec2(0.4, 0.17) + vSeed).rg;
        vec3 r = reflect(v, normalize(n + vec3(cloud - 0.5, 0.0) * 0.16 * vGlaze + vec3(vFace.x * 0.3, vFace.y * 0.09, 0.0)));
        // Glaze is the photo's own where the tile is one of the photo's, and otherwise the same plum, going down to the right as the photo does.
        vec3 plain = vec3(0.0142, 0.0068, 0.0091) * fade(vW.x) * (0.75 + 0.5 * cloud.r) * (1.0 - 0.3 * smoothstep(0.17, 0.23, abs(vFace.x)));
        vec3 glaze = vPhoto.z > 0.5 ? texture2D(uPhoto, vPhoto.xy).rgb : plain, clay = vec3(0.040, 0.026, 0.031) * (0.6 + 0.6 * cloud.r);
        vec3 col = mix(CARD * 1.3, glaze * 1.3, vGlaze) * (0.35 + 1.45 * max(dot(n, KEY), 0.0));
        col += vGlaze * (0.5 + cloud.g) * vGleam * (vec3(0.17, 0.124, 0.150) * smoothstep(0.88, 1.0, dot(r, KEY)) + PLUM * 0.12 * max(r.y + 0.3, 0.0));
        // Lime comes up from behind the wall and finds undersides, then edges. What it lights gives up its plum.
        float leak = exp(-max(vW.y - EDGE, 0.0) * 0.5) * smoothstep(0.0, 1.4, WALL_Z - vW.z), lit = max(-n.y * 0.75 - n.z * 0.45, 0.0) * leak;
        float graze = pow(1.0 - abs(dot(v, n)), 3.0), rake = max(dot(n, RIM), 0.0) * smoothstep(-0.9, 0.9, vFace.y + vFace.x * 2.0);
        float lime = 0.9 * lit * lit + 0.75 * rake * rake * max(vEdge, (1.0 - vGlaze) * 0.35) + 0.35 * graze * rake;
        col = col * (1.0 - smoothstep(0.0, 0.05, lime)) + LIME * lime;
        // Still on the wall, it is one more tile of the photo, in the same light.
        vec3 near = mix(clay, glaze, vGlaze) * wallLight(poolAt(vW.xy) * (n.z > 0.5 ? 1.0 : max(dot(n, KEY), 0.0) * 1.8)) + vGlaze * glint(vW, (vec2(fract(vSeed * 7.0), fract(vSeed * 13.0)) - 0.5) * vec2(0.07, 0.05) + (cloud - 0.5) * vec2(0.05, 0.03) + vec2(vFace.x * 0.09, 0.0));
        col = seam(mix(col, near, vHome), vCell);
        // Further off it fades into the sky behind it, and where that is lime its own plum goes first.
        vec3 air = sky(cameraPosition, v, uCloud); float haze = 1.0 - exp(min(vW.z + 2.4, 0.0) * 0.115);
        gl_FragColor = vec4(mix(col * (1.0 - smoothstep(0.0, 0.22, haze) * smoothstep(0.02, 0.16, air.g)), air, haze), 1.0);
        FINISH
      }`,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 3;
  return mesh;
}

/** Dust in the bathroom, then sparks in the dark, then far off the glow of other screens. All of it behind the stack. One draw. */
export function buildMotes(rand: () => number): THREE.Points {
  const DUST = 50, SPARKS = 120, LIGHTS = 420, p: number[] = [], k: number[] = [], lights: number[][] = [];
  for (let i = 0; i < DUST + SPARKS; i++) {
    const z = i < DUST ? WALL_Z + 0.1 + rand() * 0.6 : -2.5 - rand() * 17;
    p.push(z * ASIDE + (rand() * 2 - 1) * (3.2 - z * 0.22), rand(), z); k.push(0, 0.016 + Math.pow(rand(), 3) * 0.08, rand(), rand());
  }
  for (let i = 0; i < LIGHTS; i++) {
    // Two that go by at much the same speed never touch, or they read as one broken shape.
    let near = 0, x = 0, y = 0, size = 0, pace = 0;
    for (let go = 0; go < 24; go++) {
      near = rand(); x = -27 * ASIDE + (rand() * 2 - 1) * 8.5; y = rand(); size = 0.085 + near ** 5 * 0.22; pace = 0.10 + near * 0.35;
      if (!lights.some(([a, b, s, v]) => Math.abs(pace - v) < 0.12 && Math.abs(x - a) < (size + s) * 1.6 && Math.abs(((y - b + 1.5) % 1) - 0.5) * 40 < (size + s) * 1.6)) break;
    }
    lights.push([x, y, size, pace]); p.push(x, y, -27); k.push(1, size, (i + rand()) / LIGHTS, pace);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aKind', new THREE.Float32BufferAttribute(k, 4));
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, premultipliedAlpha: true, depthWrite: false, uniforms: { ...clocks, uPx: { value: 1 } },
    vertexShader: `${GLSL} attribute vec4 aKind; uniform float uPx; varying vec4 vKind; varying float vA;
      void main() {
        vec3 p = position; float light = aKind.x, H = 20.0 - p.z * 0.75, eye = cameraPosition.y - 2.5;
        // Distant lights trail the camera, so they go by at a fraction of the climb.
        float y = p.y * H + eye * (1.0 - aKind.w) * light + uTime * (1.0 - light) * (0.06 + 0.12 * aKind.z);
        p.y = eye + (fract((y - eye) / H + 0.5) - 0.5) * H;
        p.x += (1.0 - light) * 0.35 * sin(uTime * (0.12 + 0.2 * aKind.w) + aKind.z * 6.28);
        vec4 m = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * m;
        float size = aKind.y * uPx * projectionMatrix[1][1] / -m.z, twinkle = 0.55 + 0.45 * sin(uTime * (0.4 + aKind.w) + aKind.z * 40.0);
        vKind = aKind;
        if (light > 0.5) {
          // They come out one by one on the way up, thickest far below, like a city from a roof. Then, coming up to two metres, they climb both
          // sides of the screen until the player is in among them. Never behind the number, beside the piece in the hand, where a light looks
          // like dirt or a prize, or in among the ruler's figures or the lean meter, whose blocks are the same shape.
          vec2 q = gl_Position.xy / gl_Position.w, m = abs(q - vec2(0.96, -0.16)) - vec2(0.14, 0.38);
          float among = smoothstep(17.5, 21.5, uRead), roof = 0.40 + 0.26 * among * smoothstep(0.44, 0.60, q.x);
          float few = mix(1.0, mix(0.16, 0.85, among), smoothstep(-0.75, 0.35, q.y - 1.1 * among * among)) - hash1(aKind.z * 91.0);
          float when = 9.4 + 4.2 * aKind.z, clear = smoothstep(0.0, 0.06, few) * (1.0 - smoothstep(roof, roof + 0.12, q.y)) * smoothstep(0.42, 0.56, abs(q.x) + step(q.y, 0.0)) * smoothstep(0.0, 0.06, max(m.x, m.y)) * smoothstep(-0.84, -0.78, q.x);
          gl_PointSize = max(size * 3.4, 4.0); vA = smoothstep(when, when + 1.2, uRead) * clear * (0.88 + 0.12 * twinkle);
        } else {
          gl_PointSize = max(size, 2.5);
          float spark = smoothstep(EDGE, EDGE + 3.0, p.y) * uAlt * mix(0.45, 1.0, smoothstep(5.0, 7.0, uRead)), dust = 0.08 * step(WALL_Z, p.z) * step(0.03, aKind.y) * smoothstep(0.3, 1.6, p.y) * (1.0 - uAlt);
          vA = (0.75 * spark + dust) * twinkle * clamp(1.35 - aKind.y * 11.0, 0.30, 1.0) * min(1.0, size / 2.5);
        }
        if (vA < 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: `${GLSL} varying vec4 vKind; varying float vA;
      void main() {
        vec2 q = gl_PointCoord * 2.0 - 1.0; vec3 c; float solid;      // how much of what is behind it a speck hides: lime laid over plum turns yellow
        if (vKind.x > 0.5) {
          // A lit screen a long way off: the same portrait rectangle, melted by distance, at half the light of the number.
          float d = sdBox(q * 1.7, vec2(0.28, 0.50), 0.08), body = 1.0 - smoothstep(-0.12, 0.10, d);
          solid = body; c = LIME * (body * (0.19 + 0.19 * smoothstep(0.55, -0.35, -q.y + q.x)) + 0.05 * exp(-max(d, 0.0) * 4.5) * (1.0 - smoothstep(0.5, 1.0, length(q))));
        } else { float r = dot(q, q); solid = exp(-r * 3.2) * (1.0 - smoothstep(0.7, 1.0, r)); c = mix(vec3(0.85, 0.72, 0.80), LIME, uAlt) * solid * 0.8; }
        gl_FragColor = vec4(c * vA, solid * vA);
        #include <colorspace_fragment>
      }`,
  }));
  points.frustumCulled = false; points.renderOrder = 8; points.layers.set(FRONT);       // not in the little window onto the foundation, where dust is as big as a tampon
  const size = new THREE.Vector2();
  points.onBeforeRender = (r) => { ((points.material as THREE.ShaderMaterial).uniforms.uPx as THREE.IUniform<number>).value = r.getDrawingBufferSize(size).y * 0.5; };
  return points;
}
