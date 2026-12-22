export interface Result { cm: number; best: number; record: boolean; pieces: number; reason: 'collapse' | 'strikes' }
/** Start and end screens. */
export class Screens {
  onStart: () => void = () => {};
  onAgain: () => void = () => {};
  onMute: (muted: boolean) => void = () => {};
  constructor(private host: HTMLElement) {}
  title(_best: number, _muted: boolean): void { const b = document.createElement('button'); b.className = 'go'; b.textContent = 'Stack it'; b.onclick = () => { b.remove(); this.onStart(); }; this.host.appendChild(b); }
  end(_r: Result, _muted: boolean): void { const b = document.createElement('button'); b.className = 'go'; b.textContent = 'Go again'; b.onclick = () => { b.remove(); this.onAgain(); }; this.host.appendChild(b); }
}
