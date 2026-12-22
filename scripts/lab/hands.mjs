// Does the glass do what the thumb means? Plays gestures as timed pointer events, up to two fingers, and checks turns, drops and where the piece was let go of.
// Times are milliseconds. [finger, 'down' | 'move' | 'up' | 'cancel', x, y]. Finger 0 is the first one down. usage: URL=... hands.mjs [chromium|webkit] [words in the name]
import { open, plan } from './browser.mjs';
const [engine = 'chromium', only = ''] = process.argv.slice(2);
const { browser, page, errors } = await open({ device: 'pro', engine });
const D = 'down', M = 'move', U = 'up', X = 196, Y = 600;
const tap = (t, hold = 70, smear = 0, id = 0, x = X, y = Y) => [[t, id, D, x, y], ...(smear ? [[t + hold * 0.4, id, M, x + smear / 2, y], [t + hold * 0.75, id, M, x + smear, y]] : []), [t + hold, id, U, x + smear, y]];
/** A press at `a`, a slide to `b` in `ms`, a rest, and a lift that rolls the thumb `roll` px in its last 40 ms. */
const drag = (t, a, b, ms = 160, rest = 200, roll = 0, id = 0, y = Y) => { const n = Math.max(1, Math.round(ms / 16)), o = [[t, id, D, a, y]], e = t + ms + rest; for (let i = 1; i <= n; i++) o.push([t + (ms * i) / n, id, M, a + ((b - a) * i) / n, y]); if (roll) o.push([e - 28, id, M, b + roll / 2, y + 4], [e - 12, id, M, b + roll, y + 8]); o.push([e, id, U, b + roll, y + (roll ? 8 : 0)]); return o; };
/** Moves a thumb that is already down, the way a hand puts something right: quick in the middle, slow at both ends. */
const fix = (t, a, b, ms, rest = 0, id = 0, y = Y) => { const n = Math.max(1, Math.round(ms / 12)), o = []; for (let i = 1; i <= n; i++) { const u = i / n; o.push([t + ms * u, id, M, a + (b - a) * u * u * u * (10 - 15 * u + 6 * u * u), y]); } o.push([t + ms + rest, id, U, b, y]); return o; };
const LIT = 'where the outline stood';
const all = [
  // what, gesture, turns, drops, px of thumb the piece should have moved by when it was let go of, and `true` for a tap as soon as the run begins
  ['a tap drops', tap(0), 0, 1, 0], ['a hold drops', tap(0, 400), 0, 1, 0],
  ...[60, 100, 140, 180, 230, 280].map((g) => [`double tap, ${g} apart`, [...tap(0), ...tap(70 + g)], 1, 0]),
  ...[330, 350, 390].map((g) => [`double tap far too late, ${g} apart, costs one piece`, [...tap(0), ...tap(70 + g)], 0, 1, 0]),
  ...[[9, 0], [12, 0], [18, 0], [0, 9], [0, 12], [0, 18], [12, 12]].map(([a, b]) => [`double tap smudged ${a} and ${b}`, [...tap(0, 80, a), ...tap(200, 80, b)], 1, 0]),
  ['a tap smudged 12 lands where it was', tap(0, 80, 12), 0, 1, 0], ['a lazy second tap of 260', [...tap(0), ...tap(190, 260)], 1, 0], ['a lazy second tap that drifts 8', [...tap(0), ...tap(190, 300, 8)], 1, 0],
  ['double tap, then the same press drags 60 and lets go', [...tap(0), ...drag(190, X, X + 60, 300)], 1, 1, 60], ['two double taps', [...tap(0, 60), ...tap(170, 60), ...tap(400, 60), ...tap(570, 60)], 2, 0], ['three quick taps', [...tap(0), ...tap(180), ...tap(360)], 1, 1, 0],
  ...[60, 160, 400, 1200].map((ms) => [`the same 80 px in ${ms}`, drag(0, 150, 230, ms), 0, 1, 80]),
  ...[2, 4, 6, 8, 12].map((r) => [`drag, rest, roll off by ${r}`, drag(0, 150, 230, 160, 300, r), 0, 1, 80]), ...[8, 12].map((r) => [`still press, roll off by ${r}`, drag(0, X, X, 1, 400, r), 0, 1, 0]),
  ...[[12, 90, 0], [12, 90, 30], [12, 110, 0], [12, 130, 0], [8, 110, 0], [-10, 110, 0]].map(([d, ms, rest]) => [`drag, rest, ${d < 0 ? `${-d} on` : `${d} back`} in ${ms}, ${rest} later lifts`, [...drag(0, 150, 210).slice(0, -1), ...fix(400, 210, 210 - d, ms, rest)], 0, 1, LIT]),
  ['overshoot by 12 and straight back in 90', [[0, 0, D, 150, Y], ...fix(0, 150, 220, 200).slice(0, -1), ...fix(205, 220, 208, 90)], 0, 1, LIT],
  ...[[10, 100], [14, 120], [16, 150], [19, 190], [21, 150]].map(([d, ms]) => [`one short press, ${d} px in ${ms}`, [[0, 0, D, X, Y], ...fix(0, X, X + d, ms)], 0, 1, LIT]),
  ['double tap, the second held 900 still', [...tap(0), ...tap(190, 900)], 1, 1, 0], ['double tap, the second held 900 and drifting 7', [...tap(0), [190, 0, D, X, Y], ...fix(400, X, X + 7, 200, 490)], 1, 1, LIT], ['double tap, the first a nudge of 16', [[0, 0, D, X, Y], ...fix(0, X, X + 16, 150), ...tap(300, 70), ...tap(1000)], 1, 1, 0],
  ['a tap as the run begins', tap(200), 0, 0, undefined, true], ['two taps as the run begins', [...tap(120), ...tap(300)], 0, 0, undefined, true], ['a drag as the run begins', drag(120, 150, 210), 0, 1, undefined, true],
  ['a drag let go of at speed', drag(0, 150, 230, 160, 0), 0, 1, 80], ['a slow drag let go of on the move', drag(0, 150, 200, 1000, 0), 0, 1, 50],
  ['second finger taps, first stays 700 more and lifts', [[0, 0, D, 150, Y], ...tap(300, 70, 0, 1, 300, 500), [1070, 0, U, 150, Y]], 1, 1, 0], ['second finger taps, both leave together', [[0, 0, D, 150, Y], ...tap(300, 70, 0, 1, 300, 500), [440, 0, U, 150, Y]], 1, 0],
  ['two finger tap', [[0, 0, D, 150, Y], ...tap(8, 70, 0, 1, 260, 590), [84, 0, U, 150, Y]], 1, 0], ['two finger tap, first leaves first', [[0, 0, D, 150, Y], [10, 1, D, 260, 590], [74, 0, U, 150, Y], [86, 1, U, 260, 590]], 1, 0],
  ['second finger taps twice, then the first drags 60', [[0, 0, D, 150, Y], ...tap(120, 60, 0, 1, 300, 500), ...tap(260, 60, 0, 1, 300, 500), ...drag(400, 150, 210).slice(1)], 2, 1, 60],
  ['second finger taps in the middle of a drag', [...drag(0, 150, 230, 400, 300), ...tap(200, 60, 0, 1, 300, 500)].sort((a, b) => a[0] - b[0]), 1, 1, 80], ['second finger smudges 14 in the middle of a drag', [...drag(0, 150, 230, 400, 300), ...tap(200, 80, 14, 1, 300, 500)].sort((a, b) => a[0] - b[0]), 1, 1, 80],
  ...[[4, 'the left edge'], [385, 'the right edge'], [300, 'the glass']].map(([x, where]) => [`a finger rests on ${where}, thumb drags three times`, [[0, 0, D, x, 780], ...[0, 1, 2].flatMap((k) => drag(300 + k * 900, 150, 210, 160, 200, 0, 1))], 0, 3, 60]),
  ...[100, 200, 700].map((ms) => [`a finger rests on the glass, thumb waits ${ms} and drags`, [[0, 0, D, 60, 780], ...drag(300, 150, 210, 160, 200, 0, 1).map(([t, ...r]) => [r[1] === D ? t : t + ms, ...r])], 0, 1, 60]),
  ['the first has dragged, the second waits 300 and drags', [...drag(0, 150, 190, 160, 1).slice(0, -1), [700, 1, D, 250, Y], ...drag(1000, 250, 290, 160, 200, 0, 1).slice(1)], 1, 1, 80],
  ['a finger rests on the edge, thumb taps', [[0, 0, D, 385, 780], ...tap(400, 70, 0, 1)], 0, 1, 0], ['a finger rests on the edge, thumb double taps', [[0, 0, D, 385, 780], ...tap(400, 70, 0, 1), ...tap(590, 70, 0, 1)], 1, 0], ['the hand brushes the edge', tap(0, 500, 0, 0, 388, 700), 0, 0], ['a drag that starts on the edge', drag(0, 6, 86), 0, 1, 80],
  ...[100, 250, 420, 1000].map((ms) => [`second finger pressed ${ms} on a resting thumb`, [...drag(0, 150, 210, 100, 1900), ...tap(500, ms, 0, 1, 300, 480)].sort((a, b) => a[0] - b[0]), 1, 1, 60]), ['second finger pressed 1000 and drifting 8', [...drag(0, 150, 210, 100, 1900), ...drag(500, 300, 308, 600, 400, 0, 1, 480)].sort((a, b) => a[0] - b[0]), 1, 1, 60],
  ['the other thumb takes over', [[0, 0, D, 100, Y], [60, 0, M, 120, Y], [100, 0, M, 140, Y], ...drag(600, 250, 290, 160, 200, 0, 1), [1200, 0, U, 140, Y]], 0, 1, 80],
  ['a system gesture takes the finger', [...drag(0, 150, 230).slice(0, -1), [420, 0, 'cancel', 230, Y]], 0, 0], ['and the next drag counts in full', [...drag(0, 150, 190).slice(0, -1), [420, 0, 'cancel', 190, Y], ...drag(600, 150, 190)], 0, 1, 80],
  ['off the side of the screen', [...drag(0, 330, 392, 160).slice(0, -1), [200, 0, M, 405, Y], [300, 0, U, 405, Y]], 0, 1, 75],
];
let bad = 0;
for (const [name, seq, turns, drops, px, first] of all) {
  if (only && !name.includes(only)) continue;
  await page.evaluate(() => window.__stacked.begin()); if (!first) { await plan(page, [['pad', 0, 0]]); await page.waitForTimeout(700); }
  const r = await page.evaluate(([seq, Y, first]) => new Promise((ok) => {
    const S = window.__stacked; if (first) S.begin();
    const s = S.sim, el = document.getElementById('app'), n = s.pieces.length, at = [], one = S.rig.perPixel * 1.12, home = first ? 0 : -0.6; let turns = 0, lit = 0;
    if (!first) { Object.assign(s.held, { kind: 'tampon', pose: 1 }); s.held.rot = s.orient(s.held); s.moveTo(home); }
    const turn = s.rotateHeld.bind(s), drop = s.drop.bind(s); s.rotateHeld = (by = 1) => { turns += by; turn(by); }; s.drop = (...a) => { at.push([(s.held.x - (at.length ? 0 : home)) / one, (s.held.x - lit) / one]); return drop(...a); };
    for (const [ms, id, type, x, y] of seq) setTimeout(() => { if (type === 'up' && s.held) lit = s.held.x; el.dispatchEvent(new PointerEvent('pointer' + type, { bubbles: true, cancelable: true, pointerId: 40 + id, pointerType: 'touch', isPrimary: !id, clientX: x, clientY: y })); }, ms);
    setTimeout(() => ok({ turns, drops: s.pieces.length - n, moved: at.map((q) => q[0]), hop: at.map((q) => q[1]) }), seq.at(-1)[0] + 900);
  }), [seq, Y, first]);
  // The view opens a little as the pile grows, so each later piece goes a little further for the same thumb.
  const off = px === undefined ? 0 : px === LIT ? Math.max(0, ...r.hop.map(Math.abs)) : Math.max(...r.moved.map((v, i) => Math.abs(v - px) - i * 1.5), 0), ok = r.turns === turns && r.drops === drops && off <= 1.5;
  if (!ok) bad++;
  console.log(ok ? 'ok ' : 'BAD', name.padEnd(62), `${r.turns} turns, ${r.drops} drops`, r.moved.length ? `let go ${off.toFixed(1)} px from ${px === LIT ? LIT : 'where it was aimed'}` : '', ok ? '' : `wanted ${turns} and ${drops}, ${JSON.stringify([r.moved, r.hop])}`);
}
console.log(bad ? `${bad} misread` : `every gesture is read right in ${engine}`, errors.slice(0, 3)); await browser.close(); process.exit(bad ? 1 : 0);
