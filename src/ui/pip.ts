export type Mood = 'idle' | 'watching' | 'nervous' | 'braced' | 'delighted' | 'unimpressed' | 'milestone' | 'collapse';
/** Pip: one supplied sprite, animated whole. Never redrawn, never past her native 300 device pixels. */
export class Pip {
  constructor(_host: HTMLElement) {}
  mood(_m: Mood, _ms?: number): void {}
  /** Screen position of the machine's shoulder, and how far she leans with the stack. */
  update(_dt: number, _x: number, _y: number, _lean: number, _dir: number): void {}
  show(_on: boolean): void {}
}
