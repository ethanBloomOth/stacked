import RAPIER from '@dimforge/rapier3d-compat';
import type { Rapier } from '../../src/sim/world';
const warn = console.warn; console.warn = () => {};
await RAPIER.init();
console.warn = warn;
// Same wasm binary as the browser build (checked by hash), so results here are results on the phone.
export const R = RAPIER as unknown as Rapier;
