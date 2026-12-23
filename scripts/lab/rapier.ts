// Loads the exact .wasm file that ships, so results here are results on the phone.
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import type { Rapier } from '../../src/sim/world';

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.endsWith('rapier_wasm3d_bg.wasm')) return { url: 'lab:wasm', shortCircuit: true };
    if (ctx.parentURL?.includes('@dimforge/rapier3d') && spec.startsWith('.') && !/\.(js|wasm)$/.test(spec)) {
      for (const s of ['.js', '/index.js']) { try { return next(spec + s, ctx); } catch { /* try the other */ } }
    }
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    if (url === 'lab:wasm') return { format: 'module', source: 'export default 0', shortCircuit: true };
    const r = next(url, ctx);
    return url.includes('@dimforge/rapier3d') && url.endsWith('.js') ? { ...r, format: 'module' } : r;
  },
});
// RAPIER=<folder> compares another build of the engine against the one that ships.
const dir = process.env.RAPIER ? new URL(`file://${process.env.RAPIER}/`) : new URL('../../node_modules/@dimforge/rapier3d-simd/', import.meta.url);
const bg = await import(new URL('rapier_wasm3d_bg.js', dir).href);
const { instance } = await WebAssembly.instantiate(readFileSync(fileURLToPath(new URL('rapier_wasm3d_bg.wasm', dir))), { './rapier_wasm3d_bg.js': bg });
const mod = await import(new URL('rapier.js', dir).href);
bg.__wbg_set_wasm(instance.exports);
export const R = mod as unknown as Rapier;
export const VERSION: string = mod.version();
