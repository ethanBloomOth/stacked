// usage: perf.mjs <device> <cpu throttle> [pieces] [seconds]. Builds a stack, keeps playing on it, reports real frame times.
import { open, plan, tables } from './browser.mjs';
const [device = 'android', throttle = 4, n = 50, sec = 15] = process.argv.slice(2).map((v, i) => (i ? Number(v) : v));
const { browser, page, errors } = await open({ device });
const mixed = tables(n);
const built = await plan(page, mixed);
const c = await page.context().newCDPSession(page); await c.send('Emulation.setCPUThrottlingRate', { rate: throttle });
const r = await page.evaluate(async (sec) => {
  const s = window.__stacked, t0 = performance.now(); let steps = 0, stepMs = 0, worst = 0;
  const step = s.sim.step.bind(s.sim); s.sim.step = () => { const a = performance.now(); step(); const d = performance.now() - a; steps++; stepMs += d; worst = Math.max(worst, d); };
  s.lab.ms.length = 0; let i = 0; const base = s.sim.pieces.length;
  while (performance.now() - t0 < sec * 1000 && !s.sim.over) {
    await new Promise((ok) => setTimeout(ok, 700));
    if (s.sim.canDrop) { Object.assign(s.sim.held, { kind: 'pad', pose: 0 }); s.sim.held.rot = s.sim.orient(s.sim.held); s.sim.moveTo(0.05 * Math.sin(i++)); s.sim.drop(); }
  }
  const ms = s.lab.ms.slice(5).sort((a, b) => a - b), q = (p) => +ms[Math.min(ms.length - 1, Math.floor(p * ms.length))].toFixed(1), info = s.stage.renderer.info.render;
  return { from: base, to: s.sim.pieces.length, over: s.sim.over, frames: ms.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), worst: q(1), over20: +(100 * ms.filter((m) => m > 20).length / ms.length).toFixed(1) + '%', stepAvg: +(stepMs / steps).toFixed(2), stepWorst: +worst.toFixed(1), pixelRatio: +s.stage.pixelRatio.toFixed(2), calls: info.calls, tris: info.triangles };
}, sec);
console.log(device, `x${throttle}`, JSON.stringify(built), JSON.stringify(r), errors.slice(0, 3));
await browser.close();
