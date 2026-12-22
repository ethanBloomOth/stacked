// Fast play: lifts at a fixed rhythm. Does every lift drop a piece, how long does each wait, and does a drag begun during the fall still count?
// usage: quick.mjs '[[period ms, hold ms, lifts, drag px], ...]' [pieces first]
import { open, plan, tables } from './browser.mjs';
const [runs = '[[500,230,8,0],[400,230,8,30],[400,90,8,0]]', first = 1] = process.argv.slice(2);
const { browser, page, errors } = await open({ device: 'pro' });
for (const [period, hold, n, drag] of JSON.parse(runs)) {
  await page.evaluate(() => window.__stacked.begin()); await plan(page, Number(first) > 2 ? tables(Number(first)) : [['pad', 0, 0]]); await page.waitForTimeout(1500);
  const r = await page.evaluate(([period, hold, n, drag]) => new Promise((ok) => {
    const S = window.__stacked, el = document.elementFromPoint(196, 600), f = (t, x) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: 600 }));
    const lifts = [], drops = [], real = S.sim.drop.bind(S.sim), base = S.sim.pieces.length; S.sim.drop = () => { drops.push([performance.now(), S.sim.held?.x]); return real(); };
    let i = 0;
    const go = () => {
      if (i++ >= n || S.sim.over) return setTimeout(() => ok({ lifts: lifts.length, drops: drops.length, waits: drops.map((d, k) => Math.round(d[0] - lifts[k])), x: drops.map((d) => +d[1].toFixed(2)), want: +(drag * S.rig.perPixel * 1.12).toFixed(2), strikes: S.sim.strikes, cm: S.sim.scoreCm, fell: S.sim.pieces.length - base }), 1200);
      f('pointerdown', 196); const way = i % 2 ? 1 : -1;
      if (drag) for (let k = 0; k <= 6; k++) setTimeout(() => f('pointermove', 196 + way * (10 + (drag * k) / 6)), (hold * (k + 0.5)) / 7);
      setTimeout(() => { lifts.push(performance.now()); f('pointerup', 196); }, hold); setTimeout(go, period);
    };
    go();
  }), [period, hold, n, drag]);
  console.log(`every ${period} ms, held ${hold}, drag ${drag}:`, JSON.stringify(r));
}
console.log(errors.slice(0, 3)); await browser.close();
