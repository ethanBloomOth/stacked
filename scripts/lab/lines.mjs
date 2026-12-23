// Reads every line of copy back off the screen, in its real place, on every width of phone, and names any row that breaks
// where nobody broke it or runs past its margin. On the title it also runs Pip's whole idle and names any headline that comes within
// 8 px of her or the machine: the sizes shorter than 1.75 are phones with a browser's bars showing. The third figure is that phone's
// own pixel density, because she may be drawn bigger where the pixels are coarser. What she says during a run has to fit between
// the third strike and her, under a two figure number and above whatever is in the hand, and in no mood, with the stack leaning
// hard either way, may she walk into it. usage: lines.mjs [engine]   Needs a VITE_LAB build at $URL.
import * as copy from '../../src/ui/copy.ts';
import { hang } from '../../src/ui/type.ts';
import { DEVICES, open } from './browser.mjs';
const engine = process.argv[2] ?? 'chromium', SIZES = [[320, 454, 2], [360, 560, 2], [375, 549, 2], [390, 600, 3], [360, 616, 2], [375, 628, 3], [390, 664, 3], [320, 568, 2], [320, 693, 3], [344, 882, 2.625], [360, 640, 3], [360, 780, 3], [375, 667, 2], [393, 852, 3], [412, 915, 2.625], [430, 932, 3], [480, 640, 2]];
const flat = (x) => (typeof x === 'string' ? [x] : Array.isArray(x) ? x.flatMap(flat) : []);
const perch = copy.PERCH, speech = flat([copy.OPEN, copy.STREAK, copy.HERO, copy.RECORD, copy.NERVOUS, copy.CRITICAL, copy.HIDING, copy.STRIKE, copy.AFTER, copy.MILESTONE, copy.BACK]), verdicts = flat([copy.END.low, copy.END.mid, copy.END.high, copy.END.record]);
const boot = [...copy.LOADING_LINES, ...copy.NO_SIGNAL].map((l) => [l, hang(l)]);
let bad = 0;
for (const [width, height, deviceScaleFactor] of SIZES) {
  DEVICES.any = { viewport: { width, height }, deviceScaleFactor };
  const { browser, page, errors } = await open({ device: 'any', engine });
  await page.waitForTimeout(1300);
  const r = await page.evaluate(async ({ perch, speech, verdicts, boot, how }) => {
    const s = window.__stacked, out = [], slack = {}, edge = innerWidth - 24;
    /** The rows a reader sees, letter by letter. */
    const rows = (el) => {
      const seen = [], range = document.createRange(), walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n; (n = walk.nextNode());) for (let i = 0; i < n.data.length; i++) {
        if (!n.data[i].trim()) { if (seen.length) seen.at(-1).text += ' '; continue; }
        range.setStart(n, i); range.setEnd(n, i + 1);
        const b = range.getBoundingClientRect(), y = b.top + b.height / 2, row = seen.at(-1);
        if (row && Math.abs(row.y - y) < b.height * 0.4) { row.text += n.data[i]; row.right = b.right; } else seen.push({ y, text: n.data[i], right: b.right });
      }
      return seen.map((x) => ({ text: x.text.trim(), right: x.right }));
    };
    const check = (where, el, want, limit) => {
      const got = rows(el), right = Math.max(...got.map((x) => x.right));
      slack[where] = Math.min(slack[where] ?? 1e3, limit - right);
      if (got.map((x) => x.text).join('\n') !== want || right > limit + 0.5) out.push(`${where}: ${got.map((x) => x.text).join(' / ')}${right > limit + 0.5 ? `  (${(right - limit).toFixed(1)} px over)` : ''}`);
    };
    document.getAnimations().forEach((a) => a.cancel());
    check('title', document.querySelector('.title .head'), 'How high\ncan you\nget?', edge);
    // The headline's ink against her outline and the machine's edges.
    const head = document.querySelector('.title .head'), img = document.querySelector('.stagepip img'), size = img.offsetWidth, g = Object.assign(document.createElement('canvas'), { width: 100, height: 100 }).getContext('2d');
    g.drawImage(img, 0, 0, 100, 100);
    const alpha = g.getImageData(0, 0, 100, 100).data, body = [];
    for (let i = 0; i < 1e4; i++) if (alpha[i * 4 + 3] > 30) body.push(new DOMPoint(((i % 100) / 100 - 0.54) * size, ((i / 100 | 0) / 100 - 0.85) * size));
    g.font = `${getComputedStyle(head).fontSize} "Helvetica Roman"`; g.letterSpacing = getComputedStyle(head).letterSpacing;
    const ink = [...head.children].map((e) => { const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(), m = g.measureText(e.textContent.toUpperCase()), y = b.top + m.fontBoundingBoxAscent; return [b.left - m.actualBoundingBoxLeft, y - m.actualBoundingBoxAscent, b.left + m.actualBoundingBoxRight, y + m.actualBoundingBoxDescent]; });
    const near = (x, y) => Math.min(...ink.map(([l, t, r, b]) => Math.hypot(Math.max(l - x, x - r, 0), Math.max(t - y, y - b, 0))));
    let pip = 1e3, machine = 1e3;
    for (let i = 0; i < 170; i++) { s.pip.update(1 / 30, s.pip.ax, s.pip.ay, 0, 0); const m = new DOMMatrix(getComputedStyle(img).transform); for (const p of body) { const q = m.transformPoint(p); pip = Math.min(pip, near(q.x + size * 0.54, q.y + size * 0.85)); } }
    for (let i = -1; i <= 1; i += 0.05) for (const [x, y, z] of [[1.5 * i, 0, 0.95], [-1.5, 0, 0.95 * i], [-1.5, 2.5 * (i - 1), 0.95]]) { const q = s.stage.camera.position.clone().set(x, y, z).project(s.stage.camera); machine = Math.min(machine, near((q.x + 1) / 2 * innerWidth, (1 - q.y) / 2 * innerHeight)); }
    slack['headline to Pip'] = pip; slack['to machine'] = machine;
    if (pip < 8 || machine < 8) out.push(`headline: ${pip.toFixed(1)} px from Pip, ${machine.toFixed(1)} px from the machine`);
    document.querySelectorAll('.how p').forEach((p, i) => check('how', p, how[i].join(' '), document.querySelector('.title .sound').getBoundingClientRect().left - 8));
    const talk = (where, l) => { s.pip.hush = 0; s.pip.say(l, 9000); const card = document.querySelector('.say'); for (const a of card.getAnimations()) a.cancel(); check(where, card, l, card.getBoundingClientRect().right - parseFloat(getComputedStyle(card).paddingRight) + 1); s.pip.update(1 / 60, s.pip.ax, s.pip.ay, 0, 0); return card.getBoundingClientRect(); };
    for (const l of perch) { const b = talk('perch', l); if (b.left < 14 || b.right > innerWidth - 14) out.push(`perch: ${l} runs off the side`); }
    s.hud.show(true); for (let i = 0; i < 90; i++) s.pip.update(1 / 60, 0, 0, 0, 0);
    s.hud.show(true); s.hud.height(188); s.hud.strikes(3); for (let i = 0; i < 200; i++) s.hud.update(1 / 60);
    document.getAnimations().forEach((a) => a.finish?.());
    const box = (q) => document.querySelector(q).getBoundingClientRect(), strike = box('.mark:last-child'), base = s.hud.foot - 47;
    slack['past the strikes'] = slack['under the number'] = slack['over the hand'] = 1e3;
    for (const l of speech) {
      const b = talk('speech', l), side = b.left - strike.right, under = b.top - base, over = s.hud.foot + 8 - b.bottom;
      for (const [k, v] of [['past the strikes', side], ['under the number', under], ['over the hand', over]]) slack[k] = Math.min(slack[k], v);
      if (side < 5 || under < 3 || over < 2 || l.split('\n').length > 2) out.push(`speech: ${l.replaceAll('\n', ' / ')} is ${side.toFixed(1)} px past the strikes, ${under.toFixed(1)} px under the number and ${over.toFixed(1)} px over the hand`);
    }
    // Her outline against her own card and the point on it, every frame of every mood. Pieces come down beside her while she is hiding.
    slack['her to her words'] = slack['and to their point'] = 1e3; talk('speech', speech[0]);
    const words = box('.say'), em = parseFloat(getComputedStyle(document.querySelector('.say')).fontSize), point = (y) => Math.max(0, 1 - Math.abs(y - words.top - 0.86 * em) / (0.4 * em)) * 0.52 * em - 0.5;
    for (const mood of ['idle', 'watching', 'nervous', 'braced', 'delighted', 'unimpressed', 'milestone']) for (const dir of [-1, 1]) {
      const lean = mood === 'braced' ? 1 : mood === 'nervous' ? 0.83 : 0.5, step = () => { s.pip.eye = dir; s.pip.quiet = 0; s.pip.update(1 / 60, 0, 0, lean, dir, mood === 'watching'); };
      s.pip.left = 0; s.pip.start('idle'); s.pip.hush = 99; for (let i = 0; i < 60; i++) step();
      s.pip.mood(mood, 9000);
      let gap = 1e3, tip = 1e3; for (let i = 0; i < 400; i++) { if (i > 180 && i % 66 === 0) s.pip.mood('watching'); if (i > 180 && i % 66 === 16) s.pip.thud(); step(); const m = new DOMMatrix(img.style.transform); for (const p of body) { const q = m.transformPoint(p), y = q.y + size * 0.85; if (y < s.pip.ledge && y > words.top && y < words.bottom) { const x = q.x + size * 0.54 - words.right; gap = Math.min(gap, x); tip = Math.min(tip, x - point(y)); } } }
      slack['her to her words'] = Math.min(slack['her to her words'], gap); slack['and to their point'] = Math.min(slack['and to their point'], tip);
      if (gap < 3 || tip < 0) out.push(`speech: ${mood}, leaning ${dir < 0 ? 'left' : 'right'}, she comes within ${gap.toFixed(1)} px of her own card and ${tip.toFixed(1)} px of its point`);
    }
    const next = box('.next'), shelf = box('.ledge'), lean = box('.lean'); slack['over her head'] = shelf.top - next.bottom - 0.667 * s.pip.size;
    if (slack['over her head'] < 6 || lean.top < shelf.bottom + 3 || lean.bottom > innerHeight - 40) out.push(`her place: ${slack['over her head'].toFixed(1)} px over her head, card ${next.height.toFixed(0)} px, meter ${lean.top.toFixed(0)} to ${lean.bottom.toFixed(0)}`);
    const page = new DOMParser().parseFromString(await (await fetch('/')).text(), 'text/html'), b = document.importNode(page.getElementById('boot'), true);
    document.body.append(b);
    for (const [want, html] of boot) { b.querySelector('#boot-line').innerHTML = html; check('loading', b.querySelector('#boot-line'), want, edge); }
    // And what it says when it did not load, clear of the lockup over it and of Pip on the button.
    document.documentElement.dataset.lost = '';
    const sorry = b.querySelector('.line.lost'), top = sorry.getBoundingClientRect(); check('failed', sorry, 'That did\nnot load.', edge);
    slack['failed, under the lockup'] = top.top - b.querySelector('.plate').getBoundingClientRect().bottom; slack['failed, over Pip'] = b.querySelector('.pip').getBoundingClientRect().top - top.bottom;
    if (slack['failed, under the lockup'] < 12 || slack['failed, over Pip'] < 0) out.push(`failed: ${slack['failed, under the lockup'].toFixed(1)} px under the lockup, ${slack['failed, over Pip'].toFixed(1)} px over Pip`);
    delete document.documentElement.dataset.lost; b.remove();
    s.screens.end({ cm: 105, best: 210, record: false, pieces: 9, reason: 'strikes' }, false);
    document.getAnimations().forEach((a) => a.cancel());
    check('stat', document.querySelector('.stat'), '3 in 5\nAustralian women use\nmakeshift solutions.', edge);
    const p = document.querySelector('.verdict p');
    for (const l of verdicts) { p.textContent = l; check('verdict', p, l, edge); }
    return { out, slack, px: getComputedStyle(p).fontSize };
  }, { perch, speech, verdicts, boot, how: copy.HOW });
  bad += r.out.length + errors.length;
  console.log(`${engine} ${width}x${height}  verdict ${r.px}  room left: ${Object.entries(r.slack).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ')}`);
  for (const l of [...r.out, ...errors]) console.log('  BREAKS', l);
  await browser.close();
}
console.log(bad ? `${bad} wrong` : `${engine}: every line breaks where it is written`);
process.exit(bad ? 1 : 0);
