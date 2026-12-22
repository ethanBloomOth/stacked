import * as RAPIER from '@dimforge/rapier3d';
import { chooseEngine, instantiateRapier } from './sim/rapier-glue';
import { StackSim, type Rapier, type SimEvent } from './sim/world';
import { BASE, CM, RULES } from './sim/params';
import { SPECS } from './sim/pieces';
import type { Loader } from './boot/loader';
import { Stage } from './render/stage';
import { Rig } from './render/camera';
import { Products } from './render/products';
import { Room } from './render/room';
import { Fx } from './render/fx';
import { Inset } from './render/inset';
import { Sound } from './audio/engine';
import { Input } from './input';
import { Hud } from './ui/hud';
import { Pip } from './ui/pip';
import { Screens } from './ui/screens';
import * as copy from './ui/copy';
import './ui/app.css';

const BEST = 'stacked.best';
const readBest = (): number => { try { return Number(localStorage.getItem(BEST)) || 0; } catch { return 0; } };
const buzz = (p: number | number[]): void => { try { navigator.vibrate?.(p); } catch { /* not on this phone */ } };

export async function start(loader: Loader): Promise<void> {
  const app = document.getElementById('app')!;
  const engine = chooseEngine();
  // Register all work first, so the bar's total is fixed before it moves.
  const wasm = loader.task(engine.bytes), physics = loader.task(Math.round(engine.bytes * 0.12)), sound = loader.task(160_000), warm = loader.task(220_000);
  const loadProducts = Products.prepare(loader), loadRoom = Room.prepare(loader);

  const stage = new Stage(app);
  const audio = new Sound();
  const [products, room] = await Promise.all([
    loadProducts(), loadRoom(),
    loader.fetch(engine.url, wasm).then((b) => instantiateRapier(b)).then(() => loader.finish(physics)),
  ]);
  const jobs = audio.jobs();
  for (let i = 0; i < jobs.length; i++) { jobs[i]!(); loader.advance(sound, (sound.bytes * (i + 1)) / jobs.length); if (i % 6 === 5) await frame(); }

  const fx = new Fx(), rig = new Rig(stage), hud = new Hud(app), pip = new Pip(app), screens = new Screens(app);
  stage.scene.add(room.group, products.group, fx.group);
  stage.scene.environment = room.environment(stage.renderer);
  products.dress(stage.scene.environment); products.shoot(stage.renderer);
  hud.thumbs = (k, p) => products.thumb(k, p);
  const inset = new Inset(stage); let box = Inset.rect();
  addEventListener('resize', () => { box = Inset.rect(); });
  hud.voice = pip; screens.onIdle = (line) => pip.say(line);
  const v = rig.look.clone(), onScreen = (x: number, y: number, z: number): void => { v.set(x, y, z).project(stage.camera); v.x = ((v.x + 1) / 2) * stage.width; v.y = ((1 - v.y) / 2) * stage.height; };
  // Bonus centimetres slide the ruler down the stack, so its top always reads as the score.
  const yOf = (cm: number): number => { onScreen(0, (cm - bonus) * CM, 0); return v.y; };

  let sim = fresh();
  let mode: 'title' | 'play' | 'fall' | 'end' = 'title';
  let acc = 0, last = 0, clock = 0, slowmo = 1, beat = 0, endIn = 0, x = 0, vx = 0, best = readBest(), told = false, still = 0, hello = 0, bonus = 0;

  function fresh(): StackSim { return new StackSim(RAPIER as unknown as Rapier, seed()); }
  function seed(): number { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0]!; }

  const input = new Input(app, {
    grab: () => audio.unlock(),
    slide: (dx) => { if (sim.held) sim.moveTo(sim.held.x + dx * rig.perPixel * 1.12); },
    turn: () => { sim.rotateHeld(); },
    release: () => { sim.drop(); },
  });

  function begin(): void {
    audio.unlock(); audio.altitude(0);
    sim.free(); sim = fresh(); products.clear(); fx.reset(); room.reset(); hud.reset(); hud.record(best); hud.show(true);
    hud.next(sim.next.kind, sim.next.pose); hud.strikes(0);
    mode = 'play'; rig.cut('play'); acc = 0; slowmo = 1; beat = 0; x = 0; told = false; bonus = 0; input.enabled = true; pip.show(true); pip.mood('idle', 0);
    clearTimeout(hello); hello = window.setTimeout(() => { if (mode === 'play') hud.say(pick(copy.OPEN)); }, 900);
  }
  screens.onStart = begin; screens.onAgain = begin; screens.onMute = (m) => audio.setMuted(m);

  function on(e: SimEvent): void {
    switch (e.type) {
      case 'rotate': audio.tap(); break;
      case 'drop': audio.whoosh(); buzz(6); pip.mood('watching', 900); break;
      case 'land': {
        audio.land(e.piece.kind, e.impact); products.impact(e.piece, e.impact); fx.land(e.x, e.y, e.piece, e.impact);
        rig.thump(e.impact * e.piece.spec.mass); buzz(e.piece.kind === 'pad' ? 14 : 8);
        hud.next(sim.next.kind, sim.next.pose); break;
      }
      case 'interlock': fx.interlock(e.piece); break;
      case 'settle': if (e.clean) { audio.clean(e.streak); fx.clean(e.piece, e.streak); if (e.streak === 5) pip.mood('delighted', 1400); } break;
      case 'bonus':
        if (e.reason === 'hero') { audio.hero(); hud.say(pick(copy.HERO)); } else hud.say(pick(copy.STREAK));
        fx.bonus(e.piece); hud.height(sim.scoreCm); hud.bonus(e.cm); pip.mood('delighted', 1800); break;
      case 'height': hud.height(e.cm); if (!told && best > 0 && e.cm > best) { told = true; hud.say(pick(copy.RECORD)); pip.mood('delighted', 1800); } break;
      case 'alarm': if (e.level === 2) { audio.alarm(); buzz([20, 40, 20]); pip.mood('braced', 1600); hud.say(pick(copy.CRITICAL)); } else { buzz(12); pip.mood('nervous', 1600); pip.mutter(pick(copy.NERVOUS)); } break;
      case 'strike': audio.strike(e.strikes); hud.strikes(e.strikes); fx.strike(e.piece?.pos.x ?? sim.balance.dir); rig.rattle(0.7); buzz([30, 50, 30]); pip.mood('unimpressed', 1800); hud.say(pick(copy.STRIKE[Math.min(2, e.strikes - 1)]!), 2200); break;
      case 'milestone': audio.milestone(); audio.altitude(1); fx.milestone(sim.best); rig.lift(); pip.mood('milestone', 2600); hud.say(pick(copy.MILESTONE), 2600); break;
      case 'collapse': rig.rattle(1); break;
      case 'over': {
        mode = 'fall'; input.enabled = false; input.cancel(); endIn = e.reason === 'collapse' ? 3.4 : 1.9;
        rig.cut('fall', e.reason === 'collapse' ? 1 : 0);
        if (e.reason === 'collapse') { slowmo = 0.1; beat = 0.34; audio.collapse(); fx.collapse(sim.best); buzz([60, 40, 120, 40, 200]); }
        pip.mood(e.reason === 'collapse' ? 'collapse' : 'unimpressed', 4000); break;
      }
    }
  }
  function finish(): void {
    mode = 'end';
    const cm = sim.scoreCm, record = cm > best;
    if (record) { best = cm; try { localStorage.setItem(BEST, String(cm)); } catch { /* private mode */ } }
    hud.show(false);
    screens.end({ cm, best, record, pieces: sim.pieces.length, reason: sim.over && sim.strikes >= RULES.strikes ? 'strikes' : 'collapse' }, audio.muted);
    pip.mood(record ? 'milestone' : 'unimpressed', record ? 2600 : 3600);
  }

  function tick(now: number): void {
    requestAnimationFrame(tick);
    const ms = last ? now - last : 16.7; last = now;
    if (document.documentElement.dataset.turned !== undefined) return;       // sideways: everything waits
    const dt = Math.min(0.05, ms / 1000);
    clock += dt; if (beat > 0) beat -= dt; else slowmo += (1 - slowmo) * (1 - Math.exp(-dt * 1.5));
    let moving = false;
    if (mode === 'play' || mode === 'fall') {
      acc += dt * (mode === 'fall' ? slowmo : 1);
      const h = 1 / sim.P.hz;
      let guard = 0;
      while (acc >= h && guard++ < 8) { sim.step(); acc -= h; }
      if (guard >= 8) acc = 0;                                               // never spiral on a slow frame
      for (const e of sim.drain()) on(e);
      if (mode === 'fall' && (endIn -= dt) <= 0) finish();
      moving = products.sync(sim.pieces, acc / h, dt);
      let roll = 0;
      if (!sim.asleep) for (const p of sim.pieces) if (p.kind === 'tampon' && p.supported && p.pose === 0) roll = Math.max(roll, Math.abs(p.body.linvel().x));
      audio.roll(Math.min(1, roll / 1.6));
      audio.creak(mode === 'play' ? sim.balance.danger : 0);
    }
    const held = mode === 'play' ? sim.held : null;
    if (held) { const px = x; x += (held.x - x) * Math.min(1, dt * 30); vx += ((x - px) / dt - vx) * Math.min(1, dt * 12); moving = true; }
    products.setHeld(held, x, Math.sin(clock * 3) * 0.02, Math.max(-0.22, Math.min(0.22, -vx * 0.035)));
    products.setGhost(held);
    const b = sim.balance;
    let top = 0;
    if (mode === 'play') top = Math.max(0, b.supportedTop); else if (mode !== 'title') for (const p of sim.pieces) top = Math.max(top, p.pos.y);
    rig.hand = held ? held.x + Math.sign(held.x) * SPECS[held.kind].reach : 0;
    rig.update(dt, top, mode === 'play' ? b.danger : 0, b.dir);
    fx.aim(held, x); room.update(dt, top, clock); fx.update(mode === 'fall' ? dt * slowmo : dt, top, mode === 'play' ? b.danger : 0);
    hud.lean(mode === 'play' ? b.danger : 0, b.dir); hud.update(dt);
    still = moving ? 0 : still + 1;
    if (still < 3) stage.renderer.shadowMap.needsUpdate = true;
    bonus += (sim.bonusCm - bonus) * Math.min(1, dt * 5);
    stage.render(); inset.render(stage, box, top, dt);
    hud.world(yOf); hud.inset(mode === 'play' ? inset.alpha : 0);
    // Pip stands on the machine's front corner until it sinks out of reach, and by the verdict once it is over.
    if (mode === 'end') { v.x = screens.spot.x; v.y = screens.spot.y; } else onScreen(BASE.halfWidth - 0.05, 0, -0.4);
    pip.update(dt, v.x, v.y, mode === 'play' ? b.danger : 0, b.dir);
    if (mode === 'play') stage.adapt(ms);
    if (import.meta.env.VITE_LAB) lab.frame(ms);
  }

  addEventListener('stacked:mode', () => { input.cancel(); last = 0; if (document.documentElement.dataset.turned !== undefined) audio.suspend(); else audio.resume(); });
  document.addEventListener('visibilitychange', () => { last = 0; input.cancel(); if (document.hidden) audio.suspend(); else audio.resume(); });

  // Compile every shader while the bar is still up, so the first drop never stutters.
  await stage.renderer.compileAsync(stage.scene, stage.camera);
  rig.cut('title'); rig.snap(); rig.update(0.001, 0, 0, 0); stage.renderer.shadowMap.needsUpdate = true; stage.render(); inset.warm(stage);
  loader.finish(warm);
  hud.show(false);
  screens.title(best, audio.muted); pip.show(true, screens.reveal());
  requestAnimationFrame(tick);

  // Test handle. Compiled out of the public build entirely unless VITE_LAB is set.
  const lab = { ms: [] as number[], frame(ms: number) { this.ms.push(ms); if (this.ms.length > 40000) this.ms.splice(0, 20000); } };
  if (import.meta.env.VITE_LAB) Object.assign(window, { __stacked: { get sim() { return sim; }, stage, rig, room, products, fx, inset, hud, pip, screens, audio, lab, get mode() { return mode; }, begin, CM } });
}
const pick = copy.deal;
const frame = (): Promise<void> => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
