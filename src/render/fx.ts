import * as THREE from 'three';
import type { Piece } from '../sim/world';

/** Particles and light flourishes. Everything is pooled: nothing allocates during play. */
export class Fx {
  readonly group = new THREE.Group();
  land(_x: number, _y: number, _p: Piece, _impact: number): void {}
  clean(_p: Piece, _streak: number): void {}
  bonus(_p: Piece): void {}
  interlock(_p: Piece): void {}
  strike(_x: number): void {}
  milestone(_y: number): void {}
  collapse(_y: number): void {}
  update(_dt: number, _topY: number, _danger: number): void {}
  reset(): void {}
}
