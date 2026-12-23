// Plays the public build for minutes on end, run after run, with real touch events, and asks whether it gets slower. The pieces are the
// same as live.mjs. Each run is stacked to sixty, thrown over the edge until it ends, and started again.
// Reports every minute: frame times, the work the page does per frame, and its memory. usage: URL=https://... soak.mjs <device> [cpu throttle] [minutes]
import { readFileSync } from 'node:fs';
import { open } from './browser.mjs';
const [device = 'android', throttle = '4', minutes = '5'] = process.argv.slice(2), live = readFileSync(new URL('./live.mjs', import.meta.url), 'utf8');
const SEED = Number(live.match(/SEED = (\d+)/)[1]), TURNS = live.match(/TURNS = '(\d+)'/)[1];
const { browser, ctx, page, errors } = await open({ device, wait: false, url: 'about:blank' });
await ctx.addInitScript((seed) => {
  const real = crypto.getRandomValues.bind(crypto); crypto.getRandomValues = (a) => (a instanceof Uint32Array && a.length === 1 ? ((a[0] = seed), a) : real(a));
  const F = (window.__frames = []); let last = 0; const f = (t) => { if (last) F.push(t - last); last = t; requestAnimationFrame(f); }; requestAnimationFrame(f);
}, SEED);
await page.goto(process.env.URL); await page.waitForSelector('.cover .go', { timeout: 60000 });
const cdp = await ctx.newCDPSession(page), { width: w, height: h } = page.viewportSize(), X = w / 2, Y = Math.round(h * 0.72);
if (Number(throttle) > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(throttle) });
await cdp.send('Performance.enable');
const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) }), wait = (ms) => page.waitForTimeout(ms);
const metrics = async () => { const { metrics } = await cdp.send('Performance.getMetrics'), g = (n) => metrics.find((m) => m.name === n)?.value ?? 0; return { task: g('TaskDuration'), heap: g('JSHeapUsedSize') / 1e6, nodes: g('Nodes') }; };
const start = Date.now(), end = start + Number(minutes) * 60000, ended = async () => (await page.$('.cover .go')) !== null;
let runs = 0, pieces = 0, minute = 1, was = await metrics(), bad = 0;
const report = async (force) => {
  if (!force && Date.now() < start + minute * 60000) return;
  const f = (await page.evaluate(() => window.__frames.splice(0))).slice(2).sort((a, b) => a - b), at = (q) => f[Math.min(f.length - 1, Math.floor(f.length * q))]?.toFixed(1), now = await metrics(), slow = (f.filter((v) => v > 20).length / f.length) * 100;
  if (slow > 1) bad++;
  console.log(`${device} x${throttle} minute ${minute++}: frames ${f.length}, p50 ${at(0.5)} p95 ${at(0.95)} p99 ${at(0.99)} worst ${at(1)} ms, over 20 ms ${slow.toFixed(2)}%, busy ${(((now.task - was.task) / f.length) * 1000).toFixed(1)} ms a frame, memory ${now.heap.toFixed(0)} MB, page nodes ${now.nodes}`);
  was = await metrics();
};
await wait(1200);
while (Date.now() < end) {
  await page.tap('.cover .go'); await wait(1400); runs++;
  for (let i = 0; i < 60 && Date.now() < end && !(await ended()); i++) {
    for (let k = 0; k < Number(TURNS[i]); k++) { await send('touchStart', [[X, Y, 1]]); await wait(30); await send('touchStart', [[X, Y, 1], [X + 60, Y, 2]]); await wait(40); await send('touchEnd', []); await wait(320); }
    await send('touchStart', [[X, Y, 1]]); await wait(260); await send('touchEnd', []); await wait(760); pieces++; await report();
  }
  for (let i = 0; i < 40 && !(await ended()); i++) {
    await send('touchStart', [[X, Y, 1]]); for (let k = 1; k <= 8; k++) { await send('touchMove', [[X + (w * 0.48 * k) / 8, Y, 1]]); await wait(16); }
    await wait(120); await send('touchEnd', []); await wait(900); await report();
  }
  await wait(5000);
}
await report(true);
console.log(device, `x${throttle}`, `${runs} runs, ${pieces} pieces in ${((Date.now() - start) / 60000).toFixed(1)} minutes,`, bad ? `${bad} minutes with more than 1% slow frames` : 'steady', errors.length ? errors.slice(0, 4) : 'console silent');
await browser.close(); process.exit(bad || errors.length ? 1 : 0);
