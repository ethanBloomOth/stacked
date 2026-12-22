import * as THREE from 'three';
import { clocks, GLSL, WALL_TOP, WALL_Z } from './shared';
import { COLUMNS, PITCH } from './bathroom';

const SKY = /* glsl */`
/* What you see where there is nothing: open plum dark, lit from below by whatever is behind that wall. */
vec3 sky(vec3 eye, vec3 rd, sampler2D cloud, float grain) {
  vec3 a = eye + rd * ((WALL_Z - 1.6 - eye.z) / rd.z), b = eye + rd * ((-9.0 - eye.z) / rd.z), c = eye + rd * ((-26.0 - eye.z) / rd.z);
  float up = max(a.y - WALL_TOP - 0.4, 0.0), drift = uTime * 0.006;
  float n1 = texture2D(cloud, b.xy * vec2(0.034, 0.052) + vec2(drift, -drift * 0.6)).r;
  float n2 = texture2D(cloud, c.xy * vec2(0.017, 0.027) + vec2(-drift * 0.5, 0.31)).g;
  vec3 col = mix(CANVAS, CARD, smoothstep(0.25, 0.95, n2 * 0.6 + n1 * 0.55));
  col += PLUM * 0.34 * smoothstep(0.46, 0.92, n1) * (0.5 + 0.5 * n2);
  col += PLUM * 0.42 * exp(-up * 0.22) * (0.5 + 0.5 * n1);
  // Light leaking over the wall, broken into shafts by whatever is left standing.
  float shaft = texture2D(cloud, vec2(a.x * 0.105 - up * 0.014 + drift, 0.17)).r;
  shaft = smoothstep(0.38, 0.72, shaft + 0.08 * sin(a.x * 3.1 + uTime * 0.13) * exp(-up * 0.5));
  float wide = exp(-pow((a.x + 0.4) * 0.30, 2.0));
  float g = (exp(-up * 1.7) * 0.85 + exp(-up * 0.42) * 0.40 * shaft) * (0.3 + 0.7 * wide) * dawn();
  // Lime over plum goes khaki if you only add it, so the plum steps back as the lime comes up.
  col *= 1.0 - 0.9 * smoothstep(0.0, 0.42, g);
  col += LIME * 0.80 * g * g * smoothstep(0.0, 0.5, g);
  // Far off, other lights. They never quite arrive.
  float far1 = smoothstep(0.60, 0.95, texture2D(cloud, c.xy * vec2(0.011, 0.016) + vec2(0.4, drift * 0.3)).r);
  col += LIME * 0.06 * far1 * far1 * uAlt * (0.4 + 0.6 * n1);
  // Higher still, the sky itself starts to look like the picture on the machine.
  float v = folds(c.xy * vec2(0.075, 0.072) + 0.9, uTime * 0.05), sand = grain * (hash2(floor(gl_FragCoord.xy * 0.5)).x - 0.5);
  float rise = smoothstep(WALL_TOP + 1.0, WALL_TOP + 14.0, uTop);
  vec3 far = mix(CANVAS, CARD * 1.6, smoothstep(0.05, 0.42, v)) + PLUM * 0.16 * n1;
  // Kept low behind the height readout, which has to stay the brightest lime up there.
  float head = eye.y - rd.y * eye.z / rd.z - uTop;
  float dim = 1.0 - 0.75 * smoothstep(1.4, 4.2, head);
  far = mix(far, mix(LIME_DEEP, LIME * 0.3, 0.5) * 0.45 * dim, smoothstep(0.42, 0.64, v + sand * 0.16));
  far = mix(far, LIME * 0.36 * dim, smoothstep(0.52, 0.92, v + sand * 0.24));
  return mix(col, far, rise * 0.92);
}`;

/** Fills only the pixels nothing else has covered: it draws last of the solids, at the very back. */
export function buildSky(cloud: THREE.Texture): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 1, 3, -1, 1, -1, 3, 1], 3));
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    depthWrite: false, uniforms: { ...clocks, uCloud: { value: cloud } },
    vertexShader: `varying vec3 vRay; void main() {
      vec3 v = vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.0);
      vRay = transpose(mat3(viewMatrix)) * v; gl_Position = vec4(position.xy, 1.0, 1.0); }`,
    fragmentShader: `${GLSL}${SKY} uniform sampler2D uCloud; varying vec3 vRay;
      void main() { gl_FragColor = vec4(sky(cameraPosition, normalize(vRay), uCloud, 1.0), 1.0); FINISH }`,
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

const HELD = 1e6;                    // a release time that never comes
const FIELD = 72, CHUNKS = 7, SPREAD = 26;

/** Plain plum tiles: a last course snapped off along the top of the wall, the pieces about to go, and the ones that have already gone. */
export class Tiles {
  readonly mesh: THREE.Mesh;
  private release: THREE.InstancedBufferAttribute;
  private at: number[] = [];         // the stack height at which each clinging piece lets go

  constructor(cloud: THREE.Texture, rand: () => number) {
    const home: number[] = [], rest: number[] = [], spin: number[] = [], cut: number[] = [], misc: number[] = [], rel: number[] = [], local: number[] = [];
    const axis = (): number[] => { const a = rand() * 6.283, z = rand() * 1.4 - 0.7, k = Math.sqrt(1 - z * z); return [k * Math.cos(a), k * Math.sin(a), z, (0.05 + rand() * 0.14) * (rand() < 0.5 ? -1 : 1)]; };
    const add = (h: number[], r: number[], c: number[], scale: number, wrap: number, when: number, turn = axis(), id = rand(), at = [0, 0], wide = 1): void => {
      home.push(...h); rest.push(...r); cut.push(...c); rel.push(when); spin.push(...turn); misc.push(scale, wrap, id, wide); local.push(...at);
    };
    // Each column keeps a stub. Where more of the same tile is still up there it hangs on above the crack, and its broken foot fits that stub.
    for (const c of COLUMNS) {
      const at = [c.x, WALL_TOP + 0.868, WALL_Z - 0.045], wide = c.half / (PITCH / 2), crack = c.top - 1.728;
      add(at, at, [crack, c.slope, 0, 0], 1, 0, HELD, [0, 1, 0, 0], c.id, [0, 0], wide); this.at.push(Infinity);
      if (!c.loose) continue;
      const far = rand();                 // the deeper it drifts the higher it goes, so it is over the brick before it is behind it
      add(at, [c.x + (rand() - 0.5) * 5, WALL_TOP + 2.6 + far * 6, WALL_Z - 1.5 - far * 5], [Math.min(0, c.loose - 1.728), c.loose < 1.728 ? (rand() - 0.5) * 0.8 : 0, 1.732 + crack, c.slope], 1, 0, HELD, axis(), c.id, [0, 0], wide);
      this.at.push(rand() < 0.2 ? -1 : 1.6 + rand() * 3.6);
    }
    for (let i = 0; i < FIELD; i++) {
      const z = i < 16 ? WALL_Z - 1.6 - rand() * 3 : -5 - rand() * 19, p = [(rand() * 2 - 1) * (3.4 - z * 0.3), rand() * SPREAD, z], shard = rand() < 0.62;
      add(p, p, shard ? [-rand() * 1.2, (rand() - 0.5) * 2.4, rand() * 0.6, (rand() - 0.5) * 2] : [0, 0, 0, 0], shard ? 0.45 + rand() * 0.4 : 0.8 + rand() * 0.3, 1, -1000);
    }
    // Whole pieces of wall, still grouted together, a long way back.
    for (let i = 0; i < CHUNKS; i++) {
      const z = -7 - (i / CHUNKS) * 15, side = i % 2 ? 1 : -1, p = [side * (1.6 + rand() * (1.6 - z * 0.2)), ((i + rand() * 0.6) / CHUNKS) * SPREAD, z], turn = axis(), id = rand() * 0.35, cols = 3 + Math.floor(rand() * 3), rows = 2 + Math.floor(rand() * 2);
      turn[3]! *= 0.35;
      for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) if (rand() > 0.22) {
        const top = r === rows - 1 && rand() < 0.5 ? -rand() * 0.9 : 0;
        add(p, p, [top, top ? (rand() - 0.5) * 2 : 0, 0, 0], 1, 1, -1000, turn, id, [(c - cols / 2 + 0.5) * PITCH, (r - rows / 2 + 0.5) * 1.75]);
      }
    }
    const src = tileGeometry(), g = new THREE.InstancedBufferGeometry();
    for (const k of ['position', 'normal', 'aGlaze']) g.setAttribute(k, src.getAttribute(k));
    g.setIndex(src.index); g.instanceCount = rel.length;
    const inst = (name: string, a: number[], n: number): THREE.InstancedBufferAttribute => { const b = new THREE.InstancedBufferAttribute(new Float32Array(a), n); g.setAttribute(name, b); return b; };
    inst('aHome', home, 3); inst('aRest', rest, 3); inst('aSpin', spin, 4); inst('aCut', cut, 4); inst('aMisc', misc, 4); inst('aLocal', local, 2);
    this.release = inst('aRelease', rel, 1);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...clocks, uCloud: { value: cloud } },
      vertexShader: `${GLSL}
        attribute vec3 aHome, aRest; attribute vec4 aSpin, aCut, aMisc; attribute float aGlaze, aRelease; attribute vec2 aLocal;
        varying vec3 vW, vN; varying float vGlaze, vEdge, vSeed, vHome; varying vec2 vFace;
        // How a break wanders. The same seed gives the same line, so a piece fits the stub it came off. The clay behind the glaze breaks a little higher.
        float rag(float x, float s) { float a = hash1(floor(x * 31.0 + 0.5) + s * 57.0) - 0.5; return a * 0.034 + 0.026 * sin(x * 8.0 + s * 40.0); }
        vec3 turn(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
        void main() {
          vec3 p = position, n = normal;
          // Snap the ends off.
          float back = p.z < 0.0 ? 0.014 + 0.034 * hash1(floor(p.x * 31.0 + 0.5) + aMisc.z * 91.0) : 0.0, low = aMisc.z, high = low + (aCut.z > 0.0 ? 0.37 : 0.0);
          float topY = 0.86 + (aCut.x < 0.0 ? aCut.x + aCut.y * p.x + rag(p.x, high) + back : 0.0), lowY = -0.86 + (aCut.z > 0.0 ? aCut.z + aCut.w * p.x + rag(p.x, low) + back : 0.0);
          p.y = p.y > 0.0 ? min(p.y, topY) : max(p.y, lowY);
          p.x *= aMisc.w;
          vFace = p.xy;
          float age = max(uTime - aRelease, 0.0), go = 1.0 - exp(-age * 0.16), ease = go * go;
          vec3 at = mix(aHome, aRest, ease); float scale = aMisc.x;
          if (aMisc.y > 0.5) {
            float eye = cameraPosition.y - 2.5, y = aHome.y + uTime * 0.05 * (0.4 + aMisc.z);
            y = eye + (fract((y - eye) / ${SPREAD.toFixed(1)} + 0.5) - 0.5) * ${SPREAD.toFixed(1)};
            float clear = y - WALL_TOP - (aHome.z > -5.0 ? 1.4 : 0.4), thin = mix(1.0, 0.42, smoothstep(4.0, 16.0, y - WALL_TOP));
            scale *= smoothstep(0.0, 1.6, clear) * smoothstep(aMisc.z - 0.05, aMisc.z + 0.05, thin);
            at.y = y;
          }
          // Off the wall towards you first, then up and away.
          at.z += 3.2 * go * (1.0 - go) * (1.0 - aMisc.y);
          at += ease * vec3(sin(uTime * 0.21 + aMisc.z * 40.0), cos(uTime * 0.27 + aMisc.z * 60.0), 0.0) * 0.12;
          float a = ease * (aMisc.z * 6.0 + aSpin.w * uTime) + (1.0 - exp(-age * 1.6)) * 0.06;
          p = turn((p + vec3(aLocal, 0.0)) * scale, aSpin.xyz, a) + at; n = turn(n, aSpin.xyz, a);
          vW = p; vN = n; vGlaze = min(aGlaze, 1.0); vEdge = max(aGlaze - 1.0, 0.0); vSeed = aMisc.z; vHome = (1.0 - aMisc.y) * max(0.0, 1.0 - age * 0.5);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `${GLSL}${SKY}
        uniform sampler2D uCloud; varying vec3 vW, vN; varying float vGlaze, vEdge, vSeed, vHome; varying vec2 vFace;
        void main() {
          vec3 v = normalize(vW - cameraPosition), facet = normalize(cross(dFdx(vW), dFdy(vW))), n = vGlaze > 0.01 ? normalize(vN) : facet;
          vec2 cloud = texture2D(uCloud, vFace * vec2(0.4, 0.17) + vSeed).rg;
          vec3 r = reflect(v, normalize(n + vec3(cloud - 0.5, 0.0) * 0.16 * vGlaze + vec3(vFace.x * 0.3, vFace.y * 0.09, 0.0)));
          float shiny = vGlaze * (0.5 + cloud.g), pool = mix(poolAt(vW.xy), 0.55, smoothstep(0.0, 3.0, vW.y - WALL_TOP));
          vec3 base = mix(CARD * 1.3, vec3(0.0190, 0.0092, 0.0132) * (0.6 + 0.8 * cloud.r), vGlaze);
          vec3 col = base * (0.35 + 2.6 * max(dot(n, KEY), 0.0) * pool);
          // Still on the wall, it is one more of the photo's tiles: the same plum, going down to the right as the photo does, in the same light.
          vec3 near = mix(vec3(0.040, 0.026, 0.031) * (0.6 + 0.6 * cloud.r), vec3(0.0142, 0.0068, 0.0091) * fade(vW.x) * (0.75 + 0.5 * cloud.r) * (1.0 - 0.3 * smoothstep(0.17, 0.23, abs(vFace.x))), vGlaze);
          near = near * wallLight(poolAt(vW.xy) * (n.z > 0.5 ? 1.0 : max(dot(n, KEY), 0.0) * 1.8)) + vGlaze * glint(vW, (vec2(fract(vSeed * 7.0), fract(vSeed * 13.0)) - 0.5) * vec2(0.07, 0.05) + (cloud - 0.5) * vec2(0.05, 0.03) + vec2(vFace.x * 0.09, 0.0));
          col += shiny * dawn() * (vec3(0.24, 0.175, 0.212) * smoothstep(0.88, 1.0, dot(r, KEY)) + PLUM * 0.12 * max(r.y + 0.3, 0.0));
          // The leak lights undersides near the wall; the rim finds an edge anywhere.
          float leak = exp(-max(vW.y - WALL_TOP, 0.0) * 0.5) * smoothstep(0.0, 1.4, WALL_Z - vW.z) * dawn();
          float lit = max(-n.y * 0.75 - n.z * 0.45, 0.0) * leak;
          col = col * (1.0 - 0.7 * smoothstep(0.0, 0.3, lit)) + LIME * 0.9 * lit * lit;
          float graze = pow(1.0 - abs(dot(v, n)), 3.0), rake = max(dot(n, RIM), 0.0) * smoothstep(-0.9, 0.9, vFace.y + vFace.x * 2.0);
          col += LIME * (0.75 * rake * rake * max(vEdge, (1.0 - vGlaze) * 0.35) + 0.35 * graze * rake) * dawn();
          col = mix(col, near, smoothstep(0.0, 1.0, vHome));
          float fog = 1.0 - exp(min(vW.z + 2.4, 0.0) * 0.115);
          gl_FragColor = vec4(mix(col, sky(cameraPosition, v, uCloud, 0.0) * 1.15, fog), 1.0);
          FINISH
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
    this.reset();
  }
  /** Lets go of tiles as the stack comes up to meet them. */
  update(topY: number): void {
    const a = this.release.array as Float32Array;
    for (let i = 0; i < this.at.length; i++) if (a[i] === HELD && topY > this.at[i]!) { a[i] = clocks.uTime.value; this.release.needsUpdate = true; }
  }
  reset(): void {
    const a = this.release.array as Float32Array;
    for (let i = 0; i < this.at.length; i++) a[i] = this.at[i]! < 0 ? -40 : HELD;
    this.release.needsUpdate = true;
  }
}

/** Dust in the light, then sparks in the dark, then far away the glow of other screens. One draw for all of it. */
export function buildMotes(rand: () => number): THREE.Points {
  const N = 210, LIGHTS = 90, p: number[] = [], k: number[] = [];
  for (let i = 0; i < N; i++) {
    const z = i < 70 ? rand() * 6 - 1 : -2 - rand() * 18;
    p.push((rand() * 2 - 1) * (3.2 - z * 0.22), rand(), z); k.push(0, 0.016 + Math.pow(rand(), 3) * 0.10, rand(), rand());
  }
  for (let i = 0; i < LIGHTS; i++) {
    const near = rand();
    p.push((rand() * 2 - 1) * 9.5, rand(), -27); k.push(1, 0.09 + near * near * near * 0.42, rand(), 0.10 + near * 0.35);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aKind', new THREE.Float32BufferAttribute(k, 4));
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...clocks, uPx: { value: 1 } },
    vertexShader: `${GLSL} attribute vec4 aKind; uniform float uPx; varying vec4 vKind; varying float vA;
      void main() {
        vec3 p = position; float light = aKind.x, H = 20.0 - p.z * 0.75, eye = cameraPosition.y - 2.5;
        // Distant lights trail the camera, so they drift past at a fraction of the climb.
        float speed = light > 0.5 ? 1.0 - aKind.w : 0.0;
        float y = p.y * H + eye * speed + uTime * (light > 0.5 ? 0.0 : 0.06 + 0.12 * aKind.z);
        p.y = eye + (fract((y - eye) / H + 0.5) - 0.5) * H;
        p.x += (1.0 - light) * 0.35 * sin(uTime * (0.12 + 0.2 * aKind.w) + aKind.z * 6.28);
        vec4 m = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * m;
        float size = aKind.y * uPx * projectionMatrix[1][1] / -m.z;
        float arrive = smoothstep(aKind.z * 14.0, aKind.z * 14.0 + 4.0, uTop - WALL_TOP + 0.5);
        gl_PointSize = light > 0.5 ? arrive * max(size * 3.4, 6.0) : max(size, 2.5);
        float above = smoothstep(WALL_TOP - 1.0, WALL_TOP + 2.5, p.y), twinkle = 0.55 + 0.45 * sin(uTime * (0.4 + aKind.w) + aKind.z * 40.0);
        float soft = clamp(1.35 - aKind.y * 11.0, 0.30, 1.0);
        vA = light > 0.5 ? 0.88 + 0.12 * twinkle
          : mix(0.08 * step(-1.2, p.z) * step(0.03, aKind.y) * smoothstep(0.3, 1.6, p.y), 0.75, above) * twinkle * soft * min(1.0, size / 2.5);
        vKind = aKind;
      }`,
    fragmentShader: `${GLSL} varying vec4 vKind; varying float vA;
      void main() {
        vec2 q = gl_PointCoord * 2.0 - 1.0; vec3 c;
        if (vKind.x > 0.5) {
          // A lit screen a long way off: the same portrait rectangle, melted by distance.
          float d = sdBox(q * 1.7, vec2(0.28, 0.50), 0.08), body = 1.0 - smoothstep(-0.12, 0.10, d);
          c = LIME * (body * (0.30 + 0.45 * smoothstep(0.55, -0.35, -q.y + q.x)) + 0.12 * exp(-max(d, 0.0) * 4.5) * (1.0 - smoothstep(0.5, 1.0, length(q))));
        } else { float r = dot(q, q); c = mix(vec3(0.85, 0.72, 0.80), LIME, 0.35 + 0.65 * uAlt) * exp(-r * 3.2) * (1.0 - smoothstep(0.7, 1.0, r)) * 0.8; }
        gl_FragColor = vec4(c * vA, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  points.frustumCulled = false; points.renderOrder = 8;
  const size = new THREE.Vector2();
  points.onBeforeRender = (r) => { ((points.material as THREE.ShaderMaterial).uniforms.uPx as THREE.IUniform<number>).value = r.getDrawingBufferSize(size).y * 0.5; };
  return points;
}
