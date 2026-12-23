import type RAPIER from '@dimforge/rapier3d';
import { BASE, CM, FRICTION, PHYS, RULES } from './params';
import { SPECS, axisAngle, crown, extents, mul, partsOf, rotate, rotateTo, span, type Kind, type Part, type Quat, type Spec } from './pieces';
import { Director, rng, type Deal } from './director';
import { IN_PLANE, toEngine, toGame, turnToEngine, turnToGame } from './frame';

export type Rapier = typeof RAPIER;
export type Vec = { x: number; y: number; z: number };
export interface Piece {
  id: number; kind: Kind; spec: Spec; pose: number; body: RAPIER.RigidBody; colliders: RAPIER.Collider[];
  pos: Vec; rot: Quat; prevPos: Vec; prevRot: Quat;
  landed: boolean; lost: boolean; loose: boolean; supported: boolean; droppedAt: number; landedAt: number; order: number;
  top: number; hero: boolean; interlocked: boolean; stood: number; spent: boolean;      // how high it came to rest, and that it came down in a fall that has been paid for
  restX: number; restY: number; restTurn: number; spin: number; turned: number; slid: number;          // how fast it is turning in the plane of play, how far it has turned in one go, radians, and how far it has travelled in one go since it came down
}
export interface Held extends Deal { x: number; y: number; rot: Quat; ghostY: number; ghostOn: boolean }
export type SimEvent =
  | { type: 'drop' | 'rotate'; kind: Kind }
  | { type: 'land'; piece: Piece; impact: number; x: number; y: number }
  | { type: 'interlock'; piece: Piece }
  | { type: 'settle'; piece: Piece; clean: boolean; streak: number }
  | { type: 'bonus'; reason: 'streak' | 'hero'; cm: number; piece: Piece }
  | { type: 'height'; cm: number; top: number }
  | { type: 'alarm'; level: 1 | 2 }
  | { type: 'strike'; strikes: number; piece: Piece | null; open: boolean }      // `open`: there is enough tower that the same fall may yet be the end of the run
  | { type: 'milestone' }
  | { type: 'collapse' }
  | { type: 'over'; reason: 'collapse' | 'strikes' }
  | { type: 'fall' }                                                    // the run is over and the tower is going: every piece has just been thrown
  | { type: 'hit'; piece: Piece; force: number };                       // and has met something, 0 to 1
/**
 * `danger` is what the meter, the creak, the camera and Pip go by: see `signal`. `raw` is the same before it is eased. `lean` is how near its edge the pile's
 * worst part stands, 0 to 1, moving or not.
 */
export interface Balance { danger: number; raw: number; lean: number; dir: number; comX: number; left: number; right: number; spare: number; supportedTop: number }

const FLOOR = -2, BASE_ID = -1, at = new Float64Array(3);
const ALL = 0xffffffff, CROWD = 0xfffeffff, CLEAR = 0xffff0001;        // who hits whom: everyone, a piece of the pile, and a piece that passes through the pile but not through the machine or the floor
/** The corners of a barrel with flat sides. The middle of one side faces down when the piece is dealt as a roller. */
function prism(p: Part): Float32Array {
  const [r, h] = p.half, n = p.flats!, out: number[] = [];
  for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * 2 * Math.PI; for (const y of [-h, h]) out.push(r * Math.sin(a), y, r * Math.cos(a)); }
  return new Float32Array(out);
}
/** How far a piece has turned in the plane of play. */
const turnOf = (p: Piece): number => { const u = rotate(p.rot, [1, 0, 0]), v = Math.abs(u[2]) > 0.7 ? rotate(p.rot, [0, 0, 1]) : Math.abs(u[1]) > 0.7 ? rotate(p.rot, [0, 1, 0]) : u; return Math.abs(v[1]) < 0.7 ? v[1] : v[0]; };

/** Degrees a load at x, h above its footing, can still tip before it is past the nearer end of what holds it up. Below 0 it is past it. */
const tilt = (x: number, l: number, r: number, h: number): number => (Math.atan2(Math.min(x - l, r - x), h) * 180) / Math.PI;
/** The same as a reading, 0 with tilt to spare to `weight` at the edge. */
const risk = (weight: number, theta: number): number => weight * Math.max(0, Math.min(1, 1 - theta / RULES.thetaRef));
/** A floor and the columns it stands on: the degrees until they fold, what it weighs, the way it would go, and where its load is between the outer edges of their feet. */
interface Storey { spare: number; m: number; dir: number; x: number; l: number; r: number }
/** One scare: when it began, the last word of it, when it became so plain that nobody could have missed it, whether it cost a cross, and when it was over. */
interface Telling { t: number; last: number; plain: number; cross: boolean; done: number }
/** Rows of numbers filed under a piece and read back in the order they went in, so that a sum over them comes out the same to the last digit. It is emptied, never thrown away. */
class Rows {
  first = new Int32Array(0); next = new Int32Array(256); at: Float64Array;
  private last = new Int32Array(0); private n = 0;
  constructor(private wide: number) { this.at = new Float64Array(256 * wide); }
  clear(pieces: number): void { if (pieces > this.first.length) { this.first = new Int32Array(pieces + 64); this.last = new Int32Array(pieces + 64); } this.first.fill(-1); this.n = 0; }
  add(piece: number, a: number, b = 0, c = 0): void {
    const e = this.n++, i = e * this.wide;
    if (e === this.next.length) { const n = this.next, at = this.at; this.next = new Int32Array(e * 2); this.next.set(n); this.at = new Float64Array(i * 2); this.at.set(at); }
    this.at[i] = a; if (this.wide > 1) { this.at[i + 1] = b; this.at[i + 2] = c; }
    this.next[e] = -1; if (this.first[piece]! < 0) this.first[piece] = e; else this.next[this.last[piece]!] = e;
    this.last[piece] = e;
  }
}

/** How much of a stack is dropping at once, 0 to 1. One piece on its way off is a slip. Four together is a storey giving way. */
export function folding(pieces: readonly Piece[]): number {
  let n = 0, going = 0, all = 0;
  for (const p of pieces) if (p.landed && !p.lost) { all += p.spec.mass; if ((p.prevPos.y - p.pos.y) * PHYS.hz > 0.6) { n++; going += p.spec.mass; } }
  return n < 4 ? 0 : going / all;
}
/** Everything about the fall after the verdict. Speeds in units a second. The score is fixed by then, so none of it can be unfair. */
const SHOW = {
  going: 0.2,                        // a third warning with this much of the stack already dropping is a tower going over
  room: 2.45, more: 0.5, front: 1.9, // how far from the middle, along the screen and towards the player, a piece may come down, and the extra width for a pile of eighty
  yaw: 0.27,                         // the camera's own turn in a fall, so the room is square to the screen
  grip: 0.1, heap: 0.7, lands: 1.5, // friction while it is in the air, because pads that keep their grip fall as one brick, and again from this many seconds later, so the heap stays a heap
  shear: 7, drag: 2.6,                         // cotton is light: it shoots out sideways, and the air stops it. The share of its sideways speed a piece loses in a second
  up: { pad: 3.2, tampon: 6, liner: 6 }, spin: { pad: 8, tampon: 13, liner: 8 }, bounce: { pad: 0.12, tampon: 0.4, liner: 0 }, air: { pad: 0.05, tampon: 0.02, liner: 1.8 },
  late: 0.6, spring: 0.62,           // one tampon goes up like a cork, comes down this many seconds after the rest, and will not stop bouncing
  hand: 0.4,                         // the one she was holding hangs just under the number already, so it goes up less than the rest
  felt: 1.6, gap: 0.09,              // the least change of speed that is a knock, and the least time between two of the same piece
};

export class StackSim {
  readonly world: RAPIER.World;
  readonly pieces: Piece[] = [];
  readonly director: Director;
  events: SimEvent[] = [];
  held: Held | null = null;
  next: Deal;
  tick = 0;
  over = false;
  strikes = 0;
  streak = 0;
  bonusCm = 0;
  best = 0;                          // best settled stack top, world units above the machine
  late = 0;                          // seconds by which the last piece let go was moved on along its own fall, see inStep. Whoever draws it sets their clock back by as much
  balance: Balance = { danger: 0, raw: 0, lean: 0, dir: 0, comX: 0, left: -BASE.halfWidth, right: BASE.halfWidth, spare: 90, supportedTop: 0 };
  asleep = false;
  private R: Rapier;
  private owner = new Map<number, number>();
  private active: Piece | null = null;                                  // in the air
  private judging: Array<{ piece: Piece; peak: number; strain: number }> = [];          // landed, verdict to come. The worst danger since it touched, and the worst strain
  private landedAt = -99;
  private quiet = 0;
  private settleQuiet = 0;
  private level = 0; private calm = 0; private rang = [0, -99, -99];    // the alarm that is on, for how many seconds the meter has been under it, and when each last rang. The first is the careful now
  private tellings: Telling[] = []; private hot = 0;                    // every scare so far, and for how many seconds the meter has been swollen
  private lastStrike = -99; private put = 0; private wentAt = -99; private gaveAt = -99;  // when the last cross was given and how many pieces she had let go by then, when the last fall was charged for or let off, and when a whole storey was last on its way down
  private below = 0; private deep = 0;
  /** How fast the quickest part of what is still in the pile is going, units a second. */
  stir = 0;
  // For how many ticks nothing in it has stirred, for how many something has been dropping, when that began, and the last tick of it.
  private rest = 0; private sinking = 0; private fallAt = -1; private sank = -99;
  private warned = false; private wreck = false; private since = 0; private owes = false;  // this fall has cost its warning, the pile is coming down or still on the move after it, since when, and a piece is owed
  private firm = 90; private strain = 0;                               // the spare tilt by weight alone, and what the danger would be if it went by that, moving or not. Only sleep asks for the one, and only the dealing of an easy piece for the other
  private tips = 0; private heft = 0; private past = 0; private off = 0; private folds = 0;    // how much of the pile is past its edge now, 0.7 for one piece to 1 for half of it, and when any last was. For how many seconds, for how many a piece has had nothing under it, and for how many a storey has been past its folding point
  private fold: { spare: number; dir: number } | null = null;            // the storey on columns that is nearest to folding, in real degrees, and the way it would go
  private slack = 90;                                                   // the spare tilt of the part the danger goes by, on the scale of a wide footing. balance.spare is in real degrees
  private leaning = 0; private crossing = 0; private drift = 0;          // the side the worst of it leans to, for how many seconds that has not been the side she is told, and how fast what is moving goes, right or left
  private lately = 12; private used = 12; private sagging = 0;           // the spare tilt of the last half second, which a landing's shake is too short to move, the one she is used to, and for how many seconds the reading has wanted to fall
  private near = 0; private swell = -99; private mere = false;           // for how many seconds the pile has stood on the brink, below 0 once that has been said, until it has stood better for as long, when it was said, and whether that is all the meter is swollen for
  private ref = 0;                   // height that a collapse is measured from
  private high = 0;                  // and what it was when the fall now going on began
  private passedWall = false;
  private order = 0;
  private heldAt = 0;
  private quick = 0;                 // the fastest any corner of a turning pad or liner can be moving, in units a second
  private lookAgain = -1;            // the tick at which leftovers of the last look ahead are cleared
  private looked: Quat[] = [];       // how each piece was turned when the engine last looked at its contacts, see watchTurn
  private pile = 0;                  // highest point of anything landed and not lost, touching or not
  private coms = new Map<Kind, [number, number, number]>();
  private shapes = new Map<Part[], RAPIER.Shape[]>();
  private boxes = new Map<number, Float64Array>(); private look = 0;    // round each landed part, by its handle, the way it is turned, see `span`, and the look it was last measured for
  // What `weigh` writes on. For every piece: what rests on it, where it rests, what those places carry. Then its centre of mass and its speed, the last group it was counted in, and two lists.
  private up = new Rows(1); private rests = new Rows(3); private loads = new Rows(3);
  private com = new Float64Array(0); private seen = new Int32Array(0); private todo: number[] = []; private members: number[] = [];
  /** The tower has gone over and everything is in the air. `last` is the tampon that comes down after all the rest. */
  flown = false; last: Piece | null = null;
  /** How high the piece in the hand is on screen, null while there is none to be seen. Whoever draws it keeps this up to date, because it does not vanish when the run ends: `mine` is that piece, on its way down like the rest. */
  shown: number | null = null; mine: Piece | null = null;
  private flownAt = 0; private was = new Float32Array(0);                                    // in a fall: how fast each piece was going a tick ago, and when it last knocked into anything

  constructor(R: Rapier, seed: number, phys: Partial<typeof PHYS> = {}) {
    this.R = R;
    const P = { ...PHYS, ...phys };
    this.P = P;
    const w = (this.world = new R.World(toEngine(0, P.gravity, 0)));
    w.timestep = 1 / P.hz;
    const ip = w.integrationParameters;
    ip.numSolverIterations = P.solverIterations;
    ip.numInternalPgsIterations = P.pgsIterations;
    ip.contact_natural_frequency = P.contactHz;
    ip.lengthUnit = P.lengthUnit;
    ip.normalizedAllowedLinearError = P.allowedError / P.lengthUnit;
    ip.normalizedPredictionDistance = P.prediction / P.lengthUnit;
    ip.maxCcdSubsteps = P.ccdSubsteps;
    const base = w.createRigidBody(R.RigidBodyDesc.fixed().setRotation(turnToEngine({ x: 0, y: 0, z: 0, w: 1 })));
    const top = w.createCollider(R.ColliderDesc.cuboid(BASE.halfWidth, BASE.height / 2, BASE.halfDepth).setTranslation(0, -BASE.height / 2, 0).setFriction(FRICTION.machine).setRestitution(0).setContactSkin(P.skin), base);
    this.owner.set(top.handle, BASE_ID);
    const floor = w.createCollider(R.ColliderDesc.cuboid(30, 0.5, 30).setTranslation(0, -BASE.height - 0.5, 0).setFriction(0.9), base);
    this.owner.set(floor.handle, FLOOR);
    const wall = w.createCollider(R.ColliderDesc.cuboid(30, 30, 0.5).setTranslation(0, 0, -BASE.halfDepth - 0.9).setFriction(0.4), base);
    this.owner.set(wall.handle, FLOOR);
    for (const k of Object.keys(SPECS) as Kind[]) {
      const c: [number, number, number] = [0, 0, 0];
      for (const p of SPECS[k].parts) for (let i = 0; i < 3; i++) c[i]! += p.pos[i]! * p.share;
      this.coms.set(k, c);
    }
    this.director = new Director(rng(seed));
    this.next = this.director.deal(0);
    w.step();
    this.takeNext();
  }
  readonly P: typeof PHYS;

  get time(): number { return this.tick / this.P.hz; }
  get heightCm(): number { return this.best / CM; }
  get scoreCm(): number { return Math.round(this.best / CM + this.bonusCm); }
  get canDrop(): boolean { return !!this.held && !this.over && !this.active && this.tick - this.landedAt >= RULES.again * this.P.hz; }
  /** Every landed piece has had its verdict. Play never waits for this. */
  get settled(): boolean { return !this.active && !this.judging.length; }

  // ---- the held piece ------------------------------------------------------------------------------------------
  private takeNext(): void {
    const d = this.next;
    this.next = this.director.deal(this.heightCm);
    this.held = { ...d, x: 0, y: 0, rot: this.orient(d), ghostY: 0, ghostOn: false };
    this.heldAt = this.tick;
    this.place();
  }
  /** Pads and long liners are dealt a turn of up to 3 degrees. A roller is not: it can only go the way it points, and nobody can see that it points a little into the screen, where the lock holds it. */
  private orient(d: Deal): Quat { const s = SPECS[d.kind]; return mul(axisAngle('y', d.kind === 'tampon' || (d.pose && s.planar) ? 0 : d.yaw), s.poses[d.pose]!); }
  private shapesOf(parts: Part[]): RAPIER.Shape[] {
    const R = this.R;
    let s = this.shapes.get(parts);
    if (!s) this.shapes.set(parts, (s = parts.map((p) => p.shape === 'box' ? new R.Cuboid(...p.half) : p.shape === 'cyl' ? new R.Cylinder(p.half[1], p.half[0]) : new R.Cone(p.half[1], p.half[0]))));
    return s;
  }
  private solid(body: RAPIER.RigidBody, spec: Spec, parts: Part[], id: number): RAPIER.Collider[] {
    const { R, P } = this;
    return parts.map((p) => {
      const d = p.flats ? R.ColliderDesc.convexHull(prism(p))! : p.shape === 'box' ? R.ColliderDesc.cuboid(...p.half) : p.shape === 'cyl' ? R.ColliderDesc.cylinder(p.half[1], p.half[0]) : R.ColliderDesc.cone(p.half[1], p.half[0]);
      const c = this.world.createCollider(d.setTranslation(...p.pos).setRotation(p.rot).setMass(spec.mass * p.share).setFriction(p.friction).setRestitution(0)
        .setFrictionCombineRule(p.wing ? R.CoefficientCombineRule.Max : R.CoefficientCombineRule.Average).setRestitutionCombineRule(R.CoefficientCombineRule.Min).setContactSkin(P.skin), body);
      this.owner.set(c.handle, id);
      return c;
    });
  }
  /** Out of the stack, or the stack is coming down: the piece moves in all three dimensions, in its true round shape and at its full length. */
  private unleash(p: Piece): void {
    if (p.loose) return;
    p.loose = true;
    const parts = partsOf(p.spec, p.pose, true);
    if (parts !== partsOf(p.spec, p.pose)) { for (const c of p.colliders) { this.owner.delete(c.handle); this.world.removeCollider(c, false); } p.colliders = this.solid(p.body, p.spec, parts, p.id); }
    p.body.setEnabledTranslations(true, true, true, true);
  }
  private place(): void {
    const h = this.held;
    if (!h) return;
    const spec = SPECS[h.kind], e = extents(spec, h.rot);
    // Over the highest thing in the pile, not the highest thing held up. A stack that hops or tips loses its footing for a moment, and the hand went down inside it.
    h.y = this.pile + RULES.hover - e.lo;
    let toi = Infinity;
    const parts = partsOf(spec, h.pose), shapes = this.shapesOf(parts);
    parts.forEach((p, i) => {
      const o = rotate(h.rot, p.pos);
      const hit = this.world.castShape(toEngine(h.x + o[0], h.y + o[1], o[2]), turnToEngine(mul(h.rot, p.rot)), toEngine(0, -1, 0), shapes[i]!, 0, h.y + BASE.height + 2, true, undefined, undefined, undefined, undefined,
        (c) => { const id = this.owner.get(c.handle); return id !== undefined && (id < 0 || !this.pieces[id]!.lost); });
      if (hit) toi = Math.min(toi, hit.time_of_impact);
    });
    h.ghostY = h.y - (Number.isFinite(toi) ? toi : h.y + BASE.height);
    h.ghostOn = h.ghostY + e.lo > -0.3;
  }
  /** The held piece's four edges, from its middle. */
  get size(): ReturnType<typeof extents> { const h = this.held; return h ? extents(SPECS[h.kind], h.rot) : { lo: 0, hi: 0, left: 0, right: 0 }; }
  /** How far to either side a piece can be steered. The longer it is, the sooner it meets the edge of the screen. */
  reach(d: Deal): number { const e = extents(SPECS[d.kind], this.orient(d)); return Math.min(RULES.reach, RULES.edge - Math.max(-e.left, e.right)); }
  moveTo(x: number): void { if (this.held) { const r = this.reach(this.held); this.held.x = Math.max(-r, Math.min(r, x)); this.place(); } }
  rotateHeld(by = 1): void {
    const h = this.held;
    if (!h || this.over) return;
    const n = SPECS[h.kind].poses.length; h.pose = (h.pose + by + n) % n;
    h.rot = this.orient(h);
    this.moveTo(h.x);                  // lying down it may be too long for where it stood
    this.events.push({ type: 'rotate', kind: h.kind });
  }
  /** Lets go. `down` is how fast it is already falling, for a fall that began in the hand. */
  drop(down = 0.8): boolean {
    const h = this.held;
    if (!h || !this.canDrop) return false;
    // It has been falling in the hand, and the pile may have moved since the hand last looked. It can have fallen no further than whatever it meets.
    const low = h.y; this.place(); h.y = Math.max(low, h.ghostY);
    this.late = h.kind === 'tampon' ? this.inStep(h, down) : 0;
    this.active = this.enter(h, down - this.P.gravity * this.late);
    this.events.push({ type: 'drop', kind: h.kind });
    return true;
  }
  /** What was in the hand becomes a piece like any other. */
  private enter(h: Held, down: number): Piece {
    const { R, P } = this, spec = SPECS[h.kind], id = this.pieces.length, at = toEngine(h.x, h.y, 0), v = toEngine(0, -down, 0);
    const body = this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(at.x, at.y, at.z).setRotation(turnToEngine(h.rot)).setLinvel(v.x, v.y, v.z)
      .enabledTranslations(...IN_PLANE).setCcdEnabled(true).setSoftCcdPrediction(h.kind === 'tampon' ? 0 : P.softCcd).setCanSleep(false).setLinearDamping(P.linearDamping).setAngularDamping(P.angularDamping));
    const colliders = this.solid(body, spec, partsOf(spec, h.pose), id);
    // Wake the stack now, not at the touch. The engine finds contacts before it wakes what was hit, so a sleeping stack
    // takes its first tick of the blow with nothing holding it up. The fall gives its contacts time to load again.
    this.asleep = false;
    for (const p of this.pieces) p.body.wakeUp();
    const pos = { x: h.x, y: h.y, z: 0 };
    const piece: Piece = { id, kind: h.kind, spec, pose: h.pose, body, colliders, pos, rot: h.rot, prevPos: pos, prevRot: h.rot, landed: false, lost: false, loose: false, supported: false, droppedAt: this.tick, landedAt: 0, order: ++this.order, top: h.y, hero: false, interlocked: false, stood: 0, spent: false, restX: 0, restY: 0, restTurn: 0, spin: 0, turned: 0, slid: 0 };
    this.pieces.push(piece);
    this.held = null;
    return piece;
  }

  /**
   * A tampon has to be met by touch (see softCcd), and one that ends a tick in the air within reach of `prediction` is not: it is seen coming, kicked, and a standing
   * one goes over on a pad that looks level. It falls 4.5 mm a tick, so which it got was down to the millisecond she let go. So the fall is joined up to
   * half a tick, 4 ms, sooner or later on its own path, never off it, and the touch comes in the middle of a tick. The same aim then lands the same way every time.
   */
  private inStep(h: Held, down: number): number {
    const { P } = this, dt = 1 / P.hz, g = -P.gravity, gap = h.y - h.ghostY;
    let y = 0, v = down, went = 0;
    while (y < gap) { y += went = v * dt + (g * dt * dt * (1 + 1 / P.solverIterations)) / 2; v = (v + g * dt) / (1 + P.linearDamping * dt); }      // as the engine does it
    if (went < 2 * P.prediction) return 0;                                // so slow that there is no blow
    const late = (0.5 - (y - gap) / went) * dt;
    h.y -= down * late + (g / 2) * late * late;
    return late;
  }

  // ---- one fixed tick ------------------------------------------------------------------------------------------
  step(): void {
    this.tick++;
    const { P } = this, a = this.active, fall = a ? Math.abs(toGame(a.body.linvel()).y) : 0;
    if (this.asleep && !a) { this.doze(); return; }
    this.watchAhead(); this.watchTurn();
    this.world.step();
    let fastest = 0, spin = 0, quick = 0, stir = 0, sinks = false;
    for (const p of this.pieces) {
      p.prevPos = p.pos; p.prevRot = p.rot;
      if (p.body.isSleeping()) continue;
      p.pos = toGame(p.body.translation()); p.rot = turnToGame(p.body.rotation());
      const v = p.body.linvel(), w = p.body.angvel();
      const go = Math.hypot(v.x, v.y, v.z), turn = Math.hypot(w.x, w.y, w.z), tip = turn * p.spec.reach;
      if (!p.lost && p.kind !== 'tampon') quick = Math.max(quick, tip + Math.min(go, tip));    // coming down flat, the engine sees far enough by itself
      if (p === a) {
        if (go > P.longFall && p.body.softCcdPrediction() < P.softCcd) p.body.setSoftCcdPrediction(P.softCcd);
        // A flat of a roller's barrel touches at five points. The engine solves four, and of those further off than `prediction` only one: it landed on one end and pitched. So look as far.
        if (go > P.longFall && a.kind === 'tampon' && !a.pose) quick = Math.max(quick, go);
        if (p.pos.y < -0.7) this.lose(p);
        continue;
      }
      if (this.flown) { this.fly(p, v); continue; }
      p.spin = toGame(w).z; p.turned = Math.abs(p.spin) > 0.15 ? p.turned + p.spin / P.hz : 0;
      p.slid = go > RULES.sways && this.tick - p.landedAt > RULES.shock * P.hz ? p.slid + go / P.hz : 0;
      fastest = Math.max(fastest, go); spin = Math.max(spin, turn);
      if (p.lost) continue;
      stir = Math.max(stir, go, turn / 2); sinks ||= (p.prevPos.y - p.pos.y) * P.hz > 0.6;
      if (p.pos.y < -0.7) this.lose(p);
    }
    this.quick = quick; this.stir = stir;
    if (this.flown) { if (this.tick - this.flownAt === SHOW.lands * this.P.hz) for (const p of this.pieces) for (const c of p.colliders) c.setFriction(SHOW.heap); return; }
    if (a) this.watchLanding(a, fall);
    this.settleQuiet = fastest < 0.22 && spin < 0.3 ? this.settleQuiet + 1 : 0;
    this.asleep = false;
    this.watchRest(sinks);
    if (this.tick % 4 === 0) this.analyse();
    if (!this.over) this.judge();
    const busy = !!this.active || this.judging.length > 0;
    if (this.settleQuiet > 0.3 * P.hz && !this.over && !busy) this.measure();
    if (busy || fastest > 0.2) this.quiet = 0;
    else if (++this.quiet === 1) for (const p of this.pieces) { p.restX = p.pos.x; p.restY = p.pos.y; p.restTurn = turnOf(p); }
    else if (this.quiet > P.sleepAfter * P.hz) {
      this.quiet = 0; this.weigh();
      if (this.firm > 1 && this.pieces.every((p) => Math.hypot(p.pos.x - p.restX, p.pos.y - p.restY) < P.sleepMove && Math.abs(turnOf(p) - p.restTurn) < P.sleepTurn)) { for (const p of this.pieces) p.body.sleep(); this.asleep = true; }
    }
  }

  /**
   * Has the engine look for contacts as far ahead as the quickest corner of a turning pad or liner can travel in the next tick. Its own look-ahead follows
   * only the middle of a piece, so a pad tipping over a roller put a wing, 2.6 mm thick and moving 7 mm a tick, right inside the pad below before anything
   * held it. There it stuck, and pushing it out threw the pile about. Only for a real spin, a dozen ticks in a stack of fifty: one wide look
   * makes the engine keep twice the pairs on its list from then on.
   */
  private watchAhead(): void {
    const { P } = this;
    const far = (this.quick * P.lookAhead) / P.hz, wide = far > P.lookFrom;
    this.world.integrationParameters.normalizedPredictionDistance = (wide ? Math.min(P.lookMost, far) : P.prediction) / P.lengthUnit;
    if (wide) this.lookAgain = Math.round(this.tick + P.lookAgain * P.hz);
    else if (this.tick === this.lookAgain) this.refresh();
  }
  /**
   * Looking far leaves contacts on file between parts that came to rest millimetres apart, and the engine keeps and solves every one until the pair
   * moves. They hold nothing up, and cost as much as the ones that do. Being told its own place again is what makes the engine look at a part
   * afresh. Only parts pressing on nothing are asked, so no force and no position changes: the stack moves exactly as it would have, to the last digit.
   */
  private refresh(): void {
    for (const p of this.pieces) {
      if (p.lost || p.kind === 'tampon') continue;
      for (const c of p.colliders) {
        let load = 0, stale = false;
        this.world.contactPairsWith(c, (o) => this.world.contactPair(c, o, (m) => { for (let q = 0; q < m.numContacts(); q++) { load += m.contactImpulse(q); stale ||= m.contactDist(q) > this.P.prediction; } }));
        if (stale && !load) c.setTranslationWrtParent(c.translationWrtParent()!);
      }
    }
  }

  /**
   * Has the engine look again at every contact of a piece that has turned. It goes on using a contact until the two pieces have moved a millimetre against each other, and with it the
   * direction and the lever arms it had when it was last looked at. Pieces that lean over together never move against each other, so a pile that leaned was held up as if it were
   * still level: a loaded pair of columns stood for ever at 9 degrees and should fold past 3.3, and a natural pile could stand with its weight over nothing at all.
   * No force comes of this. It only takes away one that was never there.
   */
  private watchTurn(): void {
    for (const p of this.pieces) {
      if (!p.landed || p.lost) continue;
      const q = p.rot, w = this.looked[p.id];
      if (w) { const x = w.w * q.x - w.x * q.w + w.z * q.y - w.y * q.z, y = w.w * q.y - w.y * q.w + w.x * q.z - w.z * q.x, z = w.w * q.z - w.z * q.w + w.y * q.x - w.x * q.y; if (2 * Math.sqrt(x * x + y * y + z * z) < this.P.lookTurn) continue; }
      this.looked[p.id] = q;
      for (const c of p.colliders) c.setTranslationWrtParent(c.translationWrtParent()!);
    }
  }

  /** The first point where two parts really meet, or -1. A contact on file may be one the engine only sees coming. */
  private touching(m: RAPIER.TempContactManifold): number {
    const n = m.numSolverContacts();
    for (let q = 0; q < n; q++) if (m.solverContactDist(q) <= this.P.prediction) return q;
    for (let q = 0; q < m.numContacts(); q++) if (m.contactImpulse(q) > 0) return n ? 0 : -1;
    return -1;
  }
  private watchLanding(a: Piece, speed: number): void {
    let on: number | null = null, hx = a.pos.x, hy = a.pos.y;
    for (const c of a.colliders) {
      this.world.contactPairsWith(c, (o) => {
        const id = this.owner.get(o.handle);
        if (id === undefined || id === FLOOR || id === a.id) return;
        this.world.contactPair(c, o, (m) => { const q = this.touching(m); if (q < 0) return; const s = m.solverContactPoint(q); on = id; if (s) { const at = toGame(s); hx = at.x; hy = at.y; } });
      });
    }
    if (on !== null) {
      a.landed = true; a.landedAt = this.landedAt = this.tick; a.stood = a.pos.y;
      this.lookAgain = Math.round(this.tick + this.P.lookAgain * this.P.hz);
      this.active = null; this.judging.push({ piece: a, peak: 0, strain: 0 });
      this.pile = Math.max(this.pile, a.pos.y + extents(a.spec, a.rot).hi);
      this.events.push({ type: 'land', piece: a, impact: Math.min(1, speed / 7), x: hx, y: hy });
      if (!this.over && !this.held) this.give();
    }
  }

  /** Gives every landed piece its verdict in its own time, in the order they landed, while the next one may already be on its way. */
  private judge(): void {
    for (const j of this.judging) { j.peak = Math.max(j.peak, this.balance.danger); j.strain = Math.max(j.strain, this.strain); }
    while (this.judging.length) {
      const { piece, peak, strain } = this.judging[0]!, since = (this.tick - piece.landedAt) / this.P.hz;
      if (!piece.lost && !((this.settleQuiet > 0.12 * this.P.hz && since > 0.22) || since > 1.5)) return;
      this.judging.shift(); this.settle(piece, peak, strain);
    }
  }
  private settle(a: Piece, peak: number, strain: number): void {
    if (a.lost) { this.streak = 0; return; }
    if (this.settleQuiet > 0.12 * this.P.hz) this.measure();        // however fast she stacks, a piece that has settled counts
    const clean = peak < RULES.alarmOn && a.supported;
    this.streak = clean ? this.streak + 1 : 0;
    this.events.push({ type: 'settle', piece: a, clean, streak: this.streak });
    if (clean && this.streak % RULES.streakLength === 0) { this.bonusCm += RULES.streakBonusCm; this.events.push({ type: 'bonus', reason: 'streak', cm: RULES.streakBonusCm, piece: a }); }
    // Nothing is earned while the pile is going over, or a falling tower would gain height. What still stands at a calmer verdict earns it then.
    if (this.balance.danger < RULES.alarmOn) for (const p of this.pieces) {
      if (p.kind !== 'tampon' || p.hero || p.lost || !p.supported || this.order - p.order < RULES.heroPieces) continue;
      if (Math.abs(rotate(p.rot, [0, 1, 0])[1]) > 0.985) { p.hero = true; this.bonusCm += RULES.heroBonusCm; this.events.push({ type: 'bonus', reason: 'hero', cm: RULES.heroBonusCm, piece: p }); }
    }
    this.passWall();
    if (strain > RULES.alarmOn) this.director.relief = true;             // a pile that leans gets its easy piece whether or not it is on the move
  }

  private measure(): void {
    const t = this.balance.supportedTop;
    this.ref = Math.max(this.ref, t);                 // rebuilding after a slump counts as height you can lose again
    if (t > this.best + 0.002) {
      this.best = t;
      this.events.push({ type: 'height', cm: this.scoreCm, top: t });
    }
    this.passWall();
  }
  /** The wall goes when the number the player reads gets there, bonuses and all. */
  private passWall(): void { if (!this.passedWall && this.scoreCm >= RULES.wallTopCm) { this.passedWall = true; this.events.push({ type: 'milestone' }); } }

  // ---- balance -------------------------------------------------------------------------------------------------
  private analyse(): void {
    const top = this.weigh();
    this.signal();
    if (!this.over) { this.watchAlarm(); this.watchCollapse(top); } else this.watchEnd(top);
    if (this.held && this.tick - this.heldAt > 1) this.place();
  }
  /** The pile is asleep, so nothing about it can change. The meter still has to calm down. */
  private doze(): void {
    if (this.tick % 4) return;
    this.stir = 0; this.signal();
    if (!this.over) this.watchAlarm();
  }
  /**
   * For every piece, take everything that depends on it and ask: where does the load of that whole group press on whatever holds it up, how far is that from the
   * edge of it, and how many degrees of tilt are left before it gets there? On top of that goes how fast the group is moving, and so how far it will still travel.
   *
   * It is the load that is asked, not the centre of mass. The load feels every force there is: it reaches the edge when the pile starts to turn over and not before. On a pile at
   * rest the two agree to a twentieth of a degree. They were up to 3 apart, and 5 of 37 beginners' piles stood with their mass past the edge, while the engine still held
   * leaning piles up as if they were level: see watchTurn.
   * This reads the real contacts and the real velocities. It adds no force and hides nothing. Returns the top of what is held up.
   */
  private weigh(): number {
    const P = this.pieces, n = P.length, { up, rests, loads, todo, members } = this, look = ++this.look;
    if (n > this.seen.length) { this.seen = new Int32Array(n + 64); this.com = new Float64Array((n + 64) * 3); }
    const { seen, com } = this;
    up.clear(n); rests.clear(n); loads.clear(n);
    let left = 0;                                                         // how many there are in `todo`: to begin with, everything that stands on the machine
    // The engine lists six times as many pairs as touch, and asking about one is what costs. So pairs are read by handle, and one whose parts are plainly apart is not asked about.
    const near = this.world.narrowPhase, bodies = this.world.bodies, box = this.boxes, gap = 0.02;
    this.pile = 0;
    for (const p of P) {
      p.supported = false;
      if (p.lost || !p.landed) continue;
      p.top = p.pos.y + crown(p.spec, p.rot);
      this.pile = Math.max(this.pile, p.top);
      const parts = partsOf(p.spec, p.pose, p.loose);
      for (let k = 0; k < parts.length; k++) {
        const on = p.colliders[k]!.handle; let b = box.get(on);
        if (!b) box.set(on, (b = new Float64Array(8)));
        span(parts[k]!, p.rot, b); b[0]! += p.pos.x; b[1]! += p.pos.y; b[2]! += gap / 2; b[3]! += gap / 2; b[7] = look;
      }
    }
    for (let i = 0; i < n; i++) {
      const p = P[i]!;
      if (p.lost || !p.landed) continue;
      for (const c of p.colliders) { const a = box.get(c.handle)!; near.contactPairsWith(c.handle, (o) => {
        const j = this.owner.get(o);
        if (j === undefined || j === FLOOR || j === i || (j >= 0 && (j < i || P[j]!.lost || !P[j]!.landed))) return;
        const b = box.get(o);
        if (b && b[7] === look ? Math.abs(a[0]! - b[0]!) > a[2]! + b[2]! || Math.abs(a[1]! - b[1]!) > a[3]! + b[3]! : a[1]! - a[3]! > gap) return;
        near.contactPair(c.handle, o, bodies, (m, flipped) => {
          if (this.touching(m) < 0) return;
          const k = m.numSolverContacts();
          const ny = toGame(m.normal()).y * (flipped ? -1 : 1);
          if (Math.abs(ny) < 0.35) return;
          const lower = ny > 0 ? i : j, upper = ny > 0 ? j : i;
          if (upper < 0) return;
          if (lower < 0) todo[left++] = upper; else up.add(lower, upper);
          for (let q = 0; q < k; q++) { const s = m.solverContactPoint(q); if (s) rests.add(upper, lower, s.x, s.z); }      // the engine's z is our y
          // Loads are listed in another order than the points above, so each is asked for its own.
          const held = box.get(flipped ? o : c.handle), on = held && held[7] === look ? held : null; let load = 0, turn = 0;
          for (let q = 0; q < m.numContacts(); q++) { const f = m.contactImpulse(q), at = f > 0 ? m.localContactPoint1(q) : null; if (at) { load += f; turn += f * (on ? on[0]! + on[4]! * at.x + on[5]! * at.y + on[6]! * at.z : at.x); } }
          if (load) loads.add(upper, lower, load, turn);
          const u = P[upper]!;
          if (lower >= 0 && !u.interlocked && u.kind === 'pad' && P[lower]!.kind === 'pad' && this.isWing(u, upper === i ? c.handle : o)) { u.interlocked = true; this.events.push({ type: 'interlock', piece: u }); }
        });
      }); }
    }
    let top = 0;
    while (left) {
      const i = todo[--left]!, p = P[i]!;
      if (p.supported) continue;
      p.supported = true;
      top = Math.max(top, p.top);
      for (let e = up.first[i]!; e >= 0; e = up.next[e]!) todo[left++] = up.at[e]!;
    }
    let total = 0;
    for (let i = 0; i < n; i++) {
      const p = P[i]!, c = this.coms.get(p.kind)!;
      rotateTo(at, p.rot, c[0], c[1], c[2]);
      com[i * 3] = p.pos.x + at[0]!; com[i * 3 + 1] = p.pos.y + at[1]!; com[i * 3 + 2] = p.body.isSleeping() ? 0 : p.body.linvel().x;
      if (p.supported) total += p.spec.mass;
    }
    total ||= 1; seen.fill(-1);
    let worst = 0, dir = 0, spare = 90, cx = 0, cl = -BASE.halfWidth, cr = BASE.halfWidth, light = 0, firm = 90, tips = 0;
    for (let i = 0; i < n; i++) {
      if (!P[i]!.supported) continue;
      let m = 0, mx = 0, my = 0, mv = 0, l = Infinity, r = -Infinity, ys = 0, yn = 0, load = 0, turn = 0;
      let group = 0; todo[0] = i; left = 1;
      while (left) { const k = todo[--left]!; if (seen[k] === i) continue; seen[k] = i; members[group++] = k; for (let e = up.first[k]!; e >= 0; e = up.next[e]!) if (seen[up.at[e]!] !== i) todo[left++] = up.at[e]!; }
      for (let g = 0; g < group; g++) {
        const k = members[g]!, w = P[k]!.spec.mass; m += w; mx += w * com[k * 3]!; my += w * com[k * 3 + 1]!; mv += w * com[k * 3 + 2]!;
        for (let e = rests.first[k]!; e >= 0; e = rests.next[e]!) { const low = rests.at[e * 3]!, x = rests.at[e * 3 + 1]!; if (low < 0 || seen[low] !== i) { l = Math.min(l, x); r = Math.max(r, x); ys += rests.at[e * 3 + 2]!; yn++; } }
        for (let e = loads.first[k]!; e >= 0; e = loads.next[e]!) { const low = loads.at[e * 3]!; if (low < 0 || seen[low] !== i) { load += loads.at[e * 3 + 1]!; turn += loads.at[e * 3 + 2]!; } }
      }
      if (!yn) continue;
      const h = Math.max(0.5, my / m - ys / yn), going = mv / m / Math.sqrt(-this.P.gravity / h), at = load ? Math.max(l, Math.min(r, turn / load)) : mx / m, x = at + going;
      // Losing one loose piece off the top is a nuisance. Losing half the stack is the run. Weight the reading to match.
      const share = Math.min(1, (m / total) * 2.5), weight = 0.7 + 0.3 * share, p = P[i]!;
      // A round tampon has no width under it, so it always reads as going over. Lying still with nothing on it, it is not: hold it under the alarm until it rolls or something lands on it.
      const lying = group === 1 && p.kind === 'tampon' && p.pose === 0 && Math.abs(p.spin) < RULES.rolling;
      const theta = lying ? Math.max(0, tilt(x, l, r, h)) : tilt(x, l, r, h), lean = Math.min(lying ? RULES.lying : 1, risk(weight, theta));
      if (theta < 0) tips = Math.max(tips, weight);
      if (lean > worst || (worst === 0 && theta < spare)) { worst = Math.max(worst, lean); spare = theta; dir = Math.sign(x - (l + r) / 2); cx = x; cl = l; cr = r; }
      // The pile may only doze off by the stricter reading, by weight, so that nothing here can ever change where a piece ends up.
      const mass = tilt(mx / m + going, l, r, h), was = Math.min(lying ? RULES.lying : 1, risk(0.72 + 0.28 * share, mass));
      if (was > light || (light === 0 && mass < firm)) { light = Math.max(light, was); firm = mass; }
    }
    // Columns have 3 degrees where a wide footing has 9, and a storey that stands straight has nothing the matter with it. So the first degree is free, and the rest is stretched over the same scale.
    this.fold = null;
    for (const s of this.storeys()) {
      if (!this.fold || s.spare < this.fold.spare) this.fold = s;
      const weight = 0.7 + 0.3 * Math.min(1, (s.m / total) * 2.5), theta = (s.spare * RULES.thetaRef) / RULES.foldRef, lean = risk(weight, theta);
      if (theta < 0) tips = Math.max(tips, weight);
      if (lean > worst) { worst = lean; spare = theta; dir = s.dir; cx = s.x; cl = s.l; cr = s.r; }
    }
    const b = this.balance; this.firm = firm; this.tips = tips; this.slack = spare; this.strain += (light - this.strain) * (light > this.strain ? 0.4 : 0.07);
    this.leaning = dir || this.leaning; this.balance = { ...b, lean: worst, comX: cx, left: cl, right: cr, spare: Math.min(spare, this.fold?.spare ?? 90), supportedTop: top };
    return top;
  }
  /**
   * The other way a pile goes. A floor on a pair of columns is a hand's width from the end of what holds it up, and yet both columns can lean over together
   * under it, like the sides of a gate. So every storey that stands on nothing but upright tampons is asked again: how many degrees until its columns fold?
   * One folds when its load is past the edge of its foot, 6 mm out and 105 mm down. Together they go when the pushes of all of them, each by the load it bears, add up
   * to that. A storey that rests on anything else as well cannot go this way, because that holds it still. Reads the same contacts and loads as `weigh` and touches nothing.
   */
  private storeys(): Storey[] {
    const P = this.pieces, { up, rests, loads, com } = this, on = up.at, R = rests.at, L = loads.at, out: Storey[] = [], done = new Set<number>(), column = (i: number): boolean => { const p = P[i]!; return p.kind === 'tampon' && p.pose === 1 && Math.abs(1 - 2 * (p.rot.x * p.rot.x + p.rot.z * p.rot.z)) > 0.8; };
    for (let i = 0; i < P.length; i++) {
      if (up.first[i]! < 0 || done.has(i) || !P[i]!.supported || !column(i)) continue;
      // Everything that would travel with the floor on top of this one, and every other column that would have to lean for it.
      const legs = new Set([i]), floor = new Set<number>(), todo: number[] = [], over = (k: number): void => { for (let e = up.first[k]!; e >= 0; e = up.next[e]!) todo.push(on[e]!); };
      let held = false; over(i);
      while (todo.length && !held) {
        const k = todo.pop()!;
        if (floor.has(k)) continue;
        floor.add(k); over(k);
        for (let e = loads.first[k]!; e >= 0; e = loads.next[e]!) { const low = L[e * 3]!; if (L[e * 3 + 1]! > 0 && !floor.has(low)) { if (low < 0) held = true; else if (!column(low)) todo.push(low); else if (!legs.has(low)) { legs.add(low); over(low); } } }
      }
      for (const c of legs) if (c !== i && floor.has(c)) legs.delete(c);      // a column higher up travels with the floor. Its own storey is asked in its turn
      let push = 0, right = 0, left = 0, m = 0, mv = 0, mx = 0, l = Infinity, r = -Infinity;
      for (const k of floor) { m += P[k]!.spec.mass; mv += P[k]!.spec.mass * com[k * 3 + 2]!; }
      for (const c of legs) {
        done.add(c); held ||= floor.has(c);
        let f = 0, t = 0, y = 0, n = 0, foot = 0, feet = 0, a = Infinity, b = -Infinity; const tops = new Set<number>();
        for (let e = up.first[c]!; e >= 0; e = up.next[e]!) tops.add(on[e]!);
        for (const u of tops) {
          for (let e = loads.first[u]!; e >= 0; e = loads.next[e]!) if (L[e * 3] === c) { f += L[e * 3 + 1]!; t += L[e * 3 + 2]!; }
          for (let e = rests.first[u]!; e >= 0; e = rests.next[e]!) if (R[e * 3] === c) { y += R[e * 3 + 2]!; n++; }
        }
        for (let e = rests.first[c]!; e >= 0; e = rests.next[e]!) { const x = R[e * 3 + 1]!; a = Math.min(a, x); b = Math.max(b, x); foot += R[e * 3 + 2]!; feet++; }
        if (!f || !n || !feet) continue;
        const h = Math.max(0.3, y / n - foot / feet), x = t / f + (mv / m) / Math.sqrt(-this.P.gravity / h);
        push += f; right += (f * (b - x)) / h; left += (f * (x - a)) / h; mx += f * x; l = Math.min(l, a); r = Math.max(r, b);
      }
      if (held || !push) continue;
      out.push({ spare: (Math.atan(Math.min(left, right) / push) * 180) / Math.PI, m, dir: right < left ? 1 : -1, x: mx / push, l, r });
    }
    return out;
  }
  /**
   * From how near its edge the pile stands to how worried anyone should be. A pile that stands still, however near, is at most `still` of the way up and in lime: nothing but the next
   * piece can take it. The rest of the scale has to be earned. Either the lean is worse than the one she is used to and she can see something move, or some of it has been past its edge, and moving
   * so that it can be seen, for longer than a landing shakes it, or something already has nothing under it, or most of the tower has just gone and is about to be charged for. One piece going over is worth the first alarm by itself, however long the pile below it has been leaning, and so is one that slides: of the slides nothing else gave away, half ended in a loss once they had gone 2 cm, and more than eight in ten once they had gone 5. Until the warning is given the reading holds, because the pile left behind is steadier than ever.
   * A storey on columns goes another way: past its folding point it leans on by itself, at first so slowly that nobody sees it move, and then all at once. Three in four that are still past it after a landing's shake come down, so that alone is
   * the first alarm, and four degrees further it is red. Nothing else that creeps past an edge is a sign of much: one in eight.
   */
  private signal(): void {
    const b = this.balance, dt = 4 / this.P.hz, over = this.tips > 0 && this.stir > RULES.sways, clamp = (v: number): number => Math.max(0, Math.min(1, v)), spare = Math.max(-6, Math.min(12, this.slack));
    if (over) this.heft = this.tips;
    this.past = over ? Math.min(RULES.shock + RULES.sure, this.past + dt) : Math.max(0, this.past - 2 * dt);
    let loose = false, topple = 0, slide = 0, weight = 0, along = 0;
    for (const p of this.pieces) if (p.landed && !p.lost && !p.spent) { loose ||= !p.supported; slide = Math.max(slide, p.slid); const vx = (p.pos.x - p.prevPos.x) * this.P.hz; if (Math.hypot(vx, (p.pos.y - p.prevPos.y) * this.P.hz) > 0.6) { weight += p.spec.mass; along += p.spec.mass * vx; } if (Math.abs(p.spin) > RULES.tipping && (p.kind !== 'tampon' || p.pose)) topple = Math.max(topple, Math.abs(p.turned)); }      // a roller only rolls
    this.off = loose ? this.off + dt : 0;
    this.lately += (spare - this.lately) * 0.06;
    const worse = this.stir > RULES.news ? clamp((this.used - this.lately - 2.5) / 2.5) : 0, gone = this.heft * clamp((this.past - RULES.shock) / RULES.sure);
    let raw = RULES.still * b.lean + (1 - RULES.still) * Math.max(gone, 0.6 * worse);
    if (topple > RULES.topple) raw = Math.max(raw, Math.min(0.8, 0.6 + topple / 4));
    if (slide > RULES.slide) raw = Math.max(raw, Math.min(0.8, 0.6 + slide * 0.3));
    const folded = this.fold ? -this.fold.spare : -1;
    this.folds = folded > 0 ? this.folds + dt : Math.max(0, this.folds - 2 * dt);
    if (this.folds > RULES.shock) raw = Math.max(raw, 0.66 + 0.24 * clamp(folded / 4));
    if (this.warned && this.stir > RULES.sways) raw = Math.max(raw, 0.66);      // the fall is not over while what it left behind is still swaying
    if (this.off > 0.08 || (this.deep > 0 && !this.warned)) raw = Math.max(raw, b.danger, 0.88);
    // A pile at rest on the brink says so once and then settles back into lime. Any later and it is on its way, and nothing she can put on it brings it back.
    if (this.near < 0) this.near = b.lean < RULES.brinkOff ? Math.min(0, this.near + dt) : -RULES.brinkRest;
    else if (b.lean < RULES.brinkOff) this.near = 0;
    else if (b.lean > RULES.brink && this.stir < RULES.sways && (this.near += dt) > RULES.brinkAfter) { this.near = -RULES.brinkRest; this.swell = this.time; }
    const said = this.time - this.swell < RULES.brinkFor; this.mere = raw < RULES.alarmOn && (said || (this.mere && b.danger > RULES.alarmOn));      // on the way down as well
    if (said && this.mere) raw = RULES.brinkTo;        // only while nothing real is up there, so that whoever reads exactly this knows there is nothing else to it
    // She gets used to a worse lean in a second or two, sooner if nothing stirs, and to a better one at once.
    this.used += ((spare - this.used) * dt) / (spare > this.used ? 0.3 : this.stir > 0.05 ? 2 : 0.8);
    // Up at once, and down only after a moment at the top: a meter that twitches says nothing.
    this.sagging = raw < b.danger - 0.01 && !this.sinking ? this.sagging + dt : 0;      // nor while anything is on its way down
    b.raw = raw; b.danger += (raw - b.danger) * (raw > b.danger ? 0.4 : this.sagging > 0.2 || b.danger < RULES.still ? 0.13 : 0);
    // Which way. Once anything moves it is the way that goes, and until then the way the worst of it leans. The pointer, the camera and Pip all turn by this one, so it changes only when the other side has been
    // it for a moment, and in red only for something that really goes the other way: nobody can read an arrow that flickers.
    this.drift += ((weight ? along / weight : 0) - this.drift) * 0.3;
    const side = Math.abs(this.drift) > 0.15 ? Math.sign(this.drift) : b.danger < RULES.criticalOn ? this.leaning : b.dir;
    this.crossing = side && side !== b.dir ? this.crossing + dt : 0;
    if (!b.dir || this.crossing > RULES.turns) { b.dir = side; this.crossing = 0; }
  }
  private isWing(p: Piece, handle: number): boolean { const i = p.colliders.findIndex((c) => c.handle === handle); return i >= 0 && !!p.spec.parts[i]!.wing; }

  private watchAlarm(): void {
    const d = this.balance.danger, dt = 4 / this.P.hz, up = d > RULES.alarmOn, real = up && !this.mere;
    // A careful now turns her head and no more. It is no scare, however long it lasts, and the first alarm still rings for whatever comes after it.
    if (up && this.mere && !this.level && this.rang[0]! < this.swell) { this.rang[0] = this.time; this.events.push({ type: 'alarm', level: 1 }); }
    if (this.level < 1 && real) this.raise(1);
    if (this.level < 2 && d > RULES.criticalOn) this.raise(2);
    this.hot = real ? this.hot + dt : 0;
    const w = this.tellings.at(-1);
    if (w && this.time - w.last < RULES.scare && (d > RULES.criticalOn || this.hot > RULES.plain)) w.plain = Math.min(w.plain, this.time);
    this.calm = d < (this.level === 2 ? RULES.criticalOff : RULES.alarmOff) ? this.calm + dt : 0;
    if (this.level && this.calm > RULES.alarmHold) { this.level--; this.calm = 0; }
    // Every scare so far is over once the meter has come back down and whatever fell has come to rest. A tall one may still be going over too slowly to see, and nothing tells it from one that will stand: waiting while the
    // spare tilt shrank by 0.3 degrees a second also held up a third of those that stood, let through the slowest, and in 306 runs changed the end of none that such a lean brought down.
    if (!this.level && !this.warned) for (let i = this.tellings.length - 1; i >= 0 && this.tellings[i]!.done === Infinity; i--) this.tellings[i]!.done = this.time;
  }
  /**
   * She has been told something. What comes on the heels of the last word belongs to the same scare: two alarms and a cross inside three seconds are one thing going wrong, not three warnings.
   * Two crosses never are. The second is only given for something new, see `strike`.
   */
  private tell(cross: boolean): void {
    let w = this.tellings.at(-1);
    if (!w || this.time - w.last >= RULES.scare || (cross && w.cross)) this.tellings.push((w = { t: this.time, last: 0, plain: Infinity, cross: false, done: Infinity }));
    w.last = this.time; w.done = Infinity; if (cross) { w.cross = true; w.plain = Math.min(w.plain, this.time); }
  }
  /**
   * Did she know of this scare in time to do something before a fall that began then? One that was not over by then does not count: an alarm that never cleared, or a cross for the first piece of a pile that
   * never came to rest, is the start of that same fall, and the tower was past saving. One that cost nothing is forgotten after a while.
   */
  private counts(w: Telling, from: number): boolean { return w.done <= from && w.plain <= from && from - w.t > RULES.noticeSec && (w.cross || from - w.t < RULES.warnMemory); }
  private raise(level: 1 | 2): void {
    this.level = level;
    if (this.time - this.rang[level]! < RULES.alarmGap) return;    // still the same scare
    this.rang[level] = this.time; this.tell(false);
    this.events.push({ type: 'alarm', level });
  }

  private watchCollapse(top: number): void {
    const from = this.fallAt < 0 ? this.time : this.fallAt, gone = this.high - top;
    // Never lose without being told twice, in time to do something about it. The second time may be the trouble that led to this fall.
    const told = (): boolean => this.tellings.filter((w) => this.counts(w, from)).length >= 2;
    // Most of the tower went in this one fall. That is the end of it, whether or not the first piece over the side has already cost a warning: nobody wants to build on a stump.
    if (this.warned && this.fallAt >= 0 && gone > Math.max(RULES.ruinCm * CM, this.high * RULES.ruinFraction) && told()) { this.events.push({ type: 'collapse' }); this.finish('collapse'); return; }
    const fell = this.ref - top, slump = Math.max(RULES.slumpCm * CM, this.ref * RULES.slumpFraction), total = Math.max(RULES.collapseCm * CM, this.ref * RULES.collapseFraction);
    if (fell < slump) { this.below = this.deep = 0; return; }
    const dt = 4 / this.P.hz;
    this.below += dt; this.deep = fell > total ? this.deep + dt : 0;
    if (this.deep > 0.12) {
      this.events.push({ type: 'collapse' });
      this.ref = top; this.below = this.deep = 0;
      if (!this.warned && told()) this.finish('collapse'); else this.strike(null);      // otherwise it costs a warning, not the run, and nothing more if it has already cost one
    } else if (this.below > 0.5) { this.ref = top; this.below = this.deep = 0; }      // a storey lay down and stayed. The height is gone, which is enough: only a piece over the side is a warning
  }
  /**
   * One fall costs one warning, and nothing is handed out over a wreck. A fall is over when what is left of the pile has been still for a moment. It
   * begins when something in it starts to drop, which is well before anything is lost: from the top of a tall one that takes more than a second.
   */
  private watchRest(sinks: boolean): void {
    const hz = this.P.hz, since = this.time - this.wentAt;
    this.rest = this.stir < 0.15 ? this.rest + 1 : 0;
    if (sinks) { this.sank = this.tick; if (folding(this.pieces) > 0) this.gaveAt = this.time; if (++this.sinking > 0.05 * hz && this.fallAt < 0) { this.fallAt = this.time - 0.05; this.high = this.ref; } }
    else { this.sinking = 0; if (this.tick - this.sank > 0.5 * hz) this.fallAt = -1; }
    const quiet = this.rest > RULES.quiet * hz;
    if (this.warned && (quiet || (since > RULES.fallMost && this.fallAt < 0))) { this.warned = false; this.ref = Math.min(this.ref, this.balance.supportedTop); this.below = this.deep = 0; for (const p of this.pieces) p.spent ||= p.stood - p.pos.y > 0.5; }      // it has been paid for: the height it took, and whatever it left hanging off the side or propped against it
    if (quiet || this.time - this.since > RULES.wreckMost) this.wreck = false;
    if (this.owes && !this.wreck) { this.owes = false; if (!this.held && !this.over) this.takeNext(); }
  }
  /** Is what is left of the pile on the move? */
  private moving(): boolean { return this.pieces.some((p) => { if (!p.landed || p.lost) return false; const v = p.body.linvel(), w = p.body.angvel(); return Math.max(Math.hypot(v.x, v.y, v.z), Math.hypot(w.x, w.y, w.z) / 2) >= 0.15; }); }
  /** What is left of the pile may be on the move, so the next piece can wait. */
  private crash(on: boolean): void { if (on && !this.wreck) { this.wreck = true; this.since = this.time; } }
  /** The next piece, now, or if a storey was already giving way when this one landed, as soon as that is over. */
  private give(): void { this.crash(this.fallAt >= 0 && folding(this.pieces) > 0); this.owes = this.wreck; if (!this.wreck && !this.held && !this.over) this.takeNext(); }

  private lose(p: Piece): void {
    p.lost = true;
    this.unleash(p);
    if (p === this.active) this.active = null;
    if (this.over) return;
    if (p.spent) { if (!this.held) this.give(); return; }                // left over from a fall that has had its warning
    // One piece that slipped off a pile that never stirred costs no time at all.
    if (!this.warned) this.crash(this.moving());
    if (!this.held) this.give();
    this.strike(p);
  }
  private strike(p: Piece | null): void {
    if (this.warned) return;           // everything that goes over in one fall is one mistake
    this.warned = true; this.crash(this.moving()); this.wentAt = this.time;
    // And so is everything that goes before the trouble that cost the last cross is over: it was past saving when she was told. A tower or a storey always. One piece at a time only if she had let it go before that
    // cross, for one put down since is a new mistake, and only if it began to go within `fallMost` of it, or a pile that never comes to rest could be thrown away for nothing. So a tower can cost her the second cross but never the third: with two that count she has been told twice, and it ends the run as what it is.
    const from = this.fallAt < 0 ? this.time : this.fallAt;
    if ((!p || this.gaveAt >= from || (p.order <= this.put && from - this.lastStrike < RULES.fallMost)) && this.tellings.some((w) => w.cross && !this.counts(w, from))) return;
    this.lastStrike = this.time; this.put = this.order;
    // Only a tall tower can still end the run before it comes to rest from this, and only if she had been told twice before it began: this cross does not count for it. Any other gets its cross at once.
    const tall = (this.fallAt < 0 ? this.ref : this.high) > RULES.openCm * CM, open = tall && this.tellings.filter((w) => this.counts(w, from)).length >= 2;
    this.tell(true); this.strikes++; this.streak = 0; this.director.relief = true;
    this.events.push({ type: 'strike', strikes: this.strikes, piece: p, open });
    if (this.strikes >= RULES.strikes) this.finish('strikes');
  }
  private finish(reason: 'collapse' | 'strikes'): void {
    if (this.over) return;
    this.over = true; this.owes = false;
    this.events.push({ type: 'over', reason });
    const h = this.held;
    if (h && this.shown !== null) { h.y = this.shown; this.mine = this.enter(h, 0); this.unleash(this.mine); this.mine.lost = true; }
    this.held = null;
    if (reason === 'collapse' || folding(this.pieces) > SHOW.going) this.fall(); else if (this.mine) this.slips(this.mine);
  }

  // ---- after the verdict ---------------------------------------------------------------------------------------
  // The run is over and the score is fixed. Nothing from here on can be won or lost, so it may be a show.
  /** A third warning with the tower still up. If it goes after all it goes properly, and by the same line that calls a collapse. */
  private watchEnd(top: number): void { if (this.ref - top > Math.max(RULES.collapseCm * CM, this.ref * RULES.collapseFraction) || folding(this.pieces) > SHOW.going) this.fall(); }
  /** The tower is still up, but she has let go of everything: what she was holding jumps out of her hand towards the player and goes by in front of the pile, touching nothing. */
  private slips(p: Piece): void {
    const s = Math.sign(p.pos.x) || 1, v = toEngine(s * 0.8, 1.5, 5), w = toEngine(3, s * 1.5, s * -2);
    p.body.setAngularDamping(0.35); p.body.setLinvel(v, true); p.body.setAngvel(w, true);
  }
  /** How far to either side of the middle, along the screen, a piece may come to rest. */
  get room(): number { return SHOW.room + SHOW.more * Math.min(1, this.pieces.length / 80); }
  /**
   * The tower goes over. Every piece is let out of the plane of play, loses its grip on its neighbours and gets one push of its own: up, out and turning, no two
   * neighbours the same way, hardest above the break. The sideways part is worked out from how long it will be in the air, so it comes down in the picture.
   * After that they are ordinary bodies falling. Nothing is steered but by the air, see `fly`.
   */
  private fall(): void {
    const { R, pieces, mine } = this, g = -this.P.gravity, dice = rng(this.tick), lie = Math.sin(SHOW.yaw), up = Math.cos(SHOW.yaw), room = this.room;
    this.flown = true; this.flownAt = this.tick; this.asleep = false; this.active = null; this.was = new Float32Array(pieces.length * 4);
    // Falling needs none of the care that standing does. A quarter of the solving looks the same and spares a slow phone in the busiest second of the game.
    const ip = this.world.integrationParameters; ip.numSolverIterations = 2; ip.numInternalPgsIterations = 4; ip.maxCcdSubsteps = 1;
    let low = Infinity, high = 0.5, longest = 0;
    for (const p of pieces) if (!p.lost) { high = Math.max(high, p.pos.y); if ((p.prevPos.y - p.pos.y) * this.P.hz > 0.6) low = Math.min(low, p.pos.y); if (p.kind === 'tampon' && (!this.last || p.pos.y > this.last.pos.y)) this.last = p; }
    if (low > high * 0.7) low = high * 0.3;
    // She was about to put one more on top, and she is looking straight at it. So it goes too, and a tampon is the one that goes up like a cork.
    if (mine?.kind === 'tampon' && mine.pos.y > 0) this.last = mine;
    /** Seconds until something thrown up this fast from this high is on the floor. */
    const airborne = (y: number, v: number): number => (v + Math.sqrt(v * v + 2 * g * Math.max(0.1, y + BASE.height))) / g;
    for (const last of [false, true]) for (const p of pieces) {
      if ((p === this.last) !== last) continue;
      const gone = p.pos.y < -BASE.height + 0.6 && p.lost, own = SHOW.up[p.kind] * (p === mine ? SHOW.hand : 1), h = Math.max(0, Math.min(1, p.pos.y / high)), hard = p.pos.y < low - 0.05 && p.supported ? 0.3 : 1;
      this.unleash(p); p.lost = true; p.supported = false;
      for (const c of p.colliders) { c.setFriction(SHOW.grip); c.setFrictionCombineRule(R.CoefficientCombineRule.Average); c.setRestitution(last ? SHOW.spring : SHOW.bounce[p.kind]); c.setRestitutionCombineRule(R.CoefficientCombineRule.Max); c.setCollisionGroups(last ? CLEAR : CROWD); }
      p.body.setLinearDamping(SHOW.air[p.kind]); p.body.setAngularDamping(0.35);
      if (gone) continue;                                                // it has been lying on the floor since an earlier slip
      let vy = hard * own * (0.2 + 0.7 * h + 1.1 * dice()), t = airborne(p.pos.y, vy);
      if (last) { t = Math.max(1.1, longest) + SHOW.late; vy = (g * t) / 2 - (p.pos.y + BASE.height) / t; } else longest = Math.max(longest, t);
      // Neighbours can only part along the face they share, so that is the way each is thrown: round the compass by the golden angle, so no two that touched go the same way.
      const way = p.id * 2.39996 + dice() * 0.5, far = SHOW.shear * (0.5 + 0.5 * dice()) * hard * (last ? 0 : 1), e = rotate(p.rot, p.kind === 'tampon' ? [Math.cos(way), 0, 0] : [Math.cos(way), 0, Math.sin(way)]);
      const u = p.pos.x * up - p.pos.z * lie, to = last ? room * 0.4 * (u > 0 ? -1 : 1) : Math.max(-room, Math.min(room, u * 0.6 + Math.cos(way * 1.7) * room * 0.6 * hard)), deep = last ? SHOW.front : Math.max(p.pos.z, SHOW.front * hard * dice());
      const push = SHOW.drag / (1 - Math.exp(-SHOW.drag * t)), along = (to - u) * push, near = (deep - p.pos.z) * push;
      const v = toEngine(along * up + near * lie + e[0] * far, vy + Math.abs(e[1]) * far * 0.6, near * up - along * lie + Math.max(-0.4, e[2]) * far);
      // Most turn their printed side to the player, whichever way up they were standing, so a pad on its edge opens like a page instead of spinning like a wheel.
      const face = rotate(p.rot, p.kind === 'tampon' ? [1, 0, 0] : [0, 1, 0]), turn = SHOW.spin[p.kind] * (hard < 1 ? 0.3 : 1), open = (dice() < 0.2 && p !== mine ? -1 : 1) * turn * (0.4 + 0.6 * dice());
      const w = toEngine(open * face[1], turn * (dice() - 0.5) - open * face[0], turn * 0.7 * (dice() - 0.5));
      p.body.setLinvel(v, true); p.body.setAngvel(w, true);
      this.was.set([v.x, v.y, v.z], p.id * 4);
    }
    this.events.push({ type: 'fall' });
  }
  /** One piece, one tick. Air that thickens towards the edges of the picture keeps the pile in it, and a sudden change of speed is a knock. */
  private fly(p: Piece, v: Vec): void {
    const w = this.was, i = p.id * 4, h = 1 / this.P.hz, jolt = Math.hypot(v.x - w[i]!, v.y - w[i + 1]!, v.z - w[i + 2]! - this.P.gravity * h);
    if (jolt > SHOW.felt && this.tick - w[i + 3]! > SHOW.gap * this.P.hz) { w[i + 3] = this.tick; this.events.push({ type: 'hit', piece: p, force: Math.min(1, (jolt * p.spec.mass) / 12) }); }
    const c = Math.cos(SHOW.yaw), s = Math.sin(SHOW.yaw), room = this.room, u = p.pos.x * c - p.pos.z * s, out = v.x * c + v.y * s, over = Math.abs(u) - room, side = Math.sign(u), deep = p.pos.z - SHOW.front;
    let dx = -v.x * SHOW.drag * h, dz = v.y * SHOW.drag * h;
    if (p.pos.y < 0.6 - BASE.height || (Math.abs(v.z) < 0.5 && !(over > 0))) dx = dz = 0;                // it is lying on something, and that is what holds it
    if (p === this.last && v.z < 0 && w[i + 2]! >= 0) for (const c of p.colliders) c.setCollisionGroups(ALL);      // the top of its flight
    if (over > 0 && p.pos.y > 0.5 - BASE.height) { const a = -side * (over * 26 + Math.max(0, out * side) * 9) * h; dx += a * c; dz -= a * s; }
    if (deep > 0) dz -= (deep * 26 + Math.max(0, -v.y) * 9) * h;
    if (dx || dz) p.body.setLinvel((v = { x: v.x + dx, y: v.y - dz, z: v.z }), true);
    w[i] = v.x; w[i + 1] = v.y; w[i + 2] = v.z;
  }

  drain(): SimEvent[] { const e = this.events; this.events = []; return e; }
  free(): void { this.world.free(); }
}
