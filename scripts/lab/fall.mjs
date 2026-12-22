// Is every fall one unbroken movement? Cranks the game frame by frame, reads the height each piece is really drawn at, and checks that no step before contact is smaller than the one before it.
// Every product, let go after a hold, after a tap, straight after a turn, and with the tap's timer running late, at four frame rates. usage: fall.mjs [v]   (v prints every step in CSS pixels)
import { open, plan } from './browser.mjs';
const { browser, page, ctx, errors } = await open({ device: 'pro', wait: false });
await ctx.addInitScript(() => {
  const raf = window.requestAnimationFrame.bind(window), later = window.setTimeout.bind(window), W = (window.__crank = { on: false, now: 0, late: 0, q: [], timers: [] });
  window.requestAnimationFrame = (f) => (W.on ? W.q.push(f) : raf((t) => { if (W.on) W.q.push(f); else { W.now = t; f(t); } }));
  window.setTimeout = (f, ms, ...a) => (W.on && ms === 220 ? W.timers.push([W.now + ms + W.late, f]) + 1e9 : later(f, ms, ...a));
  W.frame = (ms) => { W.now += ms; for (const t of W.timers.splice(0)) if (t[0] <= W.now) t[1](); else W.timers.push(t); const q = W.q; W.q = []; for (const f of q) f(W.now); };
});
await page.reload(); await page.waitForFunction(() => window.__stacked, null, { timeout: 45000 });
let bad = 0;
for (const kind of ['pad', 'liner', 'tampon']) for (const how of ['held', 'tap', 'turned', 'late']) for (const rate of [60, 120, 30, 0]) {
  await page.evaluate(() => { window.__crank.on = false; window.__stacked.begin(); }); await plan(page, [['pad', 0, 0]]);
  const r = await page.evaluate(async ([kind, how, rate]) => {
    const S = window.__stacked, s = S.sim, W = window.__crank, el = document.elementFromPoint(196, 600), f = (t, id = 7) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', isPrimary: id === 7, clientX: X, clientY: 600 })); let X = 196;
    W.on = true; W.late = how === 'late' ? 200 : 0; await new Promise((ok) => setTimeout(ok, 340));      // a tap straight after another is a double tap
    Object.assign(s.held, { kind, pose: 0 }); s.held.rot = s.orient(s.held); s.moveTo(0);
    let y = 0, n = s.pieces.length, i = 0; const w = S.products.write; S.products.write = function (k, ...a) { if (k === kind) y = this.p.y; return w.call(this, k, ...a); };
    const step = () => W.frame(rate ? 1000 / rate : [16.7, 16.7, 33.3, 8.3, 25][i++ % 5]);
    for (let j = 0; j < 60; j++) step();
    f('pointerdown'); if (how === 'held' || how === 'turned') await new Promise((ok) => setTimeout(ok, 230)); for (let j = 0; j < 3; j++) step();
    if (how === 'turned') { f('pointerdown', 8); f('pointerup', 8); X += 12; f('pointermove'); X += 1; f('pointermove'); step(); }
    const out = [], from = y; let was = y, t0 = W.now; f('pointerup');
    for (let j = 0; j < 90 && !(s.pieces[n]?.landed); j++) { const a = W.now; step(); if (!s.pieces[n]?.landed) out.push([((was - y) / (W.now - a)) * (1000 / 60) / S.rig.perPixel, W.now - a]); was = y; }
    S.products.write = w; f('pointercancel'); return { out, ms: Math.round(W.now - t0), landed: !!s.pieces[n]?.landed, fell: from - y };
  }, [kind, how, rate]);
  const px = r.out.map((o) => o[0]), worst = Math.min(...px.slice(1).map((v, i) => v - px[i])), ok = r.landed && worst > -0.35 && (how === 'turned' || px[0] > -0.2);      // a tampon turned upright is still rising onto its foot as it goes
  if (!ok) bad++;
  console.log(ok ? 'ok ' : 'BAD', kind.padEnd(6), how.padEnd(6), String(rate || 'mixed').padStart(5), 'Hz', `contact ${r.ms} ms, worst change ${worst.toFixed(2)} px`, !ok || process.argv[2] ? px.slice(0, 40).map((v) => v.toFixed(1)).join(' ') : '');
}
console.log(bad ? `${bad} falls are broken` : 'every fall is smooth', errors.slice(0, 2)); await browser.close(); process.exit(bad ? 1 : 0);
