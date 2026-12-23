import * as THREE from 'three';
import { BASE } from '../../sim/params';
import { clocks, FLOOR_Y, GLSL, SCREEN, TOP_SHADOW } from './shared';

type Finish = { color: number; rough: number; glow?: number };
const STEEL: Finish = { color: 0x3d3b40, rough: 0.5 };
const GAP: Finish = { color: 0x0a080a, rough: 0.9 };
const GLOSS: Finish = { color: 0x111012, rough: 0.16 };
const LIP: Finish = { color: 0xffffff, rough: 0.2, glow: 1 };

const W = BASE.halfWidth, D = BASE.halfDepth, FOOT = FLOOR_Y + 0.05;
const HOLE = { x: 0, y: -2.12, halfW: 1.07, halfH: 1.86, r: 0.045 }, FLAP = { x: -0.76, y: -4.42, halfW: 0.35, halfH: 0.29, r: 0.03 };
type Rect = { x: number; y: number; halfW: number; halfH: number; r: number };
const BODY: Rect = { x: 0, y: FOOT / 2, halfW: W, halfH: -FOOT / 2, r: 0.12 };
/** One loop of a loft: depth, how far it is pulled in, and how far its normal leans to the front (1) or side (0). */
type Loop = [z: number, inset: number, lean: number];

class Lofter {
  private p: number[] = []; private n: number[] = []; private c: number[] = []; private s: number[] = []; private index: number[] = [];
  private tint = new THREE.Color();

  private vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, f: Finish): number {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.tint.set(f.color); this.c.push(this.tint.r, this.tint.g, this.tint.b); this.s.push(f.rough, f.glow ?? 0);
    return this.p.length / 3 - 1;
  }
  /** A rounded rectangle, counter-clockwise from the right: position and outward direction per point. */
  static outline(r: Rect, inset: number, seg: number): number[][] {
    const out: number[][] = [], rad = Math.max(0.001, r.r - inset), w = r.halfW - inset - rad, h = r.halfH - inset - rad;
    for (let q = 0; q < 4; q++) for (let i = 0; i <= seg; i++) {
      const a = (q + i / seg) * Math.PI / 2, cx = q === 0 || q === 3 ? w : -w, cy = q < 2 ? h : -h;
      out.push([r.x + cx + Math.cos(a) * rad, r.y + cy + Math.sin(a) * rad, Math.cos(a), Math.sin(a)]);
    }
    return out;
  }
  /** Skins a run of loops, front to back. `inward` flips it to line a recess. */
  loft(r: Rect, loops: Loop[], f: Finish, inward = false, seg = 6): this {
    const rows = loops.map(([z, inset, lean]) => Lofter.outline(r, inset, seg).map(([x, y, dx, dy]) => {
      const k = Math.cos(lean * Math.PI / 2) * (inward ? -1 : 1);
      return this.vertex(x!, y!, z, dx! * k, dy! * k, Math.sin(lean * Math.PI / 2), f);
    }));
    for (let j = 1; j < rows.length; j++) for (let i = 0, m = rows[0]!.length; i < m; i++) {
      const a = rows[j - 1]![i]!, b = rows[j - 1]![(i + 1) % m]!, c = rows[j]![(i + 1) % m]!, d = rows[j]![i]!;
      if (inward) this.index.push(a, b, c, a, c, d); else this.index.push(a, c, b, a, d, c);
    }
    return this;
  }
  /** A flat front face, with holes cut out of it. */
  face(r: Rect, inset: number, z: number, f: Finish, holes: Rect[] = [], seg = 6): this {
    const outer = Lofter.outline(r, inset, seg), cuts = holes.map((h) => Lofter.outline(h, 0, seg).reverse());
    const v2 = (a: number[][]): THREE.Vector2[] => a.map(([x, y]) => new THREE.Vector2(x, y));
    const at = [...outer, ...cuts.flat()].map(([x, y]) => this.vertex(x!, y!, z, 0, 0, 1, f));
    for (const t of THREE.ShapeUtils.triangulateShape(v2(outer), cuts.map(v2))) this.index.push(at[t[0]!]!, at[t[1]!]!, at[t[2]!]!);
    return this;
  }
  /** A raised plate with a soft edge. */
  plate(r: Rect, back: number, front: number, bevel: number, f: Finish, face = f, seg = 3): this {
    return this.loft(r, [[front, bevel, 1], [front - bevel * 0.3, bevel * 0.3, 0.5], [front - bevel, 0, 0], [back, 0, 0]], f, false, seg).face(r, bevel, front, face, [], seg);
  }
  add(g: THREE.BufferGeometry, f: Finish): this {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), at: number[] = [];
    for (let i = 0; i < p.count; i++) at.push(this.vertex(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), f));
    for (let i = 0; i < g.index!.count; i++) this.index.push(at[g.index!.getX(i)]!);
    return this;
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aSurface', new THREE.Float32BufferAttribute(this.s, 2));
    g.setIndex(this.index);
    return g;
  }
}

function cabinet(): THREE.BufferGeometry {
  const B = 0.045, seam = D - 0.27, L = new Lofter();
  const bevel: Loop[] = [0, 0.25, 0.5, 0.75, 1].map((k) => [D - B * (1 - Math.cos(k * Math.PI / 2)), B * (1 - Math.sin(k * Math.PI / 2)), 1 - k]);
  // The door, a 2 mm seam, then the case behind it.
  L.face(BODY, B, D, STEEL, [HOLE, FLAP]).loft(BODY, [...bevel, [seam + 0.012, 0, 0]], STEEL).loft(BODY, [[seam + 0.012, 0, 0], [seam, 0.012, -0.5]], STEEL);
  L.loft(BODY, [[seam, 0.012, 0], [seam - 0.024, 0.012, 0]], GAP).loft(BODY, [[seam - 0.024, 0.012, 0.5], [seam - 0.036, 0, 0]], STEEL).loft(BODY, [[seam - 0.036, 0, 0], [-D + 0.03, 0, 0], [-D, 0.03, -0.5]], STEEL);
  // The glass sits 6 mm down inside a folded steel edge.
  L.loft(HOLE, [[D, 0, 1], [D - 0.004, 0.004, 0.5], [D - 0.012, 0.006, 0]], STEEL, true).loft(HOLE, [[D - 0.012, 0.006, 0], [D - 0.07, 0.006, 0]], GLOSS, true);
  // Dispensing flap: a dark gap, the square door, and the clear lip you lift it by.
  L.loft(FLAP, [[D, 0, 1], [D - 0.01, 0.006, 0], [D - 0.05, 0.006, 0]], STEEL, true).face({ ...FLAP, halfW: FLAP.halfW + 0.01, halfH: FLAP.halfH + 0.01 }, 0, D - 0.05, GAP);
  L.plate({ x: FLAP.x, y: FLAP.y + 0.028, halfW: FLAP.halfW - 0.02, halfH: FLAP.halfH - 0.048, r: 0.02 }, D - 0.05, D - 0.004, 0.012, STEEL);
  L.plate({ x: FLAP.x, y: FLAP.y - FLAP.halfH + 0.034, halfW: FLAP.halfW - 0.022, halfH: 0.02, r: 0.018 }, D - 0.05, D + 0.035, 0.01, LIP, { ...LIP, glow: 0.42 });
  // Two cam locks on the hinge side.
  for (const y of [-0.67, -4.39]) {
    const turn = (g: THREE.BufferGeometry, x: number): THREE.BufferGeometry => g.rotateZ(Math.PI / 2).translate(x, y, D - 0.135);
    L.add(turn(new THREE.CylinderGeometry(0.082, 0.088, 0.03, 24), -W - 0.012), GAP).add(turn(new THREE.CylinderGeometry(0.056, 0.066, 0.05, 24), -W - 0.045), GLOSS);
  }
  return L.build();
}

/** The Gen 3 cabinet: one draw for the steel, one for the glass. */
export function buildMachine(cloud: THREE.Texture, grain: THREE.Texture): THREE.Group {
  const steel = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 1 });
  steel.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, clocks, { uCloud: { value: cloud } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aSurface; varying vec2 vSurface; varying vec3 vAt; varying vec3 vNormalW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurface = aSurface; vAt = position; vNormalW = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vSurface; varying vec3 vAt; varying vec3 vNormalW;${GLSL} uniform sampler2D uCloud;`)
      .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${TOP_SHADOW}`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(/getShadow\( directional[^;]+(?= : 1\.0;)/, '( vAt.y > -0.6 ? topShadow( vDirectionalShadowCoord[ i ], normalize( vNormalW ) ) : $& )'))
      // The room gives back plum. Left alone in a shadow that is a brown stain, so the top keeps to charcoal.
      .replace('#include <aomap_fragment>', `float top = 0.6 * max(vNormalW.y, 0.0); const vec3 EVEN = vec3(0.34, 0.33, 0.33);
        reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, vec3(dot(reflectedLight.indirectDiffuse, EVEN)), top);
        reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, vec3(dot(reflectedLight.indirectSpecular, EVEN)), top);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurface.x;')
      // Powder coat: a fine orange-peel, laid flat on whichever face this is. Its mipmaps flatten it before it can shimmer.
      .replace('#include <normal_fragment_maps>', `
        vec3 flat_ = normalize(vNormalW), size = abs(flat_);
        bool onFront = size.z > 0.6, onSide = !onFront && size.x > 0.6;
        vec4 coat = texture2D(uCloud, (onFront ? vAt.xy : onSide ? vAt.zy : vAt.xz) * 1.6);
        vec2 bump = (coat.ba - 0.5) * (onSide ? 0.5 : 0.24) * smoothstep(0.3, 0.5, vSurface.x);
        normal = normalize((viewMatrix * vec4(flat_ + (onFront ? vec3(bump, 0.0) : onSide ? vec3(0.0, bump.yx) : vec3(bump.x, 0.0, bump.y)), 0.0)).xyz);
        diffuseColor.rgb *= mix(0.34, 1.0, smoothstep(-5.2, -0.6, vAt.y));
        `)
      // The side turns away from the light: plain charcoal that dims towards the back, then one thin lime edge.
      .replace('#include <opaque_fragment>', `float side = smoothstep(0.9, 1.0, vNormalW.x);
        outgoingLight *= mix(1.0, mix(1.0, 1.6, smoothstep(-0.95, 0.7, vAt.z)), side);
        outgoingLight += side * LIME * 0.30 * pow(smoothstep(-0.80, -0.93, vAt.z), 2.0) * smoothstep(-5.0, -3.6, vAt.y);
        #include <opaque_fragment>`)
      .replace('#include <emissivemap_fragment>', `
        float off = sdBox(vAt.xy - vec2(${SCREEN.x.toFixed(3)}, ${SCREEN.y.toFixed(3)}), vec2(${SCREEN.halfW}, ${SCREEN.halfH}), 0.03), front = smoothstep(0.82, 0.86, vAt.z);
        vec3 near = screenColour(clamp((vAt.xy - vec2(${SCREEN.x.toFixed(3)}, ${SCREEN.y.toFixed(3)})) / vec2(${SCREEN.halfW * 2}, ${SCREEN.halfH * 2}) + 0.5, 0.0, 1.0), 0.0);
        // A broad softbox sheen across the coat, sliding as the camera moves.
        vec3 away = reflect(normalize(vAt - cameraPosition), vec3(0.0, 0.0, 1.0));
        vec2 box = vAt.xy + away.xy / away.z * 9.0 - vec2(-4.4, uTop + 0.6);
        totalEmissiveRadiance += front * vec3(0.040, 0.037, 0.039) * exp(-pow((box.x + box.y * 0.34) * 0.75, 2.0) - box.y * box.y * 0.03);
        totalEmissiveRadiance += front * (near * 0.7 + LIME * 0.08) * (0.10 * exp(-max(off, 0.0) * 5.0) + 0.55 * exp(-max(off, 0.0) * 26.0) * step(vAt.z, 0.945)) + vSurface.y * LIME * 0.62;`);
  };
  steel.dithering = true;
  const body = new THREE.Mesh(cabinet(), steel);
  body.receiveShadow = true;

  const glass = new THREE.Mesh(new THREE.PlaneGeometry(HOLE.halfW * 2, HOLE.halfH * 2), new THREE.ShaderMaterial({
    uniforms: { ...clocks, uGrain: { value: grain } },
    vertexShader: 'varying vec3 vW; void main() { vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }',
    fragmentShader: `${GLSL} uniform sampler2D uGrain; varying vec3 vW;
    void main() {
      vec2 p = vW.xy - vec2(${SCREEN.x.toFixed(3)}, ${SCREEN.y.toFixed(3)}), half_ = vec2(${SCREEN.halfW}, ${SCREEN.halfH});
      float d = sdBox(p, half_, ${SCREEN.radius}), aa = fwidth(d), on = 1.0 - smoothstep(-aa, aa, d);
      // Grain is a picture too, a speck to a pixel and a half, so it slides with the glass and never crawls.
      float grain = (texture2D(uGrain, p * 1.3, -0.5).r - 0.5) * 1.25;
      vec3 pic = screenColour(p / (half_ * 2.0) + 0.5, grain);
      pic *= 0.86 + 0.14 * smoothstep(0.0, 0.5, -d);
      vec3 c = mix(vec3(0.0022, 0.0016, 0.0019) + pic * 0.02 * exp(-max(d, 0.0) * 22.0), pic, on);
      // A tall window of light sliding over the glass as the camera moves.
      vec3 v = normalize(vW - cameraPosition), r = reflect(v, vec3(0.0, 0.0, 1.0));
      vec2 h = vW.xy + r.xy / r.z * 9.0 - vec2(-3.9, uTop + 0.2);
      float s = 1.0 - smoothstep(-0.12, 0.12, sdBox(vec2(h.x + h.y * 0.34, h.y), vec2(0.62, 4.0), 0.2));
      float t2 = 1.0 - smoothstep(-0.08, 0.08, sdBox(vec2(h.x + h.y * 0.34 - 1.2, h.y), vec2(0.18, 4.0), 0.1));
      c += (s + t2) * 0.014 * vec3(1.0, 0.90, 0.96);
      // The recess shades the glass along its top and left edges.
      vec2 e = vec2(vW.x + ${HOLE.halfW}, ${(HOLE.y + HOLE.halfH).toFixed(3)} - vW.y);
      c *= 0.55 + 0.45 * smoothstep(0.0, 0.09, min(e.x, e.y));
      gl_FragColor = vec4(c, 1.0);
      FINISH
    }`,
  }));
  glass.position.set(HOLE.x, HOLE.y, D - 0.06);
  const group = new THREE.Group();
  group.add(body, glass);
  return group;
}
