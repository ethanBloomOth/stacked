import { Loader } from './loader';
import { LOADING_LINES } from '../ui/copy';

const root = document.documentElement;
let started: 'phone' | 'gate' | null = null;

async function startPhone(): Promise<void> {
  const fill = document.getElementById('boot-fill')!;
  const track = fill.parentElement!;
  const line = document.getElementById('boot-line')!;
  let n = 0;
  const rotate = setInterval(() => { line.textContent = LOADING_LINES[++n % LOADING_LINES.length]!; }, 2400);
  const loader = new Loader((f) => {
    fill.style.transform = `scaleX(${f})`;
    track.setAttribute('aria-valuenow', String(Math.round(f * 100)));
  });
  const type = loader.task(5972);
  const code = loader.task(__GAME_BYTES__);
  const typeReady = document.fonts.load("16px 'Helvetica Roman'").then(() => loader.finish(type));
  try {
    const game = await import('../game');
    loader.finish(code);
    await typeReady;
    await game.start(loader);
  } catch (e) {
    line.textContent = 'That did not load. Tap to go again.';
    document.getElementById('boot')!.addEventListener('pointerup', () => location.reload(), { once: true });
    if (import.meta.env.DEV) throw e;
  } finally {
    clearInterval(rotate);
  }
}

function route(): void {
  const mode = root.dataset.mode as 'phone' | 'gate';
  if (started === mode) return;
  // A device that stops being a phone (emulation switched off, window dragged) loses the game outright.
  if (started) { location.reload(); return; }
  started = mode;
  if (mode === 'phone') void startPhone();
  else void import('../ui/gate').then((m) => m.showGate(document.getElementById('gate-body')!));
}

addEventListener('stacked:mode', route);
for (const t of ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu', 'selectstart', 'dragstart'])
  document.addEventListener(t, (e) => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
route();
