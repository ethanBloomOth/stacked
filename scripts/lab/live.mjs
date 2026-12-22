// Plays the public build, untouched, with real touch events. The page's one random number is pinned so the pieces come in a known
// order (see script.ts), and every one is let go dead centre, turned flat. Reports real frame times once fifty have landed.
// usage: URL=https://... live.mjs <device> [cpu throttle] [pieces, up to 110] [out dir]
import { mkdirSync } from 'node:fs';
import { open } from './browser.mjs';
const SEED = 41, TURNS = '00000001100002101100100000200020012000100100020001200000100100100000110200000110000100001011210001000001100001';
const [device = 'pro', throttle = '1', n = '60', out] = process.argv.slice(2);
if (out) mkdirSync(out, { recursive: true });
const { browser, ctx, page, errors } = await open({ device, wait: false, url: 'about:blank' });
await ctx.addInitScript((seed) => {
  const real = crypto.getRandomValues.bind(crypto); crypto.getRandomValues = (a) => (a instanceof Uint32Array && a.length === 1 ? ((a[0] = seed), a) : real(a));
  const F = (window.__frames = []); let last = 0; const f = (t) => { if (last) F.push(t - last); last = t; requestAnimationFrame(f); }; requestAnimationFrame(f);
}, SEED);
await page.goto(process.env.URL); await page.waitForSelector('.cover .go', { timeout: 60000 });
const cdp = await ctx.newCDPSession(page), { width: w, height: h } = page.viewportSize(), X = w / 2, Y = Math.round(h * 0.72);
if (Number(throttle) > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(throttle) });
const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) }), wait = (ms) => page.waitForTimeout(ms), shot = (s) => out && page.screenshot({ path: `${out}/${device}-${s}.png` });
await wait(1200); await shot('title'); await page.tap('.cover .go'); await wait(1400);
const read = () => page.evaluate(() => document.querySelector('.hud')?.innerText.replace(/\s+/g, ' ').slice(0, 80)), report = [];
let mark = 0;
for (let i = 0; i < Number(n); i++) {
  const turns = Number(TURNS[i]);
  for (let k = 0; k < turns; k++) { await send('touchStart', [[X, Y, 1]]); await wait(30); await send('touchStart', [[X, Y, 1], [X + 60, Y, 2]]); await wait(40); await send('touchEnd', []); await wait(320); }      // a second finger turns it
  await send('touchStart', [[X, Y, 1]]); await wait(260); await send('touchEnd', []); await wait(760);
  if (i === 49) { mark = await page.evaluate(() => window.__frames.length); await shot('50'); }
  if (i % 20 === 19) await shot(`p${i + 1}`);
}
await wait(Number(n) > 50 ? 1500 : 6000);
const f = (await page.evaluate((m) => window.__frames.slice(m + 12), mark)).sort((a, b) => a - b), at = (q) => f[Math.min(f.length - 1, Math.floor(f.length * q))]?.toFixed(1);
await shot('end');
const over = await page.$('.cover .go') !== null;
console.log(device, `x${throttle}`, `${n} pieces${over ? ', RUN ENDED EARLY' : ', still standing'}`, `frames ${f.length}`, `p50 ${at(0.5)} p95 ${at(0.95)} p99 ${at(0.99)} worst ${at(1)} ms`, `over 20 ms ${((f.filter((v) => v > 20).length / f.length) * 100).toFixed(1)}%`, errors.length ? errors.slice(0, 4) : 'console silent');
await browser.close(); process.exit(over ? 1 : 0);
