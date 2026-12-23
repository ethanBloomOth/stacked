// Real-time frame capture of one moment, with real touches. usage: strip.mjs <out dir> <device> <pieces first> <pad|tampon|liner> <pose> <x> <pre ms> <post ms>
// Writes f0000.jpg... named by milliseconds after the finger lifts, so motion can be read frame by frame.
// The finger rests a quarter of a second and lifts, as in play. TAP=1 does a quick still tap instead. TWICE=<ms> follows that tap with a second one so many ms later, which catches the piece and turns it.
import { mkdirSync, writeFileSync } from 'node:fs';
import { open, plan, mixed, tables } from './browser.mjs';
const [out, device = 'pro', first = 1, kind = 'pad', pose = 0, x = 0, pre = 120, post = 900] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const { browser, page, errors } = await open({ device });
await plan(page, Number(first) > 20 ? tables(Number(first)) : mixed(Number(first)).map(([k, a, p]) => (Number(first) < 3 ? ['pad', 0, 0] : [k, a, p])));
await page.waitForTimeout(1200);
await page.evaluate(([kind, pose, x]) => { const s = window.__stacked.sim; Object.assign(s.held, { kind, pose }); s.held.rot = s.orient(s.held); s.moveTo(x); }, [kind, Number(pose), Number(x)]);
await page.waitForTimeout(500);
const c = await page.context().newCDPSession(page), frames = [];
c.on('Page.screencastFrame', (f) => { frames.push({ t: f.metadata.timestamp * 1000, data: f.data }); c.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
const { width, height } = page.viewportSize();
await c.send('Page.startScreencast', { format: 'jpeg', quality: 88, everyNthFrame: 1, maxWidth: width * 2, maxHeight: height * 2 });
await page.waitForTimeout(Number(pre));
const lifted = await page.evaluate(([x, y, hold, twice]) => { const el = document.elementFromPoint(x, y), f = (t) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y })); f('pointerdown'); return new Promise((ok) => setTimeout(() => { f('pointerup'); ok(Date.now()); if (twice) setTimeout(() => { f('pointerdown'); setTimeout(() => f('pointerup'), 70); }, twice); }, hold)); }, [width / 2, height * 0.7, process.env.TAP || process.env.TWICE ? 90 : 260, Number(process.env.TWICE ?? 0)]);
await page.waitForTimeout(Number(post)); await c.send('Page.stopScreencast');
const log = await page.evaluate(() => { const s = window.__stacked.sim; return { pieces: s.pieces.length, cm: s.scoreCm, strikes: s.strikes, streak: s.streak }; });
for (const f of frames) writeFileSync(`${out}/f${f.t < lifted ? '-' : '+'}${String(Math.abs(Math.round(f.t - lifted))).padStart(4, '0')}.jpg`, Buffer.from(f.data, 'base64'));
const gaps = frames.slice(1).map((f, i) => f.t - frames[i].t).sort((a, b) => a - b);
console.log(`${frames.length} frames, median gap ${gaps[gaps.length >> 1]?.toFixed(1)} ms, worst ${gaps.at(-1)?.toFixed(1)}`, JSON.stringify(log), errors.slice(0, 3));
await browser.close();
