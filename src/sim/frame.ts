// The engine is laid on its side: its z is the game's up, its y is the game's depth, x is x. Only names change, no physics does.
//
// Why. Every piece is locked in depth. Rapier 0.21 solves friction along two directions at once, but the term that couples
// them leaves out the lock (r[2] in contact_with_twist_friction.rs has the turning part, not the sliding part). What is missing
// is the depth part of one direction times the depth part of the other, and Rapier picks both from the contact normal.
// With depth on its z that product is half the sine of twice the slope, and past about 5.5 degrees friction never settles:
// a pad on a tilted pad slides for ever. With depth on its y one direction lies along the lock and the other across it, so the
// product is zero at every slope. A piece that also leans a little towards the player brings back only the slope times half that lean.
// That is nothing to a piece that can roll out of a push in depth, and pads and tampons can. A thin one that is long in depth cannot: see liner() in pieces.ts.
//
// Everything the engine is told or asked in world space goes through here. Piece.pos, Piece.rot and Held are in game axes.
import { axisAngle, mul, type Quat } from './pieces';

type V = { x: number; y: number; z: number };
const LAY = axisAngle('x', 90), RAISE = axisAngle('x', -90);
export const toEngine = (x: number, y: number, z: number): V => ({ x, y: -z, z: y });
export const toGame = (v: V): V => ({ x: v.x, y: v.z, z: -v.y });
export const turnToEngine = (q: Quat): Quat => mul(LAY, q);
export const turnToGame = (q: Quat): Quat => mul(RAISE, q);
/** Which engine translations a piece in play may use: x and up, never depth. */
export const IN_PLANE = [true, false, true] as const;
