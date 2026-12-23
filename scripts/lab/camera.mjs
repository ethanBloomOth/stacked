// Does the camera keep its promises? Cranks the real game frame by frame at 60 Hz with real touches and measures what is drawn, from the models' own vertices.
//   drag    a piece to full reach, a rest, a lift: is it ever off the screen, does it answer the thumb as well at the edge as in the middle, and does the room ever move for it?
//   climb   a pad, then an upright tampon with another behind it: the camera's lag and overshoot, and the new piece's crown against the last line of the readout
//   window  climbs through the height where the base window opens, then loses a storey: when does it open and close, and does it ever blink?
//   fall    real topples, pads walked out over the edge with real lifts: where the pile is on screen from a second and a half before the verdict, are three quarters of the pieces on screen at every crash,
//           is most of the heap once it settles, and does the view ever close in again? Pieces that already lay on the floor before the tower was thrown are not counted
//   slip    a pad, or an upright tampon, let go over the side of a tower that goes on standing: the view may not climb after it
//   lean    more pads on a pile that leans 12 degrees or more and holds: does the view keep up with its top, set off only when something lands, and keep the piece in the hand out of the readout?
//   again   a pad far out, then the next let go soon after it lands: does the world hold still while that one falls?
//   brink   a pad at full reach while the stack is as good as gone and the view tightens and tilts: is it still clear of the lean meter and the ruler?
//   sweep   every kind and pose from one end of its reach to the other, low and high: is it, its outline and the top three tiers on screen and clear of everything else that is?
//           A piece held right past the stack lands on the machine, a metre or more below. That outline is honest and not counted.
// usage: URL=... camera.mjs [drag|climb|window|fall|slip|lean|again|brink|sweep|all] [device ...]
import { open, plan, tables, DEVICES } from './browser.mjs';
Object.assign(DEVICES, { small: { viewport: { width: 375, height: 548 }, deviceScaleFactor: 2 } });
const [what = 'all', ...some] = process.argv.slice(2), devices = some.length ? some : ['small', 'se', 'pro', 'android', 'wide'], f1 = (v) => (v == null ? '-' : v.toFixed(1));

/** Everything the measurements need, inside the page. */
const rig = () => {
  const S = window.__stacked, W = window.__crank, P = S.products, write = P.write, hand = { q: P.q.clone() };
  P.write = function (k, i, s, size) { if (i === this.used[k]) Object.assign(hand, { k, x: this.p.x, y: this.p.y, z: this.p.z, q: this.q.clone(), size: size ?? 1, on: W.now }); return write.call(this, k, i, s, size); };
  const v = S.rig.look.clone(), px = (x, y, z) => { v.set(x, y, z).project(S.stage.camera); return [((v.x + 1) / 2) * S.stage.width, ((1 - v.y) / 2) * S.stage.height]; };
  // The outer skin only: every ninth vertex is enough to find an edge to within half a pixel.
  const box = (k, at, q, size = 1) => {
    const a = P.shapes[k].getAttribute('position'), o = [1e9, 1e9, -1e9, -1e9], n = Math.min(a.count, k === 'tampon' ? 4000 : a.count);
    for (let i = 0; i < n; i += 9) { v.fromBufferAttribute(a, i); if (k === 'tampon' && v.y < -0.6) continue; v.multiplyScalar(size).applyQuaternion(q); const [x, y] = px(v.x + at.x, v.y + at.y, v.z + at.z); o[0] = Math.min(o[0], x); o[1] = Math.min(o[1], y); o[2] = Math.max(o[2], x); o[3] = Math.max(o[3], y); }
    return o;
  };
  const log = [];
  // The moments the big slam sounds. And what had already been on the floor when the tower went, which nobody is looking for any more.
  let slam = false, gone = null; const crash = S.audio.crash; S.audio.crash = function (...a) { slam = true; return crash.apply(this, a); };
  let under = null;                    // a touch belongs to whatever it began on until it lifts, even if a screen comes up over that
  const finger = (t, x = innerWidth / 2) => { if (t === 'pointerdown') under = document.elementFromPoint(innerWidth / 2, innerHeight * 0.72) ?? document.body; window.__rig.under = under; const el = under, e = new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: innerHeight * 0.72 }); Object.defineProperty(e, 'timeStamp', { value: W.now }); el.dispatchEvent(e); };
  const inside = (list) => list.filter((p) => { const [x, y] = px(p.pos.x, p.pos.y, p.pos.z); return x > 0 && x < innerWidth && y > 0 && y < innerHeight; }).length / Math.max(1, list.length);
  const quat = (r) => hand.q.clone().set(r.x, r.y, r.z, r.w);
  const frame = (n = 1) => { for (let i = 0; i < n; i++) {
    slam = false; W.frame(1000 / 60);
    if (!S.sim.flown) gone = null; else gone ??= new Set(S.sim.pieces.filter((p) => p.pos.y < -4.4));
    const s = S.sim, thrown = gone ? s.pieces.filter((p) => !gone.has(p)) : [], last = s.pieces.at(-1), held = hand.on === W.now, pile = s.pieces.filter((p) => p !== last && p.pos.y > -2).map((p) => px(p.pos.x, p.pos.y, p.pos.z)[1]).sort((a, b) => a - b)[1] ?? 0;      // the second highest, so one pad in the air is not the pile
    log.push({ t: W.now, n: s.pieces.length, held: held ? box(hand.k, hand, hand.q, hand.size) : null, kind: held ? hand.k : null, size: hand.size, last: last ? box(last.kind, last.pos, quat(last.rot)) : null, landed: last ? last.landed : true,
      base: px(0, 0, 0), top: px(0, s.balance.supportedTop, 0)[1], shown: inside(s.pieces), slam: slam ? inside(thrown) : null, pile, st: s.balance.supportedTop, y: S.rig.look.y, look: S.rig.now.y, seen: S.rig.seen, pan: S.rig.now.x / S.rig.perPixel, w: S.rig.span, open: S.inset.open, a: S.inset.alpha, sill: px(1.45, 0, -0.4)[1], mode: S.mode });
  } return log; };
  window.__rig = { S, W, frame, finger, log, box, px, start: async () => { W.on = true; while (!W.q.length) await new Promise((ok) => setTimeout(ok, 10)); }, stop: () => { W.on = false; }, clear: () => { log.length = 0; } };
};
const boot = async (device) => {
  const o = await open({ device, wait: false });
  await o.ctx.addInitScript(() => {
    // The crank keeps the taps' own timers too, and deals every run the same hand, so the same command always sees the same tumbles.
    let seed = 7; crypto.getRandomValues = (a) => { for (let i = 0; i < a.length; i++) a[i] = (++seed * 2654435761) >>> 0; return a; };
    const raf = window.requestAnimationFrame.bind(window), later = window.setTimeout.bind(window), W = (window.__crank = { on: false, now: 0, q: [], timers: [] });
    window.setTimeout = (f, ms, ...a) => (W.on && ms > 200 && ms < 420 ? W.timers.push([W.now + ms, f]) + 1e9 : later(f, ms, ...a));
    window.requestAnimationFrame = (f) => (W.on ? W.q.push(f) : raf((t) => { if (W.on) W.q.push(f); else { W.now = t; f(t); } }));
    W.frame = (ms) => { W.now += ms; for (const t of W.timers.splice(0)) if (t[0] <= W.now) t[1](); else W.timers.push(t); const q = W.q; W.q = []; for (const f of q) f(W.now); };
  });
  await o.page.reload(); await o.page.waitForFunction(() => window.__stacked, null, { timeout: 45000 }); await o.page.evaluate(rig);
  return o;
};
/** A fresh run with this many pieces already standing, everything at rest, and the crank in our hand. */
const stand = async (page, steps) => {
  // After a run that ended, by its own button: begin() alone leaves the end screen lying under the thumb, and the glass is deaf.
  await page.evaluate(() => { window.__rig.stop(); const go = [...document.querySelectorAll('.cover.end:not(.gone) .go')].at(-1); if (go) go.click(); else window.__stacked.begin(); }); await page.waitForTimeout(60);
  await page.waitForFunction(() => !document.querySelector('.cover.gone'), null, { polling: 50 });      // its button still takes touches while it slides away
  await plan(page, steps); await page.evaluate(async () => { const { S, frame, start, clear } = window.__rig; await start(); frame(200); for (let i = 0; i < 200 && !S.sim.canDrop; i++) frame(); clear(); });
};
/** Puts a piece in the hand, holds it a moment, lets it go, and returns every frame since. */
const drop = (page, kind, pose, x, after = 110, next = null) => page.evaluate(([kind, pose, x, after, next]) => {
  const { S, frame, finger, clear } = window.__rig, s = S.sim; Object.assign(s.held, { kind, pose }); s.held.rot = s.orient(s.held); s.moveTo(x); if (next) Object.assign(s.next, next);
  frame(70); finger('pointerdown'); frame(16); clear(); finger('pointerup'); return { log: [...frame(after)], foot: S.hud.foot };
}, [kind, pose, x, after, next]);

/** How far across the screen the thumb goes. A pad cannot go as far, and a thumb that got it there in seven frames left nothing to tell the middle from the edge by. */
const sweepOf = (kind) => (kind === 'pad' ? 0.28 : 0.55);
/** Lying tampons under one side of the pads: whatever the deal, the pads come to rest at 13 to 17 degrees and hold, and so does every pad set down on them. A tampon is not the same both ways round, so the two sides differ. */
const leaning = (way) => { const under = ['tampon', way > 0 ? 0.45 : -0.55, 2], pad = ['pad', -0.1 * way, 0]; return [['pad', 0, 0], under, pad, pad, under, pad, pad]; };
let bad = 0; const say = (ok, ...a) => { if (!ok) bad++; console.log(ok ? 'ok ' : 'BAD', ...a); };
for (const device of devices) {
  const { browser, page, errors } = await boot(device), { width: W, height: H } = page.viewportSize(), want = (s) => what === 'all' || what === s;
  if (want('drag')) for (const n of [0, 4, 28]) for (const [kind, way] of [['pad', 1], ['pad', -1], ['tampon', 1]]) {
    await stand(page, tables(n));
    const r = await page.evaluate(([kind, way, wide]) => {
      const { S, frame, finger, clear, log } = window.__rig, s = S.sim, mid = innerWidth / 2; Object.assign(s.held, { kind, pose: kind === 'tampon' ? 1 : 0 }); s.held.rot = s.orient(s.held); s.moveTo(0); frame(60); clear();
      finger('pointerdown', mid); for (let i = 1; i <= 21; i++) { finger('pointermove', mid + (way * innerWidth * wide * i) / 21); frame(); }
      frame(33); const lift = log.length; finger('pointerup', mid + way * innerWidth * wide); const n = s.pieces.length; frame(80);
      return { log: [...log], lift, n, x: s.pieces[n]?.pos.x };
    }, [kind, way, sweepOf(kind)]);
    const past = (b) => (b ? (way > 0 ? b[2] - W : -b[0]) : -1e3), touch = r.log.findIndex((l, i) => i >= r.lift && l.n > r.n && l.landed), end = touch < 0 ? r.lift + 14 : touch;
    const held = Math.max(...r.log.slice(0, r.lift).map((l) => past(l.held))), falling = Math.max(...r.log.slice(r.lift, end).map((l) => past(l.n > r.n ? l.last : l.held))), range = (a) => Math.max(...a) - Math.min(...a);
    // Pixels it moves for each one the thumb does, by its leading edge: leaving the middle, and in the last stretch before it can go no further.
    const px = (W * sweepOf(kind)) / 21, edge = r.log.slice(0, 21).map((l) => l.held[way > 0 ? 2 : 0] * way), rate = edge.slice(1).map((v, i) => (v - edge[i]) / px), going = rate.filter((v) => v > 0.75), first = going.slice(3, 7), last = going.slice(-5, -1), mean = (a) => a.reduce((m, v) => m + v, 0) / a.length, near = mean(first), far = mean(last);
    const pan = range(r.log.slice(0, end).map((l) => l.base[0]));
    say(held < 0 && falling < 0 && pan < 0.5 && Math.abs(far / near - 1) < 0.15, device.padEnd(8), `drag ${String(n).padStart(2)} pieces, ${kind} ${way > 0 ? 'right' : 'left '}`, `${f1(-held)} px short of the edge in the hand and ${f1(-falling)} as it falls. ${near.toFixed(2)} px a px of thumb leaving the middle, ${far.toFixed(2)} near the edge. The room moves ${pan.toFixed(1)} px`);
  }
  if (want('climb')) for (const [n, kind, pose, x, next] of [[8, 'pad', 0, 0, null], [28, 'pad', 0, 0, null], [9, 'tampon', 1, -0.55, { kind: 'tampon', pose: 1 }], [29, 'tampon', 1, -0.55, { kind: 'tampon', pose: 1 }]]) {
    await stand(page, tables(n)); const { log, foot } = await drop(page, kind, pose, x, 130, next), a = log[0], z = log.at(-1), hit = log.findIndex((l) => l.st > a.st + 0.02), t = (q) => Math.round((log.findIndex((l, i) => i >= hit && l.y - a.y > (z.y - a.y) * q) - hit) * 16.7), high = Math.max(...log.map((l) => l.y));
    const late = log.slice(hit).filter((l) => l.held && l.size > 0.25 && l.held[1] < foot - 1), back = log.slice(hit).findIndex((l) => l.held);
    say(!late.length, device.padEnd(8), `climb ${n} + ${kind}${pose}`, `top up ${f1((z.st - a.st) * 10)} cm; camera 10% ${t(0.1)}, 50% ${t(0.5)}, 90% ${t(0.9)} ms, ${f1(((high - z.y) / (z.y - a.y)) * 100)}% over, top at ${f1(a.top)} -> ${f1(Math.min(...log.map((l) => l.top)))} -> ${f1(z.top)} px. New piece after ${Math.round(back * 16.7)} ms, ${late.length ? `behind the readout for ${Math.round(late.length * 16.7)} ms, by up to ${f1(foot - Math.min(...late.map((l) => l.held[1])))} px` : 'never behind the readout'}`);
  }
  if (want('window')) {
    const from = H < 700 ? 5 : 20; await stand(page, tables(from)); const all = [];
    for (const [k, x, p] of tables(from + 14).slice(from)) {
      if (all.at(-1)?.open && all.at(-120)?.open) break; await page.evaluate(() => { const { S, frame } = window.__rig; for (let i = 0; i < 200 && !S.sim.canDrop; i++) frame(); }); all.push(...(await drop(page, k, p, x, 60)).log); }
    const first = all.findIndex((l) => l.open), turns = (l) => l.slice(1).filter((r, i) => r.open !== l[i].open).length, dips = (l) => { let hi = 0, lo = 1, n = 0; for (const r of l) { if (r.a > hi) hi = r.a; if (hi - r.a > 0.05) lo = Math.min(lo, r.a); if (lo < 1 && r.a - lo > 0.05) { n++; hi = r.a; lo = 1; } } return n; };
    say(turns(all) === 1 && !dips(all) && H - all[first]?.sill < -20, device.padEnd(8), 'window', `opens once the machine's top is ${f1(all[first]?.sill - H)} px below the edge, turns ${turns(all)}, blinks ${dips(all)}`);
    const gone = await page.evaluate(() => { const { S, frame, clear, log } = window.__rig, s = S.sim; frame(90); clear(); s.asleep = false; for (const p of [...s.pieces].sort((a, b) => b.pos.y - a.pos.y).slice(0, 4)) { p.body.wakeUp(); p.body.setLinvel({ x: 6, y: 1.5, z: 0 }, true); p.body.setAngvel({ x: 0, y: 0, z: -3 }, true); } frame(240); return [...log]; });
    say(!dips(gone), device.padEnd(8), 'window, a storey goes', `turns ${turns(gone)}, blinks ${dips(gone)}, opacity ${gone.filter((_, i) => i % 24 === 0).map((l) => l.a.toFixed(2)).join(' ')}, camera ${gone.filter((_, i) => i % 24 === 0).map((l) => l.y.toFixed(1)).join(' ')}`);
  }
  if (want('fall')) for (const n of [16, 20, 28, 36]) for (const way of [1, -1]) {
    await stand(page, tables(n));
    const log = await page.evaluate((way) => { const { S, frame, finger, clear, log } = window.__rig, s = S.sim; clear(); for (let i = 1; i < 30 && S.mode === 'play'; i++) { for (let k = 0; k < 300 && !s.canDrop && S.mode === 'play'; k++) frame(); if (S.mode !== 'play') break; Object.assign(s.held, { kind: 'pad', pose: 0 }); s.held.rot = s.orient(s.held); s.moveTo(way * Math.min(1.95, i * 0.35)); frame(23); finger('pointerdown'); frame(16); finger('pointerup'); frame(40); } for (let k = 0; k < 300 && S.mode !== 'end'; k++) frame(); return [...log]; }, way);
    const at = log.findIndex((l) => l.mode === 'fall'), end = log.findIndex((l) => l.mode === 'end'), fall = log.slice(at, end < 0 ? undefined : end), name = `fall ${n} pieces ${way > 0 ? 'right' : 'left '}`;
    if (at < 0) { const more = log.at(-1).n - n; if (more > 20) console.log('-  ', device.padEnd(8), `${name}: it held ${more} more pads, so it does not count`); else say(false, device.padEnd(8), `${name}: only ${more} pads were let go. ${await page.evaluate(() => { const { S, under } = window.__rig, s = S.sim; return `Under the thumb: ${under?.tagName}.${under?.className} in ${under?.closest('.cover')?.className}. ${S.mode}, can drop ${s.canDrop}, held ${!!s.held}, active ${!!s.active}, ${s.strikes} strikes, asleep ${s.asleep}`; })}`); continue; }
    const shut = fall.slice(1).reduce((m, l, i) => Math.max(m, fall[i].w - l.w), 0), least = Math.min(...fall.map((l) => l.shown)), rest = fall.at(-1).shown, slams = fall.filter((l) => l.slam !== null).map((l) => l.slam), near = log.slice(Math.max(0, at - 90), at + 90), low = Math.max(...near.map((l) => l.pile)) / H, peak = Math.max(...near.slice(1).map((l, i) => Math.abs(l.y - near[i].y))) * 60;
    // With no crash the tower is still up, and the ones that went before it lie beside the machine, where a narrow screen ends.
    say(shut < 0.002 && (rest > 2 / 3 || !slams.length) && low < 0.75 && slams.every((v) => v >= 0.75), device.padEnd(8), name, `pile never lower than ${f1(low * 100)}% down the screen, ${f1((log[0].pile / H) * 100)}% at rest and ${f1((log[at].pile / H) * 100)}% at the verdict; ${slams.map((v) => `${Math.round(v * 100)}%`).join(', ') || 'none'} of the pieces are on screen as it crashes, ${Math.round(rest * 100)}% once it settles, ${Math.round(least * 100)}% at the fewest, view ${fall.filter((_, i) => i % 30 === 0).map((l) => l.w.toFixed(2)).join(' ')}, camera up to ${f1(peak)} units/s`);
  }
  if (want('slip')) for (const n of [12, 28]) for (const [kind, x] of [['pad', 1.1], ['pad', -1.2], ['pad', 1.35], ['pad', -1.5], ['tampon', 0.85], ['tampon', -0.95], ['tampon', 1.05]]) {
    await stand(page, tables(n)); const { log } = await drop(page, kind, kind === 'tampon' ? 1 : 0, x, 170), a = log[0], z = log.at(-1), rise = Math.max(...log.map((l) => l.look)) - a.look, name = `slip ${n} pieces, ${kind} at ${Math.round(x * 100) / 10} cm`;
    if (Math.abs(z.st - a.st) > 0.3 || z.mode !== 'play') console.log('-  ', device.padEnd(8), `${name}: the tower did not stand, so it does not count`); else say(rise < 0.15, device.padEnd(8), name, `it stood ${f1((Math.max(...log.map((l) => l.st)) - a.st) * 10)} cm over the tower on its way; the view climbed ${f1(rise * 10)} cm after it`);
  }
  if (want('lean')) for (const way of [1, -1]) {
    await stand(page, leaning(way)); const log = [], tilt = []; let foot = 0;
    for (let i = 0; i < 6; i++) { const r = await drop(page, 'pad', 0, -0.1 * way, 60); foot = r.foot; tilt.push(await page.evaluate(() => { const s = window.__stacked.sim, t = (p) => { const q = p.rot; return Math.acos(Math.min(1, Math.abs(1 - 2 * (q.x * q.x + q.z * q.z)))) * 57.3; }; return s.strikes || window.__stacked.mode !== 'play' ? 0 : t(s.pieces.at(-1)); })); log.push(...r.log); }
    // The followed height against the real top, whenever that top has kept still for 0.3 s; and every climb of more than a centimetre must start within 0.45 s of a landing.
    let short = 0, over = 0, loose = 0, land = 0; log.forEach((l, i) => {
      if (i > 18 && log.slice(i - 18, i).every((q) => Math.abs(q.st - l.st) < 0.05)) short = Math.max(short, l.st - l.seen); if (l.held && l.size > 0.25) over = Math.max(over, foot - l.held[1]);
      if (i && l.landed && !log[i - 1].landed) land = i; if (i - land > 27 && i + 30 < log.length && !log.slice(i, i + 30).some((q, k) => q.landed && !log[i + k - 1].landed)) loose = Math.max(loose, log[i + 30].look - l.look); });
    if (Math.min(...tilt) < 11.5) console.log('-  ', device.padEnd(8), `lean: the pads lay at ${tilt.map((t) => t.toFixed(0)).join(' ')} degrees, too level to count`); else say(short < 0.3 && over < 1 && loose < 0.1, device.padEnd(8), `lean ${way > 0 ? 'right' : 'left '}, pads at ${Math.min(...tilt).toFixed(0)} to ${Math.max(...tilt).toFixed(0)} degrees:`, `the view is never more than ${f1(short * 10)} cm short of the top, climbs ${f1(loose * 10)} cm with nothing landed, and the piece in the hand is ${over < 1 ? 'never behind the readout' : `behind the readout by ${f1(over)} px`}`);
  }
  if (want('again')) for (const n of [0, 4]) for (const way of [1, -1]) for (const wait of [130, 330]) {
    await stand(page, tables(n));
    const r = await page.evaluate(([x, wait]) => {
      const { S, frame, finger, clear, log } = window.__rig, s = S.sim, n = s.pieces.length, pad = { kind: 'pad', pose: 0 }, down = (i) => { for (let k = 0; k < 120 && !s.pieces[i]?.landed && !s.pieces[i]?.lost; k++) frame(); };
      Object.assign(s.held, pad); s.held.rot = s.orient(s.held); Object.assign(s.next, pad); s.moveTo(x); frame(60); finger('pointerdown'); frame(16); finger('pointerup'); down(n); clear(); frame(Math.round(wait / 16.7)); finger('pointerdown'); frame(14); const up = log.length; finger('pointerup'); down(n + 1); const hit = log.length; frame(60); return { log: [...log], up, hit };
    }, [way * 1.7, wait]);
    const range = (a, f) => { const v = a.map(f); return Math.max(...v) - Math.min(...v); }, fell = r.log.slice(r.up, r.hit), during = range(fell, (l) => l.pan);      // the way home alone: a lost pad shakes the frame as well, and that is meant
    say(during < 6, device.padEnd(8), `again ${n} pieces, first one far ${way > 0 ? 'right' : 'left '}`, `next let go ${Math.round(r.up * 16.7)} ms after it lands: the view slides ${f1(range(r.log, (l) => l.pan))} px home, ${f1(during)} of it while that one falls (${f1(range(fell, (l) => l.base[0]))} on screen, shake and all)`);
  }
  if (want('brink')) for (const n of [4, 28]) {
    await stand(page, tables(n));
    const r = await page.evaluate(() => { const { S, frame, log } = window.__rig, s = S.sim, step = s.step, out = { meter: 1e3, ruler: 1e3 }; let d = null; Object.assign(s.held, { kind: 'pad', pose: 0 }); s.held.rot = s.orient(s.held); s.step = () => { step.call(s); s.balance = { ...s.balance, danger: 0.95, dir: d }; };
      for (d of [1, -1]) for (const x of [1.95, -1.95]) { s.moveTo(x); frame(120); log.length = 0; frame(200); if (x > 0) out.meter = Math.min(out.meter, document.querySelector('.lean').getBoundingClientRect().left - Math.max(...log.map((l) => l.held[2]))); else out.ruler = Math.min(out.ruler, Math.min(...log.map((l) => l.held[0])) - Math.max(0, ...[...document.querySelectorAll('.tick')].filter((e) => Number(e.style.opacity) > 0.02).map((e) => e.lastElementChild.getBoundingClientRect().right))); }
      s.step = step; return out; });
    say(r.meter > 2 && r.ruler > 2, device.padEnd(8), `brink ${n} pieces`, `a pad at full reach keeps ${f1(r.meter)} px clear of the lean meter and ${f1(r.ruler)} of the ruler, at its worst`);
  }
  if (want('sweep')) for (const [n, off] of [[0, 0], [9, 0], [28, 0], [28, -0.35], [44, 0]]) {
    await stand(page, tables(n).map(([k, x, p]) => [k, x + off, p]));
    const r = await page.evaluate(() => {
      const { S, frame, box, log } = window.__rig, s = S.sim, out = new Map(), W = innerWidth, H = innerHeight;
      const at = (q) => [...document.querySelectorAll(q)].map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }).filter((b) => b[2] > b[0]);
      const hit = (a, b) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 0 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 0 ? Math.min(Math.min(a[2], b[2]) - Math.max(a[0], b[0]), Math.min(a[3], b[3]) - Math.max(a[1], b[1])) : 0;
      const note = (what, by, where) => { if (by > 0.5 && by > (out.get(what)?.[0] ?? 0)) out.set(what, [+by.toFixed(1), where]); };
      // Pip on her ledge with the longest thing she ever says. Her picture is mostly air: she is the middle 54% of it by 67% above her feet.
      S.pip.say('Everyone back\naway slowly.', 1e6);
      const pip = () => { const p = S.pip, w = p.size * 0.27; return [[p.x - w, p.y - p.size * 0.667, p.x + w, p.y]]; };
      let seen = 0;
      for (const [kind, poses] of [['pad', 2], ['liner', 2], ['tampon', 3]]) for (let pose = 0; pose < poses; pose++) {
        Object.assign(s.held, { kind, pose }); s.held.rot = s.orient(s.held);
        for (let x = -1.95; x < 1.96; x += 0.195) {
          s.moveTo(x); log.length = 0; frame(26); const l = log.at(-1), h = s.held, name = `${kind}${pose} at ${x.toFixed(2)}`; if (!l.held) continue; seen++;
          const turned = S.products.q.clone().set(h.rot.x, h.rot.y, h.rot.z, h.rot.w), ghost = h.ghostOn && s.balance.supportedTop - h.ghostY < 1.5 ? box(kind, { x: h.x, y: h.ghostY, z: 0 }, turned) : null;
          const read = at('.num .digits>span').concat(at('.marks'), at('.under .cm')), card = at('.next'), lean = at('.lean'), figs = [...document.querySelectorAll('.tick')].filter((e) => Number(e.style.opacity) > 0.02).map((e) => { const r = e.lastElementChild.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; });
          for (const [who, b] of [['held', l.held], ['outline', ghost]]) if (b) {
            note(`${who} off screen`, Math.max(-b[0], b[2] - W, -b[1], b[3] - H), name);
            for (const [what, list] of [['readout', read], ['next card', card], ['lean meter', lean], ['ruler', figs], ['Pip', pip()], ['ledge', at('.ledge')], ['her words', at('.say.on')]]) for (const c of list) note(`${who} on ${what}`, hit(b, c), name);
          }
          const tops = [...new Set(s.pieces.filter((p) => p.kind === 'pad').map((p) => Math.round(p.pos.y * 4)))].sort((a, b) => b - a).slice(0, 3), win = S.inset.alpha > 0.3 ? [14, H - parseFloat(document.querySelector('.hud .inset').style.bottom || 96) - document.querySelector('.hud .inset').offsetHeight, 14 + document.querySelector('.hud .inset').offsetWidth, H] : null;
          for (const p of s.pieces) if (p.kind === 'pad' && tops.includes(Math.round(p.pos.y * 4))) { const b = box('pad', p.pos, turned.set(p.rot.x, p.rot.y, p.rot.z, p.rot.w)); note('top three tiers off screen', Math.max(-b[0], b[2] - W, b[3] - H), name); if (win) note('top three tiers behind the window', hit(b, win), name); }
          if (win) for (const p of s.pieces) if (p.kind === 'pad') note('a lower tier behind the open window', hit(box('pad', p.pos, turned.set(p.rot.x, p.rot.y, p.rot.z, p.rot.w)), win), name);
        }
      }
      return { seen, out: [...out] };
    });
    say(!r.out.length, device.padEnd(8), `sweep ${n} pieces${off ? `, stood ${-off * 10} cm to the left` : ''}: ${r.seen} places,`, r.out.length ? r.out.map(([k, [by, at]]) => `${k} by ${by} px (${at})`).join('; ') : 'all clear');
  }
  if (errors.length) console.log(errors.slice(0, 3)); await browser.close();
}
console.log(bad ? `${bad} broken` : 'the camera keeps its word'); process.exit(bad ? 1 : 0);
