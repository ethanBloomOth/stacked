// Does the camera keep its promises? Cranks the real game frame by frame at 60 Hz with real touches and measures what is drawn, from the models' own vertices.
//   drag    a pad to full reach, a rest, a lift: how far past its margin does it ever get, and does the world ever move under a still thumb or a falling piece?
//   climb   a pad, then an upright tampon with another behind it: the camera's lag and overshoot, and the new piece's crown against the last line of the readout
//   window  climbs through the height where the base window opens, then loses a storey: when does it open and close, and does it ever blink?
//   fall    a real topple: where the heap is on screen, and does the view ever close in again?
//   sweep   every kind and pose from one end of its reach to the other, low and high: is it, its outline and the top three tiers on screen and clear of everything else that is?
//           A piece held right past the stack lands on the machine, a metre or more below. That outline is honest and not counted.
// usage: URL=... camera.mjs [drag|climb|window|fall|sweep|all] [device ...]
import { open, plan, tables, DEVICES } from './browser.mjs';
Object.assign(DEVICES, { small: { viewport: { width: 375, height: 548 }, deviceScaleFactor: 2 } });
const [what = 'all', ...some] = process.argv.slice(2), devices = some.length ? some : ['small', 'se', 'pro', 'android', 'wide'], f1 = (v) => (v == null ? '-' : v.toFixed(1));

/** Everything the measurements need, inside the page. */
const rig = () => {
  const S = window.__stacked, W = window.__crank, hand = {}, P = S.products, write = P.write;
  P.write = function (k, i, s, size) { if (i === this.used[k]) Object.assign(hand, { k, x: this.p.x, y: this.p.y, z: this.p.z, q: this.q.clone(), size: size ?? 1, on: W.now }); return write.call(this, k, i, s, size); };
  const v = S.rig.look.clone(), px = (x, y, z) => { v.set(x, y, z).project(S.stage.camera); return [((v.x + 1) / 2) * S.stage.width, ((1 - v.y) / 2) * S.stage.height]; };
  // The outer skin only: every ninth vertex is enough to find an edge to within half a pixel.
  const box = (k, at, q, size = 1) => {
    const a = P.shapes[k].getAttribute('position'), o = [1e9, 1e9, -1e9, -1e9], n = Math.min(a.count, k === 'tampon' ? 4000 : a.count);
    for (let i = 0; i < n; i += 9) { v.fromBufferAttribute(a, i); if (k === 'tampon' && v.y < -0.6) continue; v.multiplyScalar(size).applyQuaternion(q); const [x, y] = px(v.x + at.x, v.y + at.y, v.z + at.z); o[0] = Math.min(o[0], x); o[1] = Math.min(o[1], y); o[2] = Math.max(o[2], x); o[3] = Math.max(o[3], y); }
    return o;
  };
  const log = [];
  const finger = (t, x) => { const el = document.elementFromPoint(innerWidth / 2, innerHeight * 0.72) ?? document.body; el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: innerHeight * 0.72 })); };
  const quat = (r) => hand.q.clone().set(r.x, r.y, r.z, r.w);
  const frame = (n = 1) => { for (let i = 0; i < n; i++) {
    W.frame(1000 / 60);
    const s = S.sim, last = s.pieces.at(-1), held = hand.on === W.now;
    log.push({ t: W.now, n: s.pieces.length, held: held ? box(hand.k, hand, hand.q, hand.size) : null, kind: held ? hand.k : null, size: hand.size, last: last ? box(last.kind, last.pos, quat(last.rot)) : null, landed: last ? last.landed : true,
      base: px(0, 0, 0), top: px(0, s.balance.supportedTop, 0)[1], high: s.pieces.length ? px(0, Math.max(...s.pieces.map((p) => p.pos.y)), 0)[1] : 0, st: s.balance.supportedTop, y: S.rig.look.y, w: S.rig.span, open: S.inset.open, a: S.inset.alpha, sill: px(1.45, 0, -0.4)[1], mode: S.mode });
  } return log; };
  window.__rig = { S, W, frame, finger, log, box, px, start: () => { W.on = true; }, stop: () => { W.on = false; }, clear: () => { log.length = 0; } };
};
const boot = async (device) => {
  const o = await open({ device, wait: false });
  await o.ctx.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window), W = (window.__crank = { on: false, now: 0, q: [] });
    window.requestAnimationFrame = (f) => (W.on ? W.q.push(f) : raf((t) => { if (W.on) W.q.push(f); else { W.now = t; f(t); } }));
    W.frame = (ms) => { W.now += ms; const q = W.q; W.q = []; for (const f of q) f(W.now); };
  });
  await o.page.reload(); await o.page.waitForFunction(() => window.__stacked, null, { timeout: 45000 }); await o.page.evaluate(rig);
  return o;
};
/** A fresh run with this many pieces already standing, everything at rest, and the crank in our hand. */
const stand = async (page, steps) => {
  await page.evaluate(() => { window.__rig.stop(); window.__stacked.begin(); }); await page.waitForTimeout(60);
  await plan(page, steps); await page.evaluate(() => { const { S, frame, start, clear } = window.__rig; start(); return new Promise((ok) => setTimeout(() => { frame(200); for (let i = 0; i < 200 && !S.sim.canDrop; i++) frame(); clear(); ok(); }, 60)); });
};
/** Puts a piece in the hand, holds it a moment, lets it go, and returns every frame since. */
const drop = (page, kind, pose, x, after = 110, next = null) => page.evaluate(([kind, pose, x, after, next]) => {
  const { S, frame, finger, clear } = window.__rig, s = S.sim; Object.assign(s.held, { kind, pose }); s.held.rot = s.orient(s.held); s.moveTo(x); if (next) Object.assign(s.next, next);
  frame(70); clear(); const mid = innerWidth / 2; finger('pointerdown', mid);
  return new Promise((ok) => setTimeout(() => { frame(2); finger('pointerup', mid); ok({ log: [...frame(after)], foot: S.hud.foot }); }, 240));
}, [kind, pose, x, after, next]);

let bad = 0; const say = (ok, ...a) => { if (!ok) bad++; console.log(ok ? 'ok ' : 'BAD', ...a); };
for (const device of devices) {
  const { browser, page, errors } = await boot(device), { width: W, height: H } = page.viewportSize(), want = (s) => what === 'all' || what === s;
  if (want('drag')) for (const n of [0, 4, 28]) for (const [kind, way] of [['pad', 1], ['pad', -1], ['tampon', 1]]) {
    await stand(page, tables(n));
    const r = await page.evaluate(([kind, way]) => {
      const { S, frame, finger, clear, log } = window.__rig, s = S.sim, mid = innerWidth / 2; Object.assign(s.held, { kind, pose: kind === 'tampon' ? 1 : 0 }); s.held.rot = s.orient(s.held); s.moveTo(0); frame(60); clear();
      finger('pointerdown', mid); for (let i = 1; i <= 21; i++) { finger('pointermove', mid + (way * innerWidth * 0.55 * i) / 21); frame(); }
      frame(33); const lift = log.length; finger('pointerup', mid + way * innerWidth * 0.55); const n = s.pieces.length; frame(80);
      return { log: [...log], lift, n, x: s.pieces[n]?.pos.x };
    }, [kind, way]);
    const past = (b) => (b ? (way > 0 ? b[2] - (W - 14) : 0 - b[0]) : -1e3), touch = r.log.findIndex((l, i) => i >= r.lift && l.n > r.n && l.landed), end = touch < 0 ? r.lift + 14 : touch;
    const held = Math.max(...r.log.slice(0, r.lift).map((l) => past(l.held))), falling = Math.max(...r.log.slice(r.lift, end).map((l) => past(l.n > r.n ? l.last : l.held))), still = r.log.slice(29, r.lift).map((l) => l.base[0]), air = r.log.slice(r.lift, end).map((l) => l.base[0]), range = (a) => Math.max(...a) - Math.min(...a), after = r.log.slice(end).map((l) => l.base[0]);
    const pan = r.log.map((l) => l.base[0]), speed = Math.max(...pan.slice(1).map((v, i) => Math.abs(v - pan[i]))) * 60, goal = after.at(-1), home = after.findIndex((v) => Math.abs(v - goal) < 4) / 60, back = Math.max(...after.slice(1).map((v, i) => Math.abs(v - after[i]))) * 60;
    say(held < 0 && falling < 0 && range(still) < 2 && range(air) < 2, device.padEnd(8), `drag ${String(n).padStart(2)} pieces, ${kind} ${way > 0 ? 'right' : 'left '}`, `past the edge: held ${f1(held)} falling ${f1(falling)} px. World slides ${f1(range(pan))} px, up to ${f1(speed)} px/s; ${f1(range(still))} under a still thumb, ${f1(range(air))} during the fall; home ${f1(home)} s after contact, up to ${f1(back)} px/s`);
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
  if (want('fall')) {
    await stand(page, tables(20));
    const log = await page.evaluate(() => { const { S, frame, clear, log } = window.__rig, s = S.sim; clear(); s.strikes = 1; s.lastWarn.push(s.time - 3, s.time - 3); for (let i = 1; i < 14 && !s.over; i++) { for (let k = 0; k < 200 && !s.canDrop && !s.over; k++) frame(); if (s.over) break; Object.assign(s.held, { kind: 'pad', pose: 0 }); s.held.rot = s.orient(s.held); s.moveTo(i * 0.3); s.drop(); frame(60); } frame(220); return [...log]; });
    const at = log.findIndex((l) => l.mode === 'fall'), end = log.findIndex((l) => l.mode === 'end'), fall = log.slice(at, end < 0 ? undefined : end);
    if (at < 0) { say(false, device, 'fall: it never fell'); } else {
      const shut = fall.slice(1).reduce((m, l, i) => Math.max(m, fall[i].w - l.w), 0), good = (l) => l.high > H * 0.24 && l.high < H * 0.67, when = fall.findIndex((l, i) => fall.slice(i).every(good)), peak = Math.max(...fall.slice(1).map((l, i) => Math.abs(l.y - fall[i].y))) * 60;
      say(shut < 0.002 && when >= 0 && when < 40, device.padEnd(8), 'fall', `heap framed for good after ${Math.round(when * 16.7)} ms, view ${fall.filter((_, i) => i % 15 === 0).map((l) => l.w.toFixed(2)).join(' ')}, heap at ${fall.filter((_, i) => i % 15 === 0).map((l) => l.high.toFixed(0)).join(' ')} of ${H}, camera up to ${f1(peak)} units/s`);
    }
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
