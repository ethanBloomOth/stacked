// Who gets the game, and what a phone on its side sees. Asks every size of screen which way it is sent, then lays seven phones down both ways round, with the
// room their cameras and round corners need, and checks that Pip stands on the phone's own bottom end, that she and the words are clear of the camera, of
// each other and of the edges, and that she is never drawn past her file. usage: URL=... gate.mjs [out dir for pictures]
import { chromium } from 'playwright';
const out = process.argv[2], url = process.env.URL ?? 'http://localhost:4173';
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
let bad = 0;
const say = (ok, what) => { if (!ok) bad++; console.log(ok ? 'ok ' : 'BAD', what); };
for (const [name, w, h, touch, want] of [
  ['the smallest iPhone', 320, 568, 1, 'phone'], ['iPhone 17 Pro Max', 440, 956, 1, 'phone'], ['Pixel 9 Pro XL', 448, 997, 1, 'phone'], ['Pixel 9 Pro XL, everything at its smallest', 527, 1173, 1, 'phone'], ['fold, shut', 360, 800, 1, 'phone'],
  ['fold, open', 673, 841, 1, 'gate'], ['Fire 7', 600, 1024, 1, 'gate'], ['iPad mini', 744, 1133, 1, 'gate'], ['iPad', 820, 1180, 1, 'gate'], ['touch laptop', 1280, 800, 1, 'gate'], ['desktop', 1280, 800, 0, 'gate'], ['desktop, phone-sized window', 390, 844, 0, 'gate'],
]) for (const [width, height] of [[w, h], [h, w]]) {
  const c = await browser.newContext({ viewport: { width, height }, screen: { width, height }, isMobile: !!touch, hasTouch: !!touch }), p = await c.newPage();
  await p.goto(url, { waitUntil: 'domcontentloaded' });
  const mode = await p.evaluate(() => document.documentElement.dataset.mode);
  say(mode === want, `${name} ${width}x${height}: ${mode}`); await c.close();
}
// width, height, pixels per px, and the room at both ends and along the bottom that the phone keeps for itself
for (const [name, w, h, dpr, end, foot] of [['se1', 568, 320, 2, 0, 0], ['se', 667, 331, 2, 0, 0], ['mini', 812, 325, 3, 50, 21], ['iphone17', 874, 349, 3, 62, 21], ['promax', 956, 440, 3, 62, 21], ['android', 740, 304, 3, 0, 0], ['small-type', 1040, 430, 2.55, 0, 0]])
  for (const angle of [90, 270]) {
    const c = await browser.newContext({ viewport: null }), p = await c.newPage(), s = await c.newCDPSession(p);
    await s.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await s.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: true, screenWidth: w, screenHeight: h, screenOrientation: { type: angle === 90 ? 'landscapePrimary' : 'landscapeSecondary', angle } });
    await s.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: end, leftMax: end, right: end, rightMax: end, bottom: foot, bottomMax: foot, top: 0, topMax: 0 } });
    await p.goto(url, { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => 'type' in document.documentElement.dataset); await p.waitForTimeout(400);
    const m = await p.evaluate(async () => {
      const R = (q) => { const b = document.querySelector(q).getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; }, img = document.querySelector('#turn .pip');
      const g = Object.assign(document.createElement('canvas'), { width: 100, height: 100 }).getContext('2d'); g.drawImage(img, 0, 0, 100, 100);
      const a = g.getImageData(0, 0, 100, 100).data, body = []; for (let i = 0; i < 1e4; i++) if (a[i * 4 + 3] > 30) body.push([(i % 100) / 100 - 0.54, (i / 100 | 0) / 100 - 0.85]);
      const stand = document.querySelector('#turn .stand').getBoundingClientRect(), turn = new DOMMatrix(getComputedStyle(img.parentElement).transform), size = img.offsetWidth, her = { l: 1e9, t: 1e9, r: -1e9, b: -1e9 };
      let most = 0;
      for (const go of img.getAnimations()) go.pause();
      for (let ms = 0; ms < 2600; ms += 16) {                              // every frame of her idle, by the outline of her and not of her picture
        for (const go of img.getAnimations()) go.currentTime = ms;
        const i = new DOMMatrix(getComputedStyle(img).transform), k = turn.multiply(i); most = Math.max(most, Math.hypot(i.a, i.b) * size * devicePixelRatio, Math.hypot(i.c, i.d) * size * devicePixelRatio);
        for (const [x, y] of body) { const q = k.transformPoint(new DOMPoint(x * size, y * size)); her.l = Math.min(her.l, q.x + stand.left); her.r = Math.max(her.r, q.x + stand.left); her.t = Math.min(her.t, q.y + stand.top); her.b = Math.max(her.b, q.y + stand.top); }
      }
      // The capitals hang out over the margin so that their ink stands on it, where the small line's own box starts.
      const head = document.querySelector('#turn .head'), p = document.querySelector('#turn p'), r = document.createRange(); r.selectNodeContents(p); const b = r.getBoundingClientRect(), ink = { l: b.left, r: b.right };
      for (const e of head.children) { r.selectNodeContents(e); ink.r = Math.max(ink.r, r.getBoundingClientRect().right); }
      return { her, floor: R('#turn .floor'), ink: { ...ink, t: R('#turn .head').t, b: b.bottom }, up: turn.c, most, type: parseFloat(getComputedStyle(head).fontSize), words: p.innerText };
    });
    const right = angle === 90, gap = right ? m.her.l - m.ink.r : m.ink.l - m.her.r, slab = m.floor.r - m.floor.l, edge = right ? m.ink.l : w - m.ink.r;
    say((right ? m.up > 0.99 && Math.abs(m.floor.r - w) < 1 : m.up < -0.99 && Math.abs(m.floor.l) < 1) && gap >= 12 && slab >= end + 14 && edge >= Math.max(32, end + 16) - 1 && m.ink.t >= 8 && m.ink.b <= h - foot && m.most <= 300.5 && m.words === 'Turn your phone.',
      `${name} ${w}x${h}, bottom end on the ${right ? 'right' : 'left '}: type ${m.type.toFixed(0)} px, her head ${gap.toFixed(0)} px from the words, floor ${slab.toFixed(0)} px, words ${edge.toFixed(0)} px in, ${m.ink.t.toFixed(0)} above and ${(h - m.ink.b).toFixed(0)} below, drawn at ${m.most.toFixed(0)} of 300`);
    if (out) {
      await p.evaluate(([right, w, h, end]) => { for (const go of document.querySelector('#turn .pip').getAnimations()) go.currentTime = 0; if (!end) return; const e = document.createElement('div'); e.style.cssText = `position:fixed;${right ? 'left' : 'right'}:11px;top:${h / 2 - 63}px;width:37px;height:126px;border-radius:19px;background:#777;z-index:999`; document.body.append(e); }, [right, w, h, end]);
      await p.screenshot({ path: `${out}/turn_${name}_${right ? 'right' : 'left'}.png` });
    }
    await c.close();
  }
console.log(bad ? `${bad} wrong` : 'everyone is sent the right way, and she stands on the right floor'); await browser.close(); process.exit(bad ? 1 : 0);
