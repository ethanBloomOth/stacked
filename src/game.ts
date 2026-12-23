import * as RAPIER from '@dimforge/rapier3d';
import { Quaternion } from 'three';
import { engine } from './boot/engine';
import { instantiateRapier } from './sim/rapier-glue';
import type { Deal } from './sim/director';
import { StackSim, folding, type Held, type Piece, type Rapier, type SimEvent } from './sim/world';
import { CM, RULES } from './sim/params';
import { DIM, SPECS, type Kind } from './sim/pieces';
import type { Loader, Task } from './boot/loader';
import { Stage } from './render/stage';
import { PERCH, Rig } from './render/camera';
import { Products } from './render/products';
import { Room, type Photo } from './render/room';
import { Fx, HOP, Weight, falling, foot, hoist, sure, tidy } from './render/fx';
import { Inset } from './render/inset';
import { Sound } from './audio/engine';
import { Ear, met } from './audio/ear';
import { Input } from './input';
import { Hud } from './ui/hud';
import { Pip } from './ui/pip';
import { Screens, type Beat } from './ui/screens';
import * as copy from './ui/copy';
import look from './ui/app.css?inline';                  // inside the game's own file, so it cannot be lost or late on its own

const BEST = 'stacked.best';
const readBest = (): number => { try { return Number(localStorage.getItem(BEST)) || 0; } catch { return 0; } };
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const PUSH = 0.8;                     // the speed the simulation lets go with
const BEAT = 0.07;                    // seconds after a contact that belong to the contact alone
const SEEN = 0.2;                     // and by now the next piece has been on screen a tenth of a second, so a tap can be meant for it, and a nod to the last one comes too late
const AFTER = 0.13;                   // seconds a clean landing's ring has to itself before the next outline sets off towards it
const ROUND = DIM.tampon.radius * CM;  // a tampon's rolling is heard by how fast it turns, so one that is only carried along by the pile makes no sound
const STIR = 0.08;                    // world units a second. A pile creaks while something in it moves faster than this. One that leans and holds does so in silence
/** How far above its own middle each piece in the hand is drawn, pose by pose. A pad leans back to show its face, so its far edge is the highest thing about it. */
const CREST: Record<Held['kind'], number[]> = { pad: [0.42, 0.55], liner: [0.24, 0.45], tampon: [0.16, 0.54, 0.13] };
const DIP = 0.09;                     // seconds a tapped piece only sinks in the hand, 5 mm, before it falls. The second tap of a quick pair catches it there. A piece that was held or dragged goes at once
const HUSH = 0.1;                     // and then it falls this long in silence, so a tap that turns out to be a turn never says it dropped
const STALE = 0.8;                    // a piece let go of this long before it arrived waited for a fall to end. It stays where it was aimed, but nothing lets go by itself
const WAIT = 0.2, STAMP = 1.2, OPEN = 3.5;        // seconds before a warning is given, in case the tower is about to fold as well, and the most it is held back while it does. If that fall may yet end the run it waits until the pile has made up its mind, so many seconds of the tower's own time at most
const LANDS = 0.5;                    // seconds its cross takes to come down. The meter stays red under it, however calm the pile already is
const UNEASY = 0.45;                  // from here up the tower has to be at rest as well, and not past its edge, before anyone is glad of anything
const HEED = 0.4;                     // seconds the meter has to stay swollen before she says a word about it. Half the swells that come to nothing are over by the time she would open her mouth
const GLAD = 1.8;                     // seconds she is pleased for
const FRESH = 2;                      // seconds a bonus may wait for the pile to stand better. After that it is old news, and only counted
const PROUD = 5;                      // and how long her word about the end of the wall may. There is only one of those in a run
const BREATH = 0.5;                   // seconds the meter has to be down again before the height moves on: a pad stalls for as long halfway over
const STANDS = 0.3;                   // seconds a tampon that has earned its bonus has to go on standing before anyone is told
const ALONE = 1;                      // and before anything but bad news follows it: the cross has landed and been read, or the meter has been down again for as long
const REBUILD = 12;                   // cm. A fall that takes this much is one to come back from
const CLEAR = 0.35;                   // seconds a warning has to itself. If a good part of the tower lands in them, that is heard as soon as they are over
const FOLDS = 0.3, HALF = 0.5, LONG = 1.6;       // this much of the stack dropping at once is a tower folding, and it is shown at half speed, for so many seconds at most: the same ticks, slower
/** The fall, seconds after everything has been thrown. Time all but stops while it hangs, the crash waits for the first real weight to come down, and the wall for the last of it. */
const FALL = { pop: 0.07, slow: 0.22, hang: 0.42, crash: 0.5, late: 1.6, least: 2.2, after: 0.55, tail: 0.8, few: 5, fast: 3, most: 3.9, peek: 0.75, cross: 0.09 };
/** Seconds of the show nobody can tap away: after the crash, or after the third cross when the tower stays up. And how close together taps have to be to belong to one beat: one that began while she was playing is not an answer to anything that has happened since. */
const SKIP = { crash: 0.4, cross: 1, beat: 0.45 };
const SHUT = 0.3;                     // seconds the end screen's wall takes to come down. The pile goes on falling behind it until then
const buzz = (p: number | number[]): void => { try { navigator.vibrate?.(p); } catch { /* not on this phone */ } };

/** Everything is off the network by now. `work` is the last of the bar, and it moves only when a step of this is really over. */
export async function start(loader: Loader, work: Task, wall: Photo): Promise<void> {
  const app = document.getElementById('app')!;
  let sofar = 0, seen = 0;
  /** `share` is how much of the whole that step took, in hundredths, timed on a slowed-down Android. After every one the page may breathe, and a slow phone is made to: the bar is never more than one step behind. */
  const did = async (share: number): Promise<void> => {
    loader.advance(work, (work.bytes * (sofar += share)) / 100);
    if (performance.now() - seen > 90) { await new Promise<void>((r) => { requestAnimationFrame(() => r()); setTimeout(r, 100); }); seen = performance.now(); }      // no frames come while she is in another app, but the loading goes on
    await frame();
  };
  document.head.append(Object.assign(document.createElement('style'), { textContent: look }));
  const stage = new Stage(app);
  const audio = new Sound(), ear = new Ear(), heard = (k: Kind, force: number, floor: boolean): void => audio.knock(k, force, false, floor); await did(5);
  const [products, room] = await Promise.all([
    Products.prepare(loader)().then((p) => did(1).then(() => p)),
    Room.prepare(wall).then((r) => did(8).then(() => r)),
    loader.fetch(engine.url, loader.task(0)).then((b) => instantiateRapier(b)).then(() => did(3)),
  ]);
  const jobs = audio.jobs();
  for (let i = 0; i < jobs.length; i++) { jobs[i]!(); if (i % 6 === 5) await did(2.3); }

  const fx = new Fx(), rig = new Rig(stage), hud = new Hud(app), pip = new Pip(app), screens = new Screens(app);
  const her = pip.el.querySelector('img')!; her.src = document.querySelector<HTMLImageElement>('#boot .pip')!.src; await her.decode();      // the picture already on screen, so she can step in on any frame
  const weight = new Weight((p, strength) => products.impact(p, strength));
  stage.scene.add(room.group, products.group, fx.group);
  await did(8); stage.scene.environment = room.environment(stage.renderer);
  products.dress(stage.scene.environment); await did(6); await products.shoot(stage.renderer, () => did(0.85));
  hud.thumbs = (k, p) => products.thumb(k, p);
  const inset = new Inset(stage); let box = Inset.rect();
  addEventListener('resize', () => { box = Inset.rect(); });
  hud.voice = pip; screens.onIdle = (line) => pip.say(line);
  const v = rig.look.clone(), onScreen = (x: number, y: number, z: number): void => { v.set(x, y, z).project(stage.camera); v.x = ((v.x + 1) / 2) * stage.width; v.y = ((1 - v.y) / 2) * stage.height; };
  // Bonus centimetres slide the ruler down the stack, so its top always reads as the score.
  const yOf = (cm: number): number => { onScreen(0, (cm - bonus) * CM, 0); return v.y; };
  /** What the piece in the hand and its outline cover of the screen, for the ruler and the record: the left edge, the top and bottom of each, the right edge. The camera looks from one side, so every corner counts. */
  const cover = [0, 0, 0, 0, 0, 0];
  const span = (h: Held): number[] => {
    const e = sim.size, { hz } = foot(h), c = CREST[h.kind][h.pose]!, y = h.y + hoist(h) - drawn - tuck;
    cover[0] = cover[1] = cover[3] = 1e4; cover[2] = cover[4] = cover[5] = -1e4;
    for (let i = 0; i < 16; i++) {
      const at = i & 8 ? 3 : 1, up = i & 4;
      onScreen(x + (i & 1 ? e.right : e.left), at > 1 ? h.ghostY + (up ? e.hi : e.lo) : y + (up ? c : -c), i & 2 ? hz : -hz);
      cover[0] = Math.min(cover[0]!, v.x); cover[5] = Math.max(cover[5]!, v.x); cover[at] = Math.min(cover[at]!, v.y); cover[at + 1] = Math.max(cover[at + 1]!, v.y);
    }
    return cover;
  };

  let sim = fresh();
  let mode: 'title' | 'play' | 'fall' | 'end' = 'title';
  let acc = 0, last = 0, clock = 0, pace = 1, endIn = 0, x = 0, vx = 0, best = readBest(), told = false, gauge = 0, still = 0, hello = 0, bob = 0, nod = 0, bonus = 0, big = 0, stirred = -9;      // `big`: until when the milestone's line has the floor

  // A warning that is still being held back and since when, how many crosses are lit, when the run ended and the tower went, when it crashed, when anything heavy last hit, how much is hitting now, and what is left of the show.
  let owed: { strikes: number; x: number; open: boolean; at: number } | null = null, owedAt = 0, lit = 0, ended = 0, fell = 0, crashed = 0, knocked = 0, downAt = 0, din = 0, foldAt = -9, folds = -9, stamped = -9, peeks = false, sorry = false, skip = false;
  let uneasy = 0, ripe = 0, earned = 0, glad = -9, swelled = -9;      // since when the meter has been swollen with nothing said about it, from when a bonus may be shown, when it was earned, when she was last pleased, and when the meter was last swollen
  let owing = false, passed = 0;     // whether the number is behind the score, and when the wall ended, while she has not had her say about it
  let lost = 0;                      // how high the tower was before the last big fall, until she is back up there
  let slammed = 0, slamAt = -9;      // how much of the pile came down in the last slam, and when
  let treat: SimEvent & { type: 'bonus' } | null = null, spoilt = false;      // a bonus she has not been shown yet, and whether a warning has come first: then it is only counted
  let pressed = -9, beat = -9;      // when the glass was last touched, and when that run of touches began

  // The thumb is never told to wait. Whatever it does while the last piece is still falling or settling is kept, and given
  // to the next piece the moment there is one: `lift` 1 is a quick tap that may yet become a turn, 2 is let go for good.
  // Every fall begins in the hand, `air` seconds of it so far, `from` this height, so it moves on the very next frame. It
  // need not ask whether the pile is ready: the simulation takes a new piece long before a fall could reach it. `dip` is how much of `air` goes by first, for a tap made at `since`. `grip` is the hand's piece as it is drawn, turning.
  // `ahead` is aim for a piece that is not in the hand yet, `sent` the aim of one that was let go before it even arrived.
  let dealt: Deal | null = null;                                    // what the card shows
  let lift: 0 | 1 | 2 = 0, since = 0, air = 0, dip = 0, tip = 1, from = 0, drawn = 0, tuck = 0, blown = false, coming = false, hand: Held | null = null, grip: Held | null = null;
  const ahead = { x: 0, turns: 0 }, sent = { x: 0, turns: 0 }, none = { x: 0, turns: 0 };
  let hush = 0, wait = 0, was = 0, before = 0, worst = 0, shown = 0, slid = false, kept = 0, cut = 0, landed: Piece | null = null;      // `kept` is where the piece in the hand was aimed, `cut` where there was room for it
  const aim = {} as Held, turned = new Quaternion();

  function fresh(): StackSim { return new StackSim(RAPIER as unknown as Rapier, seed()); }
  /**
   * Every piece in every pose falls once here, unseen, and one goes over the side. A tampon must be first: the browser tunes the
   * engine to the shapes it has met, and tuned on boxes alone it had to start over, 40 ms on a slow phone, at the first round one.
   */
  async function rehearse(rest: () => Promise<void>): Promise<void> {
    const dry = fresh();
    for (const [kind, pose, x] of [['tampon', 0, 0], ['tampon', 0, RULES.reach], ['tampon', 2, 0], ['tampon', 1, 0], ['pad', 0, 0], ['liner', 0, 0]] as const) {
      while (!dry.canDrop && !dry.over) dry.step();
      if (dry.over) break;
      Object.assign(dry.held!, { kind, pose, rot: SPECS[kind].poses[pose] }); dry.moveTo(x); dry.drop();
      for (let t = 0; t < 80; t++) { dry.step(); if (t % 20 === 19) await rest(); }
    }
    dry.free();
  }
  function seed(): number { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0]!; }

  const input = new Input(app, {
    grab: () => audio.unlock(),
    at: meant, aim: point,
    slide: (dx) => { slid = true; point(aimed() + dx * rig.perPixel * 1.12); kept = cut; return aimed(); },
    turn: (back) => {
      if (lift === 1) { if (blown) audio.caught(); lift = 0; air = 0; blown = false; if (!hand || hand !== sim.held) Object.assign(ahead, sent); if (back !== undefined) point(back); }
      if (mine()) { const to = meant(); sim.rotateHeld(); point(to); } else ahead.turns++;
    },
    unturn: () => { if (mine()) { const to = meant(); sim.rotateHeld(-1); point(to); } else ahead.turns = Math.max(0, ahead.turns - 1); },
    // One can wait at a time. A lift too many is ignored, aim and all.
    lift: () => { buzz(6); if (!mine()) { if (!lift) Object.assign(sent, ahead); Object.assign(ahead, none); } if (!lift) { lift = 1; since = clock; } },
    release: () => { if (lift) lift = 2; },
    miss: () => { if (mine()) nod = 0.16; },                  // it does nothing, but the piece felt it
    ready: (seen) => !!sim.held && !lift && (!seen || hush > SEEN),
  });
  function aimed(): number { return mine() ? hand!.x : ahead.x; }
  /** The same, or where it was meant to be if a turn left it too long to stand there. The next turn gives that place back, unless the thumb has moved it since. */
  function meant(): number { return mine() && hand!.x === cut ? kept : aimed(); }
  /** Aims the piece in the hand, or the next one. */
  function point(to: number): void { if (mine()) { sim.moveTo(to); kept = to; cut = hand!.x; } else { const most = sim.reach(sim.next); ahead.x = clamp(to, -most, most); } }
  /** There is a piece in the hand and it has not been let go of. */
  function mine(): boolean { return !!hand && hand === sim.held && !lift; }
  function forget(): void { input.cancel(); lift = 0; air = 0; drawn = 0; blown = false; Object.assign(ahead, none); }
  /** The phone was turned or put away. A finger still down is forgotten. What it had already let go of was let go of for good, and falls on from where it had got to. */
  function pause(): void { input.cancel(); Object.assign(ahead, none); if (lift) lift = 2; last = 0; }
  /** Runs before each frame's physics: takes up a new piece, and moves on one that has been let go. */
  function hands(dt: number): void {
    if (sim.held !== hand) {
      hand = sim.held; grip = null; tip = 1; kept = cut;
      if (hand) { const a = lift ? sent : ahead; if (lift && clock - since > STALE) { lift = 0; Object.assign(ahead, none); } for (; a.turns > 0; a.turns--) sim.rotateHeld(); slid = a.x !== 0; if (slid) sim.moveTo(a.x); a.x = 0; grip = Object.assign(Object.create(hand) as Held, { rot: new Quaternion().copy(hand.rot as Quaternion) }); }
    }
    if (!hand || !lift || coming) return;
    if (!air) { from = hand.y - tuck; tuck = 0; dip = lift === 1 ? Math.max(0, DIP - (clock - dt - since)) : 0; }      // a tap that has waited for its piece has waited enough
    air += dt;
    if (!blown && air > dip + (lift === 1 ? HUSH : 0)) { blown = true; audio.whoosh(hand.kind, air - dip); }
  }
  /** How far below its place a piece has to wait, so that it is never behind the number. After a tall landing, and at the start of a run, the camera is still on its way. */
  function under(h: Held): number { return Math.max(0, h.y + hoist(h) + CREST[h.kind][h.pose]! - rig.ceiling); }
  /** How far a piece has come down, `t` seconds after it was let go. It sinks at half the speed it will leave the hand with. */
  function fall(t: number): number { const f = Math.max(0, t - dip); return hand ? Math.min(sunk(Math.min(t, dip)) + PUSH * f - (sim.P.gravity / 2) * f * f, Math.max(0, hand.y - hand.ghostY - 0.03)) : 0; }
  function sunk(t: number): number { return (PUSH / 2) * t; }
  /** Nothing can call it back any more: it was let go for good, or it is about to touch. */
  function gone(dt: number): boolean { return !!hand && air > 0 && sim.canDrop && ((lift === 2 && air >= dip && turned.angleTo(grip!.rot as Quaternion) < 0.02) || fall(air + dt) > hand.y - hand.ghostY - 0.1); }
  /**
   * The simulation takes it over where the fall has got to and as fast as it is going, just as if it had been there since
   * the lift. Pieces are drawn between their last two ticks, so it joins with both, and the eye sees one unbroken fall.
   */
  function join(): void {
    const h = 1 / sim.P.hz, t = air + h - acc, y = hand!.y, then = y - fall(t - h), v = PUSH - sim.P.gravity * Math.max(0, t - dip);
    weight.hold(y - sunk(dip), y - sunk(dip) - hand!.ghostY);
    hand!.y = y - fall(t); sim.drop(v); acc -= sim.late;      // the sim takes a tampon over up to half a tick further on, or back, and the clock goes with it
    const p = sim.pieces.at(-1)!;
    p.prevPos = { x: p.pos.x, y: then - v * sim.late, z: 0 };
    lift = 0; air = 0; drawn = 0; blown = false;
    weight.update(sim.pieces, acc / h, 0); products.sync(weight.shown, acc / h, 0);
  }
  /** A clean landing is called as soon as it is as good as certain, while the cotton is still down. A doubtful one waits for the verdict. No `streak` is a nod: well placed, on a tower that leans too far to be clean. */
  function cheer(p: Piece, streak: number): void { landed = null; wait = Math.max(wait, hush + AFTER); audio.clean(streak); fx.clean(p, streak); }

  /** Shadows are drawn for a strip as wide as a stack. A fallen pile is nearly twice that, and past the edge of the strip everything is flat, evenly lit white. */
  const lamp = room.key.shadow.camera, strip = lamp.right;
  function light(half: number): void { lamp.left = -half; lamp.right = half; lamp.updateProjectionMatrix(); }

  function begin(): void {
    audio.unlock(); audio.altitude(0);
    sim.free(); sim = fresh(); products.clear(); fx.reset(); room.reset(); hud.reset(); hud.record(best); hud.show(true);
    hud.next((dealt = sim.next).kind, dealt.pose); hud.strikes(0);
    light(strip); weight.clear(); forget(); hand = grip = landed = null; hush = shown = 0; wait = 0.2; slid = false; coming = true;
    if (mode === 'title') pip.move();
    mode = 'play'; stage.retry(); rig.cut('play'); acc = 0; pace = 1; x = still = 0; owed = treat = null; spoilt = false; lit = ended = fell = crashed = knocked = downAt = din = slammed = lost = uneasy = ripe = passed = 0; folds = foldAt = stamped = slamAt = glad = swelled = -9; peeks = sorry = skip = owing = false; told = false; bonus = gauge = 0; input.start(); pip.show(true); pip.mood('idle', 0);
    clearTimeout(hello); hello = window.setTimeout(() => { if (mode === 'play') hud.say(pick(copy.OPEN)); }, 900);
  }
  screens.onStart = begin; screens.onAgain = begin; screens.onMute = (m) => audio.setMuted(m);

  function on(e: SimEvent): void {
    switch (e.type) {
      case 'rotate': audio.tap(); break;
      case 'drop': pip.mood('watching', 900); break;
      case 'land': {
        const k = e.piece.kind;
        audio.land(k, e.impact, HOP, met(sim.pieces, e.piece, e.x, e.y), Math.min(1, sim.best / 20)); weight.land(e.piece, e.impact); fx.land(e.x, e.y, e.piece, e.impact);
        rig.thump(e.impact * e.piece.spec.mass); buzz(k === 'pad' ? 16 : k === 'liner' ? 5 : [7, HOP * 1000 - 7, 4]);
        landed = e.piece; before = was; hush = worst = shown = 0; wait = 0.2; slid = false; break;
      }
      case 'settle':
        if (landed === e.piece) { if (e.clean) cheer(e.piece, e.streak); landed = null; }
        break;
      case 'bonus': earned = clock; if (e.reason === 'hero') ripe = clock + STANDS; treat = treat ? { ...e, cm: treat.cm + e.cm, reason: 'streak' } : e; break;      // two at once are one, and then no remark that counts them
      case 'height': tally(); break;
      case 'alarm': before = -1; if (e.level === 2) { uneasy = 0; audio.alarm(); buzz([20, 40, 20]); pip.mood('braced', 1600); if (clock - stamped > ALONE) hud.say(pick(copy.CRITICAL)); } else { buzz(12); pip.mood('nervous', 1600); uneasy = clock; } break;
      case 'strike': uneasy = 0; owed = { strikes: e.strikes, x: e.piece?.pos.x ?? sim.balance.dir, open: e.open, at: sim.time }; owedAt = clock; break;
      case 'milestone': audio.milestone(); audio.altitude(1); fx.milestone(sim.best); rig.lift(); passed = clock; if (steady()) proud(); break;      // the wall ends whatever the tower is doing. What she makes of it waits until it stands
      case 'collapse': break;            // it is felt when the weight of it lands
      case 'over': mode = 'fall'; ended = clock; endIn = 1.9; uneasy = 0; input.enabled = false; forget(); fx.unaim(); rig.cut('fall'); pip.mood('unimpressed', 4000); break;
      // The tower goes. Whatever warning led up to it is swallowed: every cross that is left comes down at once instead, and says why it is over.
      // Too late for a show if the wall is already on its way down in front of it: the run has been called, and she is by the verdict.
      case 'fall': products.loosen(); if (mode === 'end') break; fell = clock; owed = null; rig.cut('fall', true); rig.rattle(1); light(sim.room + 0.9); audio.fall(); fx.collapse(sim.pieces); buzz([60, 40, 120]); pip.say(''); pip.mood('collapse', FALL.peek * 900); break;      // saying nothing also drops a cry still waiting its turn: it was for a tower that stood
      case 'hit': {
        const f = e.force; din += f; if (e.piece === sim.last) downAt ||= clock; else if (f > 0.3) knocked = clock;
        audio.knock(e.piece.kind, f, e.piece === sim.last); fx.knock(e.piece, f); if (f > 0.3) rig.thump(f * 0.5); break;
      }
    }
  }
  /** The tower starts to fold. A remark about the last warning is old news, and nobody stands about. */
  function going(): void { pip.mood('braced', 1600); if (clock - stamped < 2.4) hud.say(pick(copy.CRITICAL)); }
  /** The fall that cost a warning may yet be the end of the run: a tall tower is still red and still moving, and nobody can say which it will be. */
  function torn(): boolean { return owed!.open && sim.time - owed!.at < OPEN && sim.balance.danger >= RULES.criticalOn && sim.stir > RULES.sways; }
  /** Centimetres she has been given and not been shown. */
  function unseen(): number { return treat ? treat.cm : 0; }
  /** A first alarm has rung. The meter may twitch, but she only speaks when it means something, and then even over the wall coming down. If it goes back while she draws breath, it was nothing. */
  function fret(dt: number): void {
    const up = clock - uneasy;
    if (!uneasy) return;
    if (sim.balance.danger < RULES.alarmOff) { if (up > HEED) pip.say(''); uneasy = 0; }
    else if (up > HEED + 0.25) uneasy = 0;
    else if (up > HEED && up - dt <= HEED) { if (clock < big) { big = 0; pip.clear(0); hud.say(pick(copy.NERVOUS)); } else pip.mutter(pick(copy.NERVOUS)); }
  }
  /** The number she is shown. It holds still while the meter is swollen, and for a breath after: a piece that is tipping over lifts one end, and that is not height worth cheering. */
  function tally(): void { owing = !sim.over && clock - swelled < BREATH; if (!owing) hud.height(sim.scoreCm - unseen()); }
  function steady(): boolean { return sim.balance.danger < RULES.alarmOff && sim.balance.lean < RULES.brinkOff; }
  /** No more wall. She has the floor for this one. */
  function proud(): void { passed = 0; big = clock + 2.6; pip.mood('milestone', 2600); hud.say(pick(copy.MILESTONE), 2600); }
  /** She is pleased, and says so. */
  function beam(line: string): void { glad = clock; pip.mood('delighted', GLAD * 1000); hud.say(line); }
  /** And stops at once, words and all, when the meter swells: a compliment beside a swollen meter says two things at the same time. */
  function sober(): void {
    if (sim.balance.danger <= RULES.alarmOn) return;
    if (clock - glad < GLAD) { pip.clear(0); pip.say(''); pip.mood('idle', 0); }
    swelled = clock; glad = -9;
  }
  /** Good news waits until the tower stands, clear of the brink, and the meter has shrunk and stayed so for a moment: nobody cheers at one that is leaning over, or on the heels of a warning. If a warning comes first, or it has to wait too long, the extra is counted without a word. */
  function cheers(): void {
    const d = Math.max(sim.balance.danger, gauge), wary = !sim.over && (sim.balance.lean > RULES.brinkOff || clock - swelled < ALONE || d >= RULES.alarmOff || (d > UNEASY && (sim.stir > 0.05 || sim.balance.spare < 0)));
    if (owing) tally();
    if (clock - passed > PROUD || sim.over) passed = 0;
    if (owed || clock < ripe || clock - stamped < ALONE) return;
    if (treat) spoilt ||= clock - earned > FRESH;
    if (treat && (spoilt || !wary)) {
      const { piece, cm, reason } = treat, quiet = spoilt || sim.over || piece.lost; treat = null; spoilt = false; tally();
      if (!quiet) { if (reason === 'hero') audio.hero(); else audio.five(); fx.bonus(piece); hud.bonus(cm); if (clock > big) beam(pick(reason === 'hero' ? copy.HERO : copy.STREAK)); else pip.mood('delighted', GLAD * 1000); }
    }
    if (wary) return;
    if (passed) proud();
    const high = sim.heightCm;
    if (!told && best > 0 && sim.scoreCm > best && !sim.over) { told = true; lost = 0; audio.record(false); beam(pick(copy.RECORD)); }
    // A good part of the tower went and she carried on. The number has stood still ever since, so the moment it moves again is worth something.
    else if (lost && high > lost && !sim.over) { lost = 0; audio.five(); beam(pick(copy.BACK)); }
    if (high - sim.balance.supportedTop / CM > REBUILD) lost = high;
  }
  /** A warning, once it is plain that it is only a warning. */
  function stamp(): void {
    const { strikes, x } = owed!; owed = null; lit = strikes; stamped = clock; spoilt = !!treat;
    if (clock - slamAt < 0.2) ear.again(slammed);      // the warning is about to drown a slam that has hardly begun
    audio.strike(strikes); hud.strikes(strikes); fx.strike(x, strikes); rig.rattle(0.7); buzz([30, 50, 30]); pip.mood('unimpressed', 1800);
    pip.clear(0); hud.say(pick(copy.STRIKE[Math.min(2, strikes - 1)]!), 2200);      // whatever she was saying is old news: this one lands with its cross
  }
  /** Is a good part of the pile still on its way down? Then the wall waits: the end of a fall is often the best of it. */
  function pouring(): boolean {
    let n = 0;
    for (const { pos: a, prevPos: b } of sim.pieces) if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * sim.P.hz > FALL.fast) n++;
    return n > FALL.few;
  }
  /** The fall from the moment it starts to the moment the wall comes down on it. */
  function ending(dt: number): void {
    if (!fell) { if (((endIn -= dt) <= 0 && !folding(sim.pieces)) || skip) finish(); return; }      // nor does the wall come down in the middle of something falling: if that is the tower going after all, she gets to see it
    const t = clock - fell; din *= Math.exp(-dt * 14);
    while (lit < RULES.strikes && t > (lit + 1) * FALL.cross) hud.strikes(++lit);
    if (!peeks && t > FALL.peek) { peeks = true; pip.mood('braced', 9000); }                 // she fell off her ledge at the first bang. Two eyes over the edge in time for the second
    // A slam as the first real weight comes down, and a smaller one if as much again follows it to the floor.
    if (clock - (crashed || fell) > FALL.crash && (din > clamp(sim.pieces.length * 0.024, 0.7, 1.7) * (crashed ? 1.5 : 1) || (!crashed && t > FALL.late && (din > 0.1 || t > FALL.least)))) { audio.crash(!crashed); rig.rattle(crashed ? 0.6 : 1); rig.thump(crashed ? 1.2 : 2.2); buzz(crashed ? 60 : [140, 40, 60]); crashed = clock; }
    // The heap is down and one tampon is still on its way. This is where she has room to say something.
    if (crashed && !sorry && t > 1.5 && (downAt || clock - knocked > 0.2 || t > 2.1)) { sorry = true; pip.mood('unimpressed', 4000); hud.say(pick(copy.AFTER), 2600); }
    if ((t > FALL.least && (sim.last ? downAt && clock - downAt > FALL.tail : clock - knocked > FALL.after) && !pouring()) || t > FALL.most || skip) finish();
  }
  function finish(): void {
    mode = 'end'; ended = clock;
    const cm = sim.scoreCm, first = !best, record = cm > best;
    if (record) { best = cm; try { localStorage.setItem(BEST, String(cm)); } catch { /* private mode */ } }
    hud.show(false);
    screens.end({ cm, best, record, first, pieces: sim.pieces.length - (sim.mine ? 1 : 0), reason: fell ? 'collapse' : 'strikes' }, audio.muted);
  }

  function tick(now: number): void {
    requestAnimationFrame(tick);
    const ms = last ? now - last : 16.7; last = now;
    if (ms <= 0 || document.documentElement.dataset.turned !== undefined) return;      // no time has passed, or sideways: everything waits
    const dt = Math.min(0.05, ms / 1000);
    clock += dt;
    // Time goes to half speed while the tower is really folding, nearly stops once it has gone and everything hangs in the air, and lets go again.
    if (mode === 'play' && folding(sim.pieces) > FOLDS) { if (clock - folds > 0.5) { foldAt = clock; going(); } folds = clock; }
    const slow = fell ? (clock - fell < FALL.pop ? 0.8 : clock - fell < FALL.hang ? FALL.slow : 1) : mode === 'play' && clock - folds < 0.12 && clock - foldAt < LONG ? HALF : 1;
    pace += (slow - pace) * (1 - Math.exp(-dt * (slow < pace ? 16 : fell ? 8 : 4)));
    const st = dt * pace, live = mode === 'play' || mode === 'fall' || (mode === 'end' && clock - ended < SHUT);
    let moving = false;
    if (live) {
      hush += dt; was = sim.balance.danger;
      if (mode === 'play') hands(st);
      acc += st;
      const h = 1 / sim.P.hz;
      let guard = 0;
      if (fell && clock - fell < 0.04) acc = Math.min(acc, h);               // the first two frames of a fall are the dearest of the whole game, so they do half the work, which looks like the blow it is
      while (acc >= h && guard++ < 8) { const stood = !sim.flown; sim.step(); if (stood && sim.flown) { acc = 0; break; } if (stood) { ear.listen(sim, heard); const much = ear.slam(sim.P.hz, mode !== 'play' || clock - stamped < CLEAR); if (much) { audio.slam(much); if (much !== slammed) rig.rattle(0.5 + 0.5 * much); slammed = much; slamAt = clock; } } acc -= h; }
      if (guard >= 8) acc = 0;                                               // never spiral on a slow frame
      if (hand && air) hand.y = from = sim.canDrop ? from : Math.max(from, hand.y);      // the hand follows the top of the pile. A fall that has begun does not, once that top has been measured
      sober();
      for (const e of sim.drain()) on(e);
      if (dealt !== sim.next) hud.next((dealt = sim.next).kind, dealt.pose);      // not when a piece lands: while the last one brings half the pile down, nothing is handed out
      if (owed && (sim.over || (!torn() && ((clock - folds > 0.3 && clock - owedAt > WAIT) || clock - owedAt > STAMP)))) stamp();
      fret(dt); cheers();
      if (mode === 'fall') ending(dt);
      worst = Math.max(worst, sim.balance.danger);
      weight.update(sim.pieces, acc / h, dt);
      moving = products.sync(weight.shown, acc / h, dt);
      let roll = 0, shift = 0;
      if (!sim.asleep && mode !== 'end') for (const p of sim.pieces) {
        if (!p.supported) continue;
        const go = Math.abs(p.pos.x - p.prevPos.x) / h; shift = Math.max(shift, go, Math.abs(p.pos.y - p.prevPos.y) / h);
        if (p.kind === 'tampon' && p.pose === 0) roll = Math.max(roll, Math.abs(p.spin) * ROUND);
      }
      if (mode === 'play' && landed && sim.tick - landed.landedAt > BEAT * sim.P.hz) {
        const lean = Math.max(sim.balance.raw, sim.balance.danger);
        if (sure(landed, worst, lean, sim.balance.spare)) cheer(landed, sim.streak + 1); else if (hush < SEEN && tidy(landed, worst, lean, before, shift)) cheer(landed, 0);
      }
      audio.roll(Math.min(1, roll / 1.6)); audio.slide(sim.flown || mode === 'end' ? 0 : ear.rush);      // loops: they hold the last thing they were told, so the frame that ends a run is the one that stops them
      if (shift > STIR) stirred = clock;
      audio.creak(mode === 'play' && clock - stirred < 0.4 ? sim.balance.danger : 0);
    }
    if (coming && hand && hand.y - under(hand) - hand.ghostY > 0.4) { coming = false; hush = shown = 0; }      // the first piece comes in once there is air for it between the number and the machine
    // The contact has the stage to itself for a beat. Then the next piece, then its outline, which travels down from it to where it will land.
    const held = mode === 'play' && hand === sim.held && !coming && (hush > BEAT || slid || lift) ? hand : null;
    if (held) { const px = x; x += (held.x - x) * (1 - Math.exp(-dt * 90)); vx += ((x - px) / dt - vx) * Math.min(1, dt * 12); }
    let down = 0, slip = 0, tilt = clamp(-vx * 0.035, -0.22, 0.22);
    if (held) (grip!.rot as Quaternion).slerp(turned.copy(held.rot as Quaternion), 1 - Math.exp(-dt * 30));      // the outline turns at once, the piece gets there in a blink
    const off = !!held && gone(st);
    if (held && air) {
      const g = falling(held, ((down = fall(air)) - sunk(dip)) / Math.max(0.1, held.y - sunk(dip) - held.ghostY)), s = sim.pieces.length & 1 ? 1 : -1; down += hoist(held) - g.y; slip = g.x * s; if (!off) tilt += g.turn * s;
    }
    nod -= dt; bob += ((lift ? 0 : nod > 0 ? -0.14 : Math.sin(clock * 3) * 0.02) - bob) * Math.min(1, dt * 14);
    // The hand follows with a lag, so a fall that has to be exact is aimed that much further ahead.
    const follow = Math.max(1e-3, 1 - Math.exp(-dt * 20)), lead = air ? drawn + (down - drawn) / follow : down; drawn = air ? down : drawn + (down - drawn) * follow;
    if (!air) tuck = held ? under(held) : 0;      // and if it is let go there, it falls from there
    const cast = products.setHeld(held && grip, x + slip, bob - lead - tuck, tilt, tip += ((air > dip ? 0 : 1) - tip) * (1 - Math.exp(-dt * 16)));      // it levels out from the moment of the lift, and tips back if a second tap catches it
    if (slid) shown = 1; else if (shown || (hush > wait && (!landed || hush > 0.3))) shown = Math.min(1, shown + dt / 0.13);      // held back while a reward may still be coming, so two lime shapes never cross
    const show = held && lift < 2 && (slid ? hush > 0.05 : shown > 0) ? Object.assign(aim, held) : null;
    if (show) show.ghostY = held!.ghostY + Math.max(0, held!.y - tuck - held!.ghostY) * (1 - shown) ** 3;
    products.setGhost(show);
    if (off) join();
    sim.shown = held && held === sim.held ? held.y + hoist(held) - drawn - tuck : null;
    const b = sim.balance; let top = mode === 'play' ? Math.max(0, b.supportedTop) : 0;
    rig.foot = hud.foot; rig.update(dt, top, mode === 'play' ? b.danger : 0, b.dir, mode === 'title' ? undefined : sim.pieces);
    if (mode === 'fall' || mode === 'end') top = rig.crest;
    fx.aim(show, drawn + tuck); room.update(dt, top, clock, top * (1 + (bonus * CM) / Math.max(1, sim.best))); fx.update(dt, top, mode === 'play' ? b.danger : 0);
    // Lost is lost: the meter stays full and red and the frame stands still until the wall is down.
    const due = owed || clock - stamped < LANDS ? Math.max(b.danger, 0.88) : b.danger;
    gauge = due > gauge ? due : gauge + (due - gauge) * (1 - Math.exp(-dt * 12));
    if (mode === 'play') hud.lean(gauge, b.dir); else if (mode === 'fall') hud.lean(1, b.dir, true);
    hud.update(dt);
    still = moving ? 0 : still + 1;
    if (still < 3 || cast) stage.renderer.shadowMap.needsUpdate = true;
    bonus += (sim.bonusCm - unseen() - bonus) * Math.min(1, dt * 5);
    // Once a run is over the base window is off the side of the screen in a tenth of a second, and it is not seen again until it has shut.
    // And once the end screen's wall is down and still there is nothing of the room to be seen, so none of it is drawn.
    if (mode !== 'end' || clock - ended < SHUT + 0.3) { stage.render(); inset.render(stage, box, dt, sim.pieces, mode !== 'play'); }
    hud.world(yOf, held && held === sim.held ? span(held) : undefined); hud.inset(inset.alpha);
    // Pip stands on the machine on the title and by the verdict at the end. During a run she has a ledge of her own.
    if (mode === 'end') { v.x = screens.spot.x; v.y = screens.spot.y; } else if (mode === 'title') onScreen(PERCH.x, PERCH.y, PERCH.z);
    pip.update(dt, v.x, v.y, mode === 'play' ? b.danger : fell && !sorry ? 1 : 0, b.dir, mode !== 'end' && inset.open);
    if (mode === 'play') stage.adapt(ms);
    if (import.meta.env.VITE_LAB) lab.frame(ms);
  }

  // The end of a run, heard and felt: the wall hits the floor, the figures tick by, the number stops, and a record is stamped.
  app.addEventListener('stacked:beat', (e) => {
    const { what } = (e as CustomEvent<Beat>).detail;
    if (what === 'tick') audio.count();
    else if (what === 'shut') { audio.altitude(0); audio.wall(); buzz(20); }
    else if (what === 'land') { audio.total(); buzz(10); }
    else { audio.record(true); buzz([18, 40, 50]); }
  });
  app.addEventListener('pointerdown', () => {
    if (clock - pressed > SKIP.beat) beat = clock;
    pressed = clock;
    if (mode === 'fall' && beat > ended && (fell ? crashed && clock - crashed > SKIP.crash : clock - ended > SKIP.cross)) skip = true;       // seen enough
  });
  addEventListener('stacked:mode', () => { pause(); if (document.documentElement.dataset.turned !== undefined) audio.suspend(); else audio.resume(); });
  document.addEventListener('visibilitychange', () => { pause(); if (document.hidden) audio.suspend(); else if (document.documentElement.dataset.turned === undefined) audio.resume(); });

  // Compile every shader while the bar is still up, so the first drop never stutters.
  await stage.renderer.compileAsync(stage.scene, stage.camera); await did(10);
  await rehearse(() => did(0.55));
  rig.cut('title'); rig.snap(); rig.update(0.001, 0, 0, 0); stage.renderer.shadowMap.needsUpdate = true;
  // The first picture sends everything to the GPU, a third of a second on a slow phone, so the room goes up one part at a time.
  const parts = room.group.children.filter((o) => o.visible && !('isLight' in o));
  for (const o of parts) o.visible = false;
  for (const o of parts) { o.visible = true; stage.render(); await did(10 / parts.length); }
  inset.warm(stage);
  loader.advance(work, work.bytes);
  hud.show(false);
  await new Promise((r) => setTimeout(r, 110));                              // long enough to see it full
  screens.title(best, audio.muted); pip.show(true, screens.reveal());
  requestAnimationFrame(tick);

  // Test handle. Compiled out of the public build entirely unless VITE_LAB is set.
  const lab = { ms: [] as number[], frame(ms: number) { this.ms.push(ms); if (this.ms.length > 40000) this.ms.splice(0, 20000); } };
  if (import.meta.env.VITE_LAB) Object.assign(window, { __stacked: { get sim() { return sim; }, stage, rig, room, products, fx, inset, hud, pip, screens, audio, lab, get mode() { return mode; }, begin, CM } });
}
const pick = copy.deal;
const frame = (): Promise<void> => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
