import fastUrl from '@dimforge/rapier3d-simd/rapier_wasm3d_bg.wasm?url';
import fastBytes from '@dimforge/rapier3d-simd/rapier_wasm3d_bg.wasm?bytes';
import plainUrl from '@dimforge/rapier3d/rapier_wasm3d_bg.wasm?url';
import plainBytes from '@dimforge/rapier3d/rapier_wasm3d_bg.wasm?bytes';

/** The same question as in src/sim/rapier-glue.ts, asked here because that file brings 90 KB of the engine's own code with it and this one has to be tiny. */
const PROBE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
export const engine = WebAssembly.validate(PROBE) ? { url: fastUrl, bytes: fastBytes } : { url: plainUrl, bytes: plainBytes };
