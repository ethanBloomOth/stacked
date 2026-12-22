import logo from '../assets/logo_mascot.svg';
import { END, HOW, PERCH, SOUND, START, STAT, deal } from './copy';
import { CAP, Digits, lay } from './digits';
import { hang } from './type';
import { draw, send } from './share';
import { reduced } from './motion';
import type { Stance } from './pip';

export interface Result { cm: number; best: number; record: boolean; first: boolean; pieces: number; reason: 'collapse' | 'strikes' }

/** Start and end screens. Both leave by transform and take themselves out of the page. */
export class Screens {
  onStart: () => void = () => {};
  onAgain: () => void = () => {};
  onMute: (muted: boolean) => void = () => {};
  /** Something for Pip to say when nobody has pressed the button yet. */
  onIdle: (line: string) => void = () => {};
  /** Where Pip stands on the end screen, in screen px. Zero until there is one. */
  readonly spot = { x: 0, y: 0 };
  private open: HTMLElement | null = null;
  private idle = 0;

  constructor(private host: HTMLElement) {}

  /** The loading screen goes up like a roller door and the room is simply there behind it. Returns exactly how its Pip was standing, so the real one takes over mid-breath. */
  reveal(): Stance {
    const boot = document.getElementById('boot')!, her = boot.querySelector<HTMLElement>('.pip')!, floor = boot.querySelector('.track')!.getBoundingClientRect();
    const m = new DOMMatrix(getComputedStyle(her).transform), size = her.offsetWidth;
    const stance = { el: her, x: floor.right + 14 - size * 0.46 + m.e, y: floor.top, up: -m.f, tilt: Math.atan2(m.b, m.a) * (180 / Math.PI), w: size * Math.hypot(m.a, m.b), h: size * Math.hypot(m.c, m.d) };
    boot.classList.add('gone');
    setTimeout(() => boot.remove(), reduced() ? 0 : 560);
    return stance;
  }

  title(best: number, muted: boolean): void {
    const el = this.mount('title', `
      <div class="top"><h1 class="head">${hang(START.head)}</h1>${best ? `<span class="pill">Best ${best}</span>` : ''}</div>
      <div class="low"><div class="row"><div class="how">${HOW.map(([b, rest]) => `<p><b>${b}</b> ${rest}</p>`).join('')}</div>${this.toggle(muted)}</div>
      <button class="go">${START.go}</button></div>`);
    this.wire(el, muted, this.onStart);
    this.idle = window.setInterval(() => this.onIdle(deal(PERCH)), 9000);
  }

  end(r: Result, muted: boolean): void {
    const pool = r.record && !r.first ? END.record : r.cm < 30 ? END.low : r.cm < 80 ? END.mid : END.high, line = deal(pool);
    const el = this.mount('end', `
      <div class="wall"></div>
      <span class="plate"><img src="${logo}" alt="On The House" width="264" height="115"></span>
      <div class="score"><span class="cm">cm</span></div>
      <p class="rank">${r.record ? '<span class="pill">New best</span>' : r.best ? `Best ${r.best}` : ''}</p>
      <div class="verdict"><span class="spot"></span><p>${line}</p></div>
      <p class="stat head"><span class="pill">${STAT.count}</span> ${hang(STAT.rest)}</p>
      <button class="go">${END.go}</button>
      <div class="pair"><button class="quiet share">${END.share}</button>${this.toggle(muted)}</div>`);
    this.wire(el, muted, this.onAgain);

    const digits = new Digits(), score = el.querySelector<HTMLElement>('.score')!, spot = el.querySelector<HTMLElement>('.spot')!;
    const { width } = lay(r.cm), size = Math.min((innerWidth - 48 - 46) / width, (innerHeight * (innerHeight < 500 ? 0.17 : innerHeight < 600 ? 0.195 : 0.232)) / CAP);
    score.prepend(digits.el);
    digits.el.style.fontSize = `${size}px`; digits.el.style.width = `${width * size}px`;
    const box = spot.getBoundingClientRect(), wall = el.getBoundingClientRect().top;
    this.spot.x = box.left + box.width / 2 - 2; this.spot.y = box.bottom - wall - 2;
    this.roll(digits, r.cm, el);

    // Drawn now, so by the time she taps the picture already exists and the gesture is still good.
    let card: File | null = null;
    const making = new Promise((ok) => setTimeout(ok, 700)).then(() => draw(r.cm, line)).then((f) => (card = f)).catch(() => null);
    el.querySelector<HTMLButtonElement>('.share')!.onclick = () => { if (card) void send(card, r.cm); else void making.then((f) => { if (f) void send(f, r.cm); }); };
  }

  private roll(d: Digits, to: number, el: HTMLElement): void {
    if (reduced()) { d.jump(to); return; }
    let last = 0, wait = 0.3;
    const step = (now: number): void => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      if (wait > 0 && (wait -= dt) <= 0) d.set(to);
      if (el.isConnected && (d.step(dt) || wait > 0)) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  private toggle(muted: boolean): string { return `<button class="quiet sound" aria-pressed="${!muted}">${muted ? SOUND.off : SOUND.on}</button>`; }
  private mount(name: string, html: string): HTMLElement {
    const el = document.createElement('section');
    el.className = `cover ${name}`; el.innerHTML = html;
    this.host.appendChild(el);
    return (this.open = el);
  }
  private wire(el: HTMLElement, muted: boolean, go: () => void): void {
    const sound = el.querySelector<HTMLButtonElement>('.sound')!;
    sound.onclick = () => { muted = !muted; sound.textContent = muted ? SOUND.off : SOUND.on; sound.setAttribute('aria-pressed', String(!muted)); this.onMute(muted); };
    el.querySelector<HTMLButtonElement>('.go')!.onclick = () => { if (this.open !== el) return; this.close(); go(); };
  }
  private close(): void {
    const el = this.open!;
    this.open = null; clearInterval(this.idle);
    el.classList.add('gone'); el.style.pointerEvents = 'none';
    setTimeout(() => el.remove(), reduced() ? 0 : 340);
  }
}
