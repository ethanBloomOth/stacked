// Stand-in for @dimforge/rapier3d/rapier_wasm3d.js (see vite.config.ts): same exports, but the wasm bytes are
// handed in by the loader so their download can be measured.
// @ts-expect-error the package ships no types for its internal bindings file
import * as bindings from '@dimforge/rapier3d/rapier_wasm3d_bg.js';
// @ts-expect-error as above
export * from '@dimforge/rapier3d/rapier_wasm3d_bg.js';

export async function instantiateRapier(bytes: BufferSource): Promise<void> {
  const { instance } = await WebAssembly.instantiate(bytes, { './rapier_wasm3d_bg.js': bindings });
  bindings.__wbg_set_wasm(instance.exports);
}
