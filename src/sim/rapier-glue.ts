// Stand-in for Rapier's rapier_wasm3d.js (see vite.config.ts): same exports, but the wasm bytes are handed in by
// the loader so their download can be measured.
// @ts-expect-error the package ships no types for its internal bindings file
import * as bindings from '@dimforge/rapier3d/rapier_wasm3d_bg.js';
import fastUrl from '@dimforge/rapier3d-simd/rapier_wasm3d_bg.wasm?url';
import fastBytes from '@dimforge/rapier3d-simd/rapier_wasm3d_bg.wasm?bytes';
import plainUrl from '@dimforge/rapier3d/rapier_wasm3d_bg.wasm?url';
import plainBytes from '@dimforge/rapier3d/rapier_wasm3d_bg.wasm?bytes';
// @ts-expect-error as above
export * from '@dimforge/rapier3d/rapier_wasm3d_bg.js';

// The smallest module that uses a 128-bit instruction. Phones older than iOS 16.4 or Chrome 91 reject it.
const PROBE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

/** The vector build is over twice as fast. Both builds share one set of bindings, so a phone downloads only its own. */
export function chooseEngine(): { url: string; bytes: number } {
  return WebAssembly.validate(PROBE) ? { url: fastUrl, bytes: fastBytes } : { url: plainUrl, bytes: plainBytes };
}

export async function instantiateRapier(bytes: BufferSource): Promise<void> {
  const { instance } = await WebAssembly.instantiate(bytes, { './rapier_wasm3d_bg.js': bindings });
  bindings.__wbg_set_wasm(instance.exports);
}
