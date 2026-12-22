import type { Kind } from '../sim/pieces';

/** Everything typographic during a run. DOM, so the type is always crisp and the hexes are always exact. */
export class Hud {
  readonly el = document.createElement('div');
  private num: HTMLElement;
  private meter: HTMLElement;
  constructor(host: HTMLElement) {
    this.el.className = 'hud';
    this.el.innerHTML = '<div class="height"><b></b><i>cm</i></div><div class="lean"></div>';
    this.num = this.el.querySelector('b')!; this.meter = this.el.querySelector('.lean')!;
    host.appendChild(this.el);
  }
  height(cm: number): void { this.num.textContent = String(cm); }
  next(_kind: Kind, _pose: number): void {}
  strikes(_n: number): void {}
  lean(danger: number, _dir: number): void { this.meter.style.transform = `scaleY(${danger})`; }
  say(_line: string, _ms?: number): void {}
  show(on: boolean): void { this.el.hidden = !on; }
  update(_dt: number): void {}
  reset(): void { this.height(0); }
}
