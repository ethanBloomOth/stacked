// Plays the real game with real touches: finds the held piece on screen, drags it, lets go. usage: drive.mjs <out dir> <device> <pieces> [engine]
import { mkdirSync } from 'node:fs';
import { open } from './browser.mjs';
const [out, device = 'pro', n = 12, engine = 'chromium'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const { browser, page, errors } = await open({ device, engine });
const { width, height } = page.viewportSize(), touch = async (type, x, y) => page.evaluate(([type, x, y]) => {
  const el = document.elementFromPoint(x, y) ?? document.body;
  el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, buttons: type === 'pointerup' ? 0 : 1 }));
}, [type, x, y]);
await page.screenshot({ path: `${out}/00-title.png` });
await page.tap('.go'); await page.waitForTimeout(1300);
await page.screenshot({ path: `${out}/01-start.png` });
for (let i = 0; i < Number(n); i++) {
  await page.waitForFunction(() => window.__stacked.sim.canDrop || window.__stacked.sim.over, null, { timeout: 5000 }).catch(() => {});
  if (await page.evaluate(() => window.__stacked.sim.over)) break;
  const x = width / 2, y = height * 0.7, dx = Math.round(Math.sin(i * 1.7) * 26);
  await touch('pointerdown', x, y);
  for (let k = 1; k <= 6; k++) { await touch('pointermove', x + (dx * k) / 6, y); await page.waitForTimeout(16); }
  if (i % 4 === 1) await page.screenshot({ path: `${out}/${String(i + 2).padStart(2, '0')}-held.png` });
  await page.waitForTimeout(320); await touch('pointerup', x + dx, y); await page.waitForTimeout(330);
  if (i % 4 === 2) await page.screenshot({ path: `${out}/${String(i + 2).padStart(2, '0')}-landed.png` });
}
await page.waitForTimeout(600);
console.log(await page.evaluate(() => { const s = window.__stacked.sim; return JSON.stringify({ pieces: s.pieces.length, cm: s.scoreCm, strikes: s.strikes, over: s.over, mode: window.__stacked.mode }); }), errors.slice(0, 4));
await page.screenshot({ path: `${out}/99-last.png` });
await browser.close();
