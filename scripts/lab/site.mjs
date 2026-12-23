// Checks a deployed copy of the site from the outside. Needs a fresh dist/ from the same commit, to know which files to ask for.
// usage: URL=https://... site.mjs <out dir> [path to a QR reader that takes a png and prints the text]
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { chromium, webkit } from 'playwright';
const URL_ = process.env.URL.replace(/\/$/, ''), [out, reader] = process.argv.slice(2); mkdirSync(out, { recursive: true });
let bad = 0; const say = (ok, ...a) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'BAD ', ...a); };
const TYPES = { js: 'text/javascript|application/javascript', css: 'text/css', svg: 'image/svg\\+xml', png: 'image/png', avif: 'image/avif', webp: 'image/webp', wasm: 'application/wasm', glb: 'model/gltf-binary|application/octet-stream', woff2: 'font/woff2', html: 'text/html' };

// 1. Every file: 200, the right type, the right cache rule.
for (const f of ['', ...readdirSync('dist/assets').map((a) => `assets/${a}`)]) {
  const r = await fetch(`${URL_}/${f}`), type = r.headers.get('content-type') ?? '', cache = r.headers.get('cache-control') ?? '', want = TYPES[f ? f.split('.').pop() : 'html'];
  say(r.status === 200 && new RegExp(want).test(type) && (f ? /max-age=31536000/.test(cache) && /immutable/.test(cache) : /must-revalidate/.test(cache)), String(r.status), (f || '/').padEnd(44), type.padEnd(26), cache);
}
const lost = await fetch(`${URL_}/assets/game.js.map`); say(!/json/.test(lost.headers.get('content-type') ?? ''), 'no source maps are served');

const phone = { viewport: { width: 393, height: 852 }, screen: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const watch = (p, log) => { p.on('console', (m) => log.push(`${m.type()}: ${m.text()}`)); p.on('pageerror', (e) => log.push(`error: ${e.message}`)); p.on('requestfailed', (r) => { if (!(r.isNavigationRequest() && /ABORTED/.test(r.failure()?.errorText ?? ''))) log.push(`failed: ${r.url()} ${r.failure()?.errorText}`); }); };

// 2. A phone on a slow line: branded from the very first paint, honest bar, then the title.
{
  const ctx = await b.newContext(phone), p = await ctx.newPage(), log = []; watch(p, log);
  const c = await ctx.newCDPSession(p); await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 90_000 });
  let bytes = 0; c.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; });
  await p.addInitScript(() => { window.__bar = []; const f = () => { const e = document.querySelector('[role=progressbar]'), v = e && Number(e.getAttribute('aria-valuenow')); if (v !== null && v !== undefined && window.__bar.at(-1)?.[1] !== v) window.__bar.push([Math.round(performance.now()), v]); requestAnimationFrame(f); }; requestAnimationFrame(f); });
  const go = p.goto(URL_); for (let i = 0; i < 6; i++) { await p.waitForTimeout(i ? 700 : 450); await p.screenshot({ path: `${out}/load-${i}.png` }).catch(() => {}); } await go;
  await p.waitForSelector('.cover .go', { timeout: 90000 }); await p.waitForTimeout(900); await p.screenshot({ path: `${out}/title.png` });
  const bar = await p.evaluate(() => window.__bar), paint = await p.evaluate(() => performance.getEntriesByType('paint').map((e) => `${e.name} ${Math.round(e.startTime)} ms`)), back = await p.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  say(bar.length > 4 && bar.every((v, i) => !i || v[1] >= bar[i - 1][1]), `the bar only climbs, ${bar.length} steps:`, bar.filter((_, i) => i % Math.ceil(bar.length / 8) === 0).map(([t, v]) => `${v}@${t}`).join(' '));
  say(back === 'rgb(23, 7, 9)' || back === 'rgb(21, 6, 9)', 'first paint', paint.join(', '), 'on', back);
  say(bytes < 8e6, `a player downloads ${(bytes / 1e6).toFixed(2)} MB of 8`);

  // 3. Which font is really drawn, for every piece of text on the page.
  const dom = await c.send('DOM.enable').then(() => c.send('CSS.enable')).then(() => c.send('DOM.getDocument', { depth: -1 })), used = new Map(), walk = async (n) => { if (n.nodeType === 3 && n.nodeValue.trim()) { const r = await c.send('CSS.getPlatformFontsForNode', { nodeId: n.nodeId }).catch(() => null); for (const f of r?.fonts ?? []) used.set(`${f.familyName}${f.isCustomFont ? '' : ' (from the system)'}`, (used.get(f.familyName) ?? 0) + f.glyphCount); } for (const k of n.children ?? []) if (!/^(SCRIPT|STYLE|HEAD)$/.test(n.nodeName)) await walk(k); };
  await walk(dom.root); const styles = await p.evaluate(() => [...new Set([...document.body.querySelectorAll('*')].map((e) => { const s = getComputedStyle(e); return `${s.fontWeight} ${s.fontStyle} ${s.fontSynthesis || s.fontSynthesisWeight}`; }))]);
  say(used.size === 1 && ![...used.keys()][0].includes('system'), 'fonts drawn on the title:', [...used].map(([k, v]) => `${k}, ${v} letters`).join('; ')); say(styles.every((s) => s.startsWith('400 normal')), 'weights in use:', styles.join(' | '));
  // 4. Twice more: nothing is fetched again but the page itself.
  await c.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  for (const n of [1, 2]) { bytes = 0; const seen = []; const f = async (r) => { const t = await r.serverAddr().catch(() => null); if (t) seen.push(new URL(r.url()).pathname); }; p.on('response', f); await p.reload(); await p.waitForSelector('.cover .go', { timeout: 60000 }); await p.waitForTimeout(400); p.off('response', f); say(bytes < 40_000, `reload ${n}: ${(bytes / 1000).toFixed(1)} kB over the wire`); }
  // 5. On its side it asks to be turned back.
  await p.setViewportSize({ width: 852, height: 393 }); await p.waitForTimeout(500); await p.screenshot({ path: `${out}/turned.png` }); say(await p.evaluate(() => document.documentElement.dataset.turned !== undefined), 'a phone on its side gets the turn screen');
  say(!log.length, 'console', log.length ? log.slice(0, 5) : 'silent'); await ctx.close();
}
// 6. The desktop gate, and every cheap way round it.
{
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, screen: { width: 1440, height: 900 }, deviceScaleFactor: 2 }), p = await ctx.newPage(), log = []; watch(p, log); const asked = []; p.on('request', (r) => asked.push(r.url()));
  const gated = async () => p.evaluate(() => !!document.querySelector('.gate-qr') && !document.querySelector('.cover .go') && !document.querySelector('canvas'));
  await p.goto(URL_); await p.waitForSelector('.gate-qr'); await p.waitForTimeout(700); await p.screenshot({ path: `${out}/gate.png` }); say(await gated(), 'desktop gets the gate'); say(!asked.some((u) => /\.wasm|game-|\.glb/.test(u)), 'the gate never downloads the game');
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(500); say(await gated(), 'still the gate in a phone-sized window'); await p.screenshot({ path: `${out}/gate-narrow.png` });
  await p.reload(); await p.waitForTimeout(1200); say(await gated(), 'and after a reload at that size');
  const c = await ctx.newCDPSession(p); await c.send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1' }); await p.reload(); await p.waitForTimeout(1200); say(await gated(), 'and with an iPhone user agent');
  await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true, screenWidth: 390, screenHeight: 844 }); await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); await p.reload(); await p.waitForTimeout(2500); const inside = !(await gated());
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: false }); await c.send('Emulation.clearDeviceMetricsOverride'); await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(1500); const url = p.url(); say(await p.evaluate(() => { const g = document.querySelector('.gate-qr'); return !!g && g.getBoundingClientRect().width > 0; }), `emulation ${inside ? 'let it in, and' : 'did not let it in, and'} turning it off brings the gate back`, url); await p.screenshot({ path: `${out}/gate-again.png` });
  if (reader) { const read = execFileSync(reader, [`${out}/gate.png`]).toString().trim(), r = await fetch(read).catch(() => null); say(read === URL_ && r?.status === 200, 'the QR code reads', read, 'and answers', r?.status); }
  say(!log.length, 'console', log.length ? log.slice(0, 5) : 'silent'); await ctx.close();
}
for (const [name, o] of [['iPad', { viewport: { width: 820, height: 1180 }, screen: { width: 820, height: 1180 }, isMobile: true, hasTouch: true }], ['small tablet', { viewport: { width: 600, height: 960 }, screen: { width: 600, height: 960 }, isMobile: true, hasTouch: true }]]) { const ctx = await b.newContext(o), p = await ctx.newPage(); await p.goto(URL_); say(!!(await p.waitForSelector('.gate-qr', { timeout: 5000 }).catch(() => null)), `${name} gets the gate`); await ctx.close(); }
await b.close();
// 7. Safari's engine: the font is there and is ours.
{
  const w = await webkit.launch(), ctx = await w.newContext(phone); await ctx.addInitScript(() => { Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 }); const m = matchMedia.bind(window); window.matchMedia = (q) => (/pointer:\s*coarse/.test(q) ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : m(q)); });
  const p = await ctx.newPage(), log = []; watch(p, log); await p.goto(URL_); await p.waitForSelector('.cover .go', { timeout: 60000 }); await p.waitForTimeout(900); await p.screenshot({ path: `${out}/webkit-title.png` });
  const f = await p.evaluate(() => { const w = (font) => { const c = document.createElement('canvas').getContext('2d'); c.font = `400 100px ${font}`; return c.measureText('HOW HIGH CAN YOU GET?').width; }; return { faces: [...document.fonts].map((f) => `${f.family} ${f.weight} ${f.status}`), ours: w("'Helvetica Roman'"), other: w('sans-serif'), none: w("'No Such Font'") }; });
  say(f.faces.filter((v) => / loaded/.test(v)).join() === 'Helvetica Roman 400 loaded' && Math.abs(f.ours - f.none) > 1, 'WebKit font:', f.faces.join(), `measures ${f.ours.toFixed(1)}, the fallback would be ${f.none.toFixed(1)}`); say(!log.length, 'WebKit console', log.length ? log.slice(0, 5) : 'silent'); await w.close();
}
console.log(bad ? `${bad} CHECKS FAILED` : 'everything passes'); process.exit(bad ? 1 : 0);
