// Opens the running build on an emulated phone with the real GPU.
import { chromium, webkit } from 'playwright';
export const DEVICES = {
  se: { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2 },
  pro: { viewport: { width: 393, height: 852 }, deviceScaleFactor: 3 },
  android: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625 },
  wide: { viewport: { width: 480, height: 640 }, deviceScaleFactor: 2 },
  big: { viewport: { width: 527, height: 1040 }, deviceScaleFactor: 2.55 },      // the biggest Android, with everything on it set to its smallest
  land: { viewport: { width: 852, height: 393 }, deviceScaleFactor: 3 },
};
export async function open({ device = 'pro', url = process.env.URL ?? 'http://localhost:4173', engine = 'chromium', throttle = 1, video = null, wait = true } = {}) {
  const d = DEVICES[device];
  const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ ...d, screen: d.viewport, isMobile: true, hasTouch: true, ...(video ? { recordVideo: { dir: video, size: d.viewport } } : {}) });
  // Desktop WebKit reports no touch points even when emulating a phone, which would land it on the gate.
  if (engine === 'webkit') await ctx.addInitScript(() => { Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5, configurable: true }); const m = window.matchMedia.bind(window); window.matchMedia = (q) => (/pointer:\s*coarse/.test(q) ? ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} }) : m(q)); });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() !== 'debug') errors.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  if (throttle > 1 && engine === 'chromium') { const c = await ctx.newCDPSession(page); await c.send('Emulation.setCPUThrottlingRate', { rate: throttle }); }
  await page.goto(url);
  if (wait) await page.waitForFunction(() => window.__stacked, null, { timeout: 45000 });
  return { browser, ctx, page, errors };
}
/** Fast-forwards a planned stack in the live game: [[kind, x, pose], ...]. Needs a VITE_LAB build. */
export const plan = (page, steps) => page.evaluate((steps) => {
  const s = window.__stacked; if (s.mode !== 'play') document.querySelector('.cover .go').click();
  for (const [kind, x, pose] of steps) {
    const sim = s.sim; let g = 0;
    while (!(sim.canDrop && sim.settled) && !sim.over && g++ < 600) sim.step();
    if (sim.over || !sim.held) break;
    Object.assign(sim.held, { kind, pose }); sim.held.rot = sim.orient(sim.held); sim.moveTo(x); sim.drop();
  }
  const sim = s.sim; for (let i = 0; i < 200; i++) sim.step();
  return { n: sim.pieces.length, cm: sim.scoreCm, strikes: sim.strikes, over: sim.over };
}, steps);
export const tables = (n) => Array.from({ length: n }, (_, i) => (i % 4 === 0 || i % 4 === 3 ? ['pad', 0, 0] : ['tampon', i % 4 === 1 ? -0.55 : 0.55, 1]));
/** The same everyday pile as the physics bench's "mixed": turned pads, liners and lying tampons. */
export const mixed = (n) => Array.from({ length: n }, (_, i) => (i % 5 === 3 ? ['liner', 0.05, 0] : i % 5 === 4 ? ['tampon', 0.05, 2] : ['pad', 0.05 * Math.sin(i), i % 3 ? 0 : 1]));
