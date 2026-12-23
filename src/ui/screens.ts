import logo from '../assets/logo_mascot.svg';
import { END, HOW, PERCH, SHARE, SOUND, START, STAT, deal } from './copy';
import { CAP, Digits, lay } from './digits';
import { hang } from './type';
import { Card } from './share';
import { play, reduced } from './motion';
import type { Mood, Stance } from './pip';

export interface Result { cm: number; best: number; record: boolean; first: boolean; pieces: number; reason: 'collapse' | 'strikes' }

/** The wall is down, a figure has gone by, the number has stopped, the pill has hit the wall. `mood` is what Pip is to make of it. Sent to #app as `stacked:beat`. */
export interface Beat { what: 'shut' | 'tick' | 'land' | 'best'; mood?: Mood }
/** Milliseconds the end screen's wall takes to come down, `shutter` in app.css, and from the number stopping to the pill hitting the wall. */
const DOWN = 300, STAMP = 230;
/** Milliseconds. A tap this soon after the last touch belongs to what came before it. */
const BEAT = 600;
const SPEAK: Keyframe[] = [{ transform: 'translateX(-10px)', opacity: 0 }, { transform: 'none', opacity: 1 }];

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
  /** Lays the open screen out again when the window changes under it, as it does when a browser bar comes or goes. */
  private refit: (() => void) | null = null;
  /** The lockup, wherever it can be had without asking the network. */
  private logo = logo;

  /** When the glass was last touched or let go of, and the time before that. */
  private touched = -1e4;
  private before = -1e4;

  constructor(private host: HTMLElement) {
    addEventListener('resize', () => this.refit?.());
    const touch = (): void => { this.before = this.touched; this.touched = performance.now(); };
    addEventListener('pointerdown', touch, { capture: true, passive: true }); addEventListener('pointerup', touch, { capture: true, passive: true });
  }

  /** The loading screen goes up like a roller door and the room is simply there behind it. Returns exactly how its Pip was standing, so the real one takes over mid-breath. */
  reveal(): Stance {
    const boot = document.getElementById('boot')!, her = boot.querySelector<HTMLElement>('.pip')!, floor = boot.querySelector('.track')!.getBoundingClientRect();
    const m = new DOMMatrix(getComputedStyle(her).transform), size = her.offsetWidth;
    const stance = { el: her, x: floor.right + 14 - size * 0.46 + m.e, y: floor.top, up: -m.f, tilt: Math.atan2(m.b, m.a) * (180 / Math.PI), w: size * Math.hypot(m.a, m.b), h: size * Math.hypot(m.c, m.d) };
    this.logo = boot.querySelector<HTMLImageElement>('.plate img')!.src;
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

  /**
   * The wall lands, the number counts up on it, and everything that depends on the number waits until it has stopped: whether it is a record,
   * what Pip makes of it, and what she says. Until then a tap does one thing, it finishes the count, and no button hears it.
   */
  end(r: Result, muted: boolean): void {
    const record = r.record && !r.first;                                     // a first run has beaten nothing
    const mood: Mood = record ? 'record' : r.cm < 80 ? 'unimpressed' : 'delighted';
    const line = deal(record ? END.record : r.cm < 30 ? END.low : r.cm < 80 ? END.mid : END.high), rank = record ? '<span class="pill">New best</span>' : r.best && !r.first ? `Best ${r.best}` : '';
    const el = this.mount(`end counting deaf${record ? ' record' : ''}`, `
      <div class="wall"></div>
      <span class="plate"><img src="${this.logo}" alt="On The House" width="264" height="115"></span>
      <div class="score"><span class="cm">cm</span></div>
      <p class="rank">${rank}</p>
      <div class="verdict"><span class="spot"></span><p>${line}</p></div>
      <p class="stat head"><span class="pill">${STAT.count}</span> ${hang(STAT.rest)}</p>
      <button class="go">${END.go}</button>
      <div class="pair"><button class="quiet share">${END.share}</button>${this.toggle(muted)}</div>`);
    this.wire(el, muted, this.onAgain);
    // A button that looks ready is ready. A tap on it while it is still deaf is kept and answered the moment it can hear, unless it belongs to a beat that began before.
    const go = el.querySelector<HTMLButtonElement>('.go')!; const up = performance.now(); let wants = false;
    el.addEventListener('pointerdown', (e) => {
      const b = go.getBoundingClientRect(), on = e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom;
      if (on && !wants && this.touched - up > DOWN && this.touched - this.before > BEAT && el.classList.contains('deaf')) { wants = true; go.classList.add('hit'); }
    });

    const digits = new Digits(true), score = el.querySelector<HTMLElement>('.score')!, spot = el.querySelector<HTMLElement>('.spot')!;
    const { width } = lay(r.cm);
    score.prepend(digits.el);
    (this.refit = () => {
      const size = Math.min((innerWidth - 48 - 46) / width, (innerHeight * (innerHeight < 500 ? 0.155 : innerHeight <= 635 ? 0.195 : 0.232)) / CAP);
      digits.el.style.fontSize = `${size}px`; digits.el.style.width = `${width * size}px`;
      const box = spot.getBoundingClientRect(), wall = el.getBoundingClientRect().top;
      this.spot.x = box.left + box.width / 2 - 2; this.spot.y = box.bottom - wall - 2;
    })();

    const card = new Card(r.cm, line, this.logo), share = el.querySelector<HTMLButtonElement>('.share')!;
    share.onclick = () => { void card.send().then((saved) => { if (saved) { share.textContent = SHARE.saved; setTimeout(() => (share.textContent = END.share), 2000); } }); };

    const shut = performance.now() + DOWN;
    this.count(el, digits, r.cm, width, () => {
      const $ = (q: string): HTMLElement => el.querySelector<HTMLElement>(q)!, now = performance.now();
      el.classList.remove('counting');
      this.beat('land', mood);
      play(score, [{ transform: 'scale(1.06)' }, { transform: 'scale(.985)', offset: 0.45 }, { transform: 'none' }], 260, 'ease-out');
      if (record) { this.stamp(el, $('.rank .pill'), score); play($('.verdict p'), SPEAK, 260, undefined, STAMP + 1020); } else { play($('.rank'), [{ transform: 'translateY(14px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 300); play($('.verdict p'), SPEAK, 260, undefined, 200); }
      // Drawn once everything has come to rest, so nothing she is watching can stutter. If she taps before that, the tap has it drawn.
      setTimeout(() => void card.make(), record ? STAMP + 1400 : 600);
      setTimeout(() => { el.classList.remove('deaf'); if (wants) go.click(); }, Math.max(record ? STAMP + 180 : 120, shut + 650 - now));
    });
  }

  /** The figures climb once the wall is down, and stop dead on the score: nothing on the way there is wider than the room the score itself takes, and nothing is ever higher than it. */
  private count(el: HTMLElement, d: Digits, to: number, width: number, land: () => void): void {
    let last = 0, wait = DOWN / 1000, on = 0, k = 1, shown = 0, ticked = 0, hurry = reduced();
    const tap = (): void => { hurry ||= on > 0.2; };
    this.host.addEventListener('pointerdown', tap);
    const step = (now: number): void => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      if (this.open !== el) { this.host.removeEventListener('pointerdown', tap); return; }
      if (wait > 0) { if ((wait -= dt) <= 0) { d.set(to); this.beat('shut'); } } else on += dt;
      if (hurry) d.jump(to);
      const rolling = d.step(dt) || wait > 0, fit = Math.min(1, width / d.right);
      if (rolling && d.now !== shown && on - ticked > 0.05) { ticked = on; shown = d.now; this.beat('tick'); }
      k = d.landed ? 1 : Math.min(fit, k + (fit - k) * dt * 14);
      d.el.style.transform = k < 1 ? `scale(${k.toFixed(4)})` : '';
      if (rolling || !d.landed) requestAnimationFrame(step); else { this.host.removeEventListener('pointerdown', tap); land(); }
    };
    requestAnimationFrame(step);
  }

  /** The number has been beaten. The pill comes down on the wall like a rubber stamp, and it all jumps. */
  private stamp(el: HTMLElement, pill: HTMLElement, score: HTMLElement): void {
    play(pill, [{ opacity: 0, transform: 'scale(3) rotate(-8deg)' }, { opacity: 1, transform: 'scale(2.5) rotate(-7deg)', offset: 0.08 }, { opacity: 1, transform: 'scale(.84) rotate(1deg)', offset: 0.4 }, { transform: 'scale(1.12) rotate(-1deg)', offset: 0.62 }, { transform: 'none' }], 340, 'cubic-bezier(.5,0,.6,1)', STAMP - 136);
    setTimeout(() => {
      if (this.open !== el) return;
      this.beat('best', 'record');
      play(score, [0, -7, 6, -4, 3, -1, 0].map((x) => ({ translate: `${x}px ${Math.abs(x) / 2}px` })), 300, 'linear');
      // Measured as it will lie, not as it is this instant, in the middle of coming down.
      const spray = document.createElement('div'), row = pill.offsetParent as HTMLElement, edge = row.offsetLeft + pill.offsetWidth, far = innerWidth - edge;
      spray.className = 'spray'; spray.style.left = `${edge - 6}px`; spray.style.top = `${row.offsetTop + pill.offsetHeight / 2}px`;
      if (!reduced()) for (let i = 0; i < 14; i++) {
        // Along the wall and down, where there is nothing yet: over it is the number, and what Pip has to say comes later.
        const s = document.createElement('i'), a = -12 + (i * 48) / 13 + (Math.random() - 0.5) * 4, r = far * (i % 2 ? 0.95 : 0.58) * (0.85 + Math.random() * 0.2), turn = `rotate(${a.toFixed(1)}deg)`;
        spray.append(s);
        play(s, [{ transform: `${turn} scale(.4,1)`, opacity: 1, easing: 'cubic-bezier(.1,.7,.4,1)' }, { transform: `${turn} translateX(${(r * 0.8).toFixed(0)}px) scale(${i % 2 ? 1.6 : 1.1},1.15)`, opacity: 1, offset: 0.5, easing: 'ease-in' }, { transform: `${turn} translateX(${(r + 40).toFixed(0)}px) scale(0,.4)`, opacity: 1 }], 330 + (i % 3) * 70, 'linear');
      }
      el.querySelector('.wall')!.after(spray);                               // on the wall, behind every word
      setTimeout(() => spray.remove(), 500);
    }, STAMP);
  }
  /** Says what has just happened up here, for whoever has something to add: Pip, and the sound. */
  private beat(what: Beat['what'], mood?: Mood): void { this.host.dispatchEvent(new CustomEvent<Beat>('stacked:beat', { detail: { what, mood } })); }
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
    this.open = this.refit = null; clearInterval(this.idle);
    el.classList.add('gone');
    setTimeout(() => el.remove(), reduced() ? 0 : 340);
  }
}
