// usage: turntable.mjs <outDir> [name ...]. Needs `npx vite --port 4184` running; set URL to change the address.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
const [dir, ...only] = process.argv.slice(2), HALF = Math.PI / 2;
mkdirSync(dir, { recursive: true });
const SHOTS = {
  'pad-above': { kind: 'pad', yaw: 0, pitch: HALF, w: 1400, h: 1000 },
  'pad-game': { kind: 'pad', yaw: 0.3, pitch: 0.15, w: 1400, h: 500 },
  'pad-side': { kind: 'pad', yaw: 0, pitch: 0.02, w: 1400, h: 400 },
  'pad-end': { kind: 'pad', pose: 1, yaw: 0, pitch: 0.02, w: 1400, h: 400 },
  'pad-quarter': { kind: 'pad', yaw: 0.6, pitch: 0.6, w: 1400, h: 1000 },
  'pad-close': { kind: 'pad', yaw: 0.5, pitch: 0.5, span: 0.9, at: [0.5, 0, 0.25], w: 1400, h: 1000 },
  'pad-back': { kind: 'pad', flip: true, yaw: 0.3, pitch: 1.0, w: 1400, h: 1000 },
  'pad-pile': { kind: 'pad', pile: 4, yaw: 0.3, pitch: 0.15, w: 1400, h: 600 },
  'pad-ghost': { kind: 'pad', pile: 2, ghost: true, yaw: 0.3, pitch: 0.15, w: 1400, h: 600, bg: '#150609' },
  'tampon-side': { kind: 'tampon', pose: 2, yaw: 0, pitch: 0.02, span: 1.9, w: 1400, h: 700 },
  'tampon-stand': { kind: 'tampon', pose: 1, yaw: 0.3, pitch: 0.15, span: 1.0, w: 900, h: 1100 },
  'tampon-tip': { kind: 'tampon', pose: 1, yaw: 0.4, pitch: 0.8, span: 0.4, at: [0, 0.45, 0], w: 1000, h: 1000 },
  'tampon-roller': { kind: 'tampon', pose: 0, yaw: 0.3, pitch: 0.3, span: 1.0, w: 1000, h: 800 },
  'tampon-quarter': { kind: 'tampon', pose: 2, yaw: -0.7, pitch: 0.45, span: 1.5, w: 1400, h: 900 },
  'tampon-hang': { kind: 'tampon', pose: 1, ground: false, yaw: 0.3, pitch: 0.1, span: 1.4, at: [0, -0.3, 0], w: 900, h: 1100 },
  'liner-above': { kind: 'liner', yaw: 0, pitch: HALF, span: 1.75, w: 1400, h: 800 },
  'liner-quarter': { kind: 'liner', yaw: 0.6, pitch: 0.6, span: 1.7, w: 1400, h: 900 },
  'liner-game': { kind: 'liner', yaw: 0.3, pitch: 0.15, span: 1.8, w: 1400, h: 400 },
};
// Film over film and film over cushions, where wings used to cut through. film.ts measures the same layouts.
const P = (x, pose = 0) => ['pad', x, pose], T = (x, pose = 2) => ['tampon', x, pose], L = (x, pose = 0) => ['liner', x, pose];
const LAYERS = { bridge: [P(-0.4, 1), P(0.4, 1), P(0)], turn: [P(-0.4, 1), P(0.4, 1)], tilt: [T(0), P(0.1), P(-0.05)], cross: [P(0, 1), P(0), P(0, 1), P(0)] };
for (const [name, stack] of Object.entries(LAYERS)) for (const [view, yaw, pitch] of [['game', 0.3, 0.15], ['above', 0.3, 0.7]]) SHOTS[`stack-${name}-${view}`] = { kind: 'pad', stack, yaw, pitch, w: 1400, h: view === 'game' ? 600 : 1000 };
// Where the string goes when a tampon stands in the middle of something, near an edge, lies down, or points away.
const STRINGS = { pad: [P(0), T(0, 1)], liner: [L(0), T(0, 1)], turned: [P(0, 1), T(0, 1)], edge: [P(0), T(-0.5, 1), T(0.5, 1)], lying: [P(0), T(0)], rolling: [P(0), T(0, 0)] };
for (const [name, stack] of Object.entries(STRINGS)) for (const [view, yaw, pitch] of [['front', 0.3, 0.15], ['side', 1.1, 0.08]]) SHOTS[`string-${name}-${view}`] = { kind: 'pad', stack, yaw, pitch, span: 1.5, at: [0, 0.15, 0.15], w: 1400, h: 700 };
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }), page = await browser.newPage({ viewport: { width: 1400, height: 1100 } });
page.on('console', (m) => { if (!/vite/.test(m.text())) console.log('CONSOLE', m.text().slice(0, 1500)); });
page.on('pageerror', (e) => console.log('ERROR', e.message));
await page.goto(`${process.env.URL ?? 'http://localhost:4184'}/scripts/lab/turntable.html`);
await page.waitForFunction(() => window.ready, null, { timeout: 30000 });
for (const [name, shot] of Object.entries(SHOTS)) {
  if (only.length && !only.some((o) => name.startsWith(o))) continue;
  await page.evaluate((s) => window.shoot(s), shot);
  await page.locator('canvas').screenshot({ path: `${dir}/${name}.png` });
}
if (!only.length || only.includes('thumb')) for (const [k, n] of [['pad', 2], ['tampon', 3], ['liner', 2]]) for (let p = 0; p < n; p++) writeFileSync(`${dir}/thumb-${k}${p}.png`, Buffer.from((await page.evaluate(([k, p]) => window.thumb(k, p), [k, p])).split(',')[1], 'base64'));
await browser.close();
