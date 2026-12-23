// The end of a run, on five phones: a second tap never skips the score, the count never passes it, the pill waits for it, and Share always answers once.
// usage: URL=http://localhost:4173 node scripts/lab/end.mjs            Needs a VITE_LAB build.
import { open, plan, tables, DEVICES } from './browser.mjs';
DEVICES.short = { viewport: { width: 375, height: 548 }, deviceScaleFactor: 2 };
let bad = 0;
const check = (ok, name, got) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : JSON.stringify(got)); };
/** Pins the score, knocks the tower over, and logs every frame of the end screen. */
async function run(device, cm, best, taps = []) {
  const { browser, ctx, page, errors } = await open({ device }), { width: w, height: h } = DEVICES[device].viewport, saved = [];
  page.on('download', (d) => saved.push(d.suggestedFilename()));
  await page.evaluate((best) => { best ? localStorage.setItem('stacked.best', best) : localStorage.clear(); }, best);
  await page.reload(); await page.waitForFunction(() => window.__stacked); await page.waitForTimeout(900);
  await page.evaluate(() => {
    window.__down = []; addEventListener('pointerdown', () => window.__down.push(performance.now()), true);
    window.__sheets = []; let up = false;                                       // like a phone: one sheet at a time
    Object.defineProperty(Navigator.prototype, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: async (d) => { if (up) throw new DOMException('', 'InvalidStateError'); up = true; window.__sheets.push(d.files?.[0]?.name ?? d.text); await new Promise((r) => setTimeout(r, 700)); up = false; } });
    const log = (window.__log = []); let t0 = 0;
    const f = (t) => {
      const el = document.querySelector('.end:not(.gone)');
      if (el) { t0 ||= t; const pill = el.querySelector('.rank .pill'); log.push({ t: t - t0, shown: [...el.querySelectorAll('.digits>span')].map((c) => c.querySelector('i:last-child').textContent).reverse().join(''), right: Math.max(...[...el.querySelectorAll('.digits>span')].filter((c) => c.textContent).map((c) => c.getBoundingClientRect().right)), cm: el.querySelector('.cm').getBoundingClientRect().left, pill: pill ? Number(getComputedStyle(pill.parentElement).opacity) : 0 }); }
      requestAnimationFrame(f);
    }; f(0);
  });
  await plan(page, tables(cm > 30 ? 12 : 3)); await page.waitForTimeout(400);
  // Shoved off again and again. Each time counts as new trouble: left alone, all of it would be one mistake and cost one cross.
  for (let k = 0; k < 14 && (await page.evaluate((cm) => { const s = window.__stacked, sim = s.sim; if (s.mode !== 'play') return false; Object.defineProperty(sim, 'scoreCm', { get: () => cm, configurable: true }); for (const w of sim.tellings) w.t = w.plain = w.done = sim.time - 5; for (const p of sim.pieces) if (!p.lost) { p.body.wakeUp(); p.body.setLinvel({ x: 9, y: 0, z: 3 }, true); } if (sim.held && sim.canDrop) { sim.moveTo(1.9); sim.drop(); } return true; }, cm)); k++) await page.waitForTimeout(900);
  for (const [wait, y] of taps) { await page.waitForTimeout(wait); await page.touchscreen.tap(w / 2, h * y); }
  await page.waitForFunction(() => window.__stacked.mode === 'end' || window.__log.length, null, { polling: 16, timeout: 25000 });
  return { browser, ctx, page, errors, saved };
}
for (const device of ['short', 'se', 'pro', 'android', 'wide']) {
  const { browser, page, errors } = await run(device, 214, 180);
  await page.waitForTimeout(3000);
  const log = await page.evaluate(() => window.__log), over = log.filter((f) => Number(f.shown) > 214), wide = log.filter((f) => f.t > 320 && f.right > f.cm), early = log.find((f) => f.pill && f.shown !== '214');
  check(log.at(-1).shown === '214' && !over.length, `${device}: the count stops at 214 and never passes it`, over.slice(0, 3));
  check(!wide.length, `${device}: the figures never reach the unit`, wide.slice(0, 3));
  check(!early, `${device}: no pill before the number`, early);
  check(!errors.length, `${device}: nothing in the console`, errors); await browser.close();
}
for (const gap of [250, 350, 450]) for (let k = 0; k < 4; k++) {
  const { browser, page } = await run('se', 90, 84, [[1300, 0.82], [gap, 0.82]]); await page.waitForTimeout(1500);
  const { mode, real } = await page.evaluate(() => ({ mode: window.__stacked.mode, real: Math.round(window.__down.at(-1) - window.__down.at(-2)) })); await browser.close();
  if (real > gap + 100 && k < 3) continue;                                       // a busy machine taps late: that is another gap, so go again
  check(mode === 'end', `two taps ${gap} ms apart leave the score up`, { mode, real }); break;
}
{
  const { browser, ctx, page, saved, errors } = await run('se', 57, 84); await ctx.setOffline(true); await page.waitForTimeout(1600);
  const b = await page.locator('.end .share').boundingBox(), tap = () => page.touchscreen.tap(b.x + 40, b.y + 20);
  await tap(); await page.waitForTimeout(150); await tap(); await page.waitForTimeout(1200);
  check((await page.evaluate(() => window.__sheets)).join() === 'stacked-57cm.png' && !saved.length, 'two taps on Share with no signal: one sheet, nothing saved', [await page.evaluate(() => window.__sheets), saved]);
  await page.evaluate(() => Object.defineProperty(Navigator.prototype, 'canShare', { value: () => false, configurable: true })); await tap(); await tap(); await page.waitForTimeout(800);
  check(saved.length === 1 && (await page.textContent('.end .share')) === 'Saved it', 'a phone that cannot share saves it, once, and says so', saved); check(!errors.length, 'nothing in the console', errors); await browser.close();
}
{ const { browser, page } = await run('se', 4, 0); await page.waitForTimeout(1500); const got = await page.evaluate(() => [document.querySelector('.rank').textContent, window.__stacked.pip.now]); check(got.join() === ',unimpressed', 'a first run is no record', got); await browser.close(); }
process.exit(bad ? 1 : 0);
