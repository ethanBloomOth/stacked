// What does the game do about a phone that is too slow for it? Plays the public build on a stepped clock on seven kinds of phone and lists every size the picture goes through.
// How long each frame takes is worked out from how many pixels it had, the way a real screen hands frames out: on the beat, with one more waiting in the queue.
// The frame on which the size changes is read back and must be as bright as the one before it. usage: URL=http://localhost:<port> pixels.mjs [chromium|webkit] [pro|se|android] [first words of one phone]
import { open } from './browser.mjs';
const [engine = 'chromium', device = 'pro', only = ''] = process.argv.slice(2);
/** `gpu` is what a full-size picture costs in ms, and `cpu` what no size can change, both by seconds into the run. `beat` is the time between two frames the screen will show. */
const PHONES = {
  'quick enough': { gpu: () => 11, want: [1, 1, 0] },
  'saving its battery': { beat: () => 1000 / 30, gpu: () => 11, want: [1, 1, 0] },
  'starts saving, stops': { beat: (s) => (s > 8 && s < 50 ? 1000 / 30 : 1000 / 60), gpu: () => 11, want: [1, 1, 0] },
  'a fifth too slow': { gpu: () => 20, want: [0.6, 0.95, 5] },
  'far too slow': { gpu: () => 38, want: [0.6, 0.8, 5] },
  'two short spells': { cpu: (s) => ((s > 20 && s < 22) || (s > 60 && s < 62) ? 24 : 1), gpu: () => 11, want: [1, 1, 4] },
  'slow, but not from pixels': { cpu: () => 23, gpu: () => 9, want: [1, 1, 4] },
  'slow only while it is hot': { gpu: (s) => (s < 25 ? 27 : 10), want: [0.85, 1, 4] },
};
let bad = 0;
for (const [name, phone] of Object.entries(PHONES).filter(([k]) => k.startsWith(only))) {
  const { browser, ctx, page, errors } = await open({ device, engine, wait: false, url: 'about:blank' });
  await ctx.addInitScript(() => {
    crypto.getRandomValues = (a) => a.fill(41);
    const raf = window.requestAnimationFrame.bind(window), W = (window.__crank = { on: false, now: 0, q: [] });
    window.requestAnimationFrame = (f) => (W.on ? W.q.push(f) : raf((t) => { if (W.on) W.q.push(f); else { W.now = t; f(t); } }));
    W.frame = (ms) => { W.now += ms; const q = W.q; W.q = []; for (const f of q) f(W.now); };
  });
  await page.goto(process.env.URL ?? 'http://localhost:4211'); await page.waitForSelector('.cover .go', { timeout: 60000 }); await page.waitForTimeout(900); await page.tap('.cover .go'); await page.waitForTimeout(1300);
  await page.evaluate(() => {
    const W = window.__crank, cv = document.querySelector('canvas.gl'), gl = cv.getContext('webgl2'), full = cv.width * cv.height;
    // Straight from the buffer the screen is about to be given, forty lines across the lower two thirds.
    const light = () => { const w = cv.width, d = new Uint8Array(w * 4); let s = 0; for (let k = 1; k < 41; k++) { gl.readPixels(0, Math.round((cv.height * k) / 60), w, 1, gl.RGBA, gl.UNSIGNED_BYTE, d); for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; } return s / w / 120; };
    W.on = true; const P = (window.__p = { t: 0, done: 0, was: cv.width, lit: 0, sizes: [], dark: [], late: 0, n: 0, tail: 0, share: () => (cv.width * cv.height) / full });
    P.step = (beat, gpu, cpu) => {
      P.done = Math.max(P.done, P.t) + Math.max(cpu, gpu * P.share()); let next = P.t + beat; while (next < P.done - beat) next += beat;
      const ms = next - P.t; P.t = next; W.frame(ms); P.n++; if (ms > beat * 1.5) P.tail++;
      const l = light(); if (cv.width !== P.was) { P.sizes.push([(P.t / 1000).toFixed(1), +Math.sqrt(P.share()).toFixed(2)]); if (l < P.lit * 0.9) P.dark.push([(P.t / 1000).toFixed(1), l.toFixed(1), P.lit.toFixed(1)]); P.was = cv.width; } P.lit = l;
    };
  });
  const touch = (type) => page.evaluate((t) => document.elementFromPoint(innerWidth / 2, innerHeight * 0.72).dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: innerWidth / 2, clientY: innerHeight * 0.72 })), type);
  // Ninety seconds of play: a piece every one and a half, dead centre, for the first thirty of them.
  for (let s = 0, k = 0; s < 90; k++) {
    if (s < 30) { await touch('pointerdown'); await page.waitForTimeout(230); }
    s = await page.evaluate(([b, g, c]) => { const P = window.__p; for (let t = P.t + 250; P.t < t; ) P.step(b, g, c); return P.t / 1000; }, [phone.beat?.(s) ?? 1000 / 60, phone.gpu(s), phone.cpu?.(s) ?? 1]);
    if (s < 30) await touch('pointerup');
    s = await page.evaluate(([b, g, c, more]) => { const P = window.__p; P.tail = 0; const a = P.n; for (let t = P.t + more; P.t < t; ) P.step(b, g, c); P.late = P.tail / (P.n - a); return P.t / 1000; }, [phone.beat?.(s) ?? 1000 / 60, phone.gpu(s), phone.cpu?.(s) ?? 1, s < 30 ? 1250 : 2500]);
  }
  const r = await page.evaluate(() => ({ sizes: window.__p.sizes, dark: window.__p.dark, late: window.__p.late, end: Math.sqrt(window.__p.share()) })), [lo, hi, most] = phone.want, ok = r.end >= lo - 0.01 && r.end <= hi + 0.01 && r.sizes.length <= most && !r.dark.length && !errors.length;
  if (!ok) bad++;
  console.log(ok ? 'ok ' : 'BAD', engine, device, name.padEnd(26), `ends at ${r.end.toFixed(2)} of full size, ${(r.late * 100).toFixed(0)}% late frames at the end,`, r.sizes.length ? r.sizes.map(([t, v]) => `${t} s: ${v}`).join(', ') : 'never touched', r.dark.length ? `BLACK FRAMES ${JSON.stringify(r.dark)}` : '', errors.slice(0, 2).join(' '));
  await browser.close();
}
console.log(bad ? `${bad} phones are treated badly` : 'every phone is treated right'); process.exit(bad ? 1 : 0);
