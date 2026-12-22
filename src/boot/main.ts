import { Loader } from './loader';
import { FAILED, LOADING_LINES } from '../ui/copy';
import { hang } from '../ui/type';
import engineBytes from '@dimforge/rapier3d-simd/rapier_wasm3d_bg.wasm?bytes';
import modelBytes from '../assets/products.glb?bytes';
import reliefBytes from '../assets/cotton.avif?bytes';
import wallBytes from '../assets/wall.avif?bytes';

/** What game.ts registers when it starts: engine and its compile, products, wall, sound, warm-up. */
const LATER = Math.round(engineBytes * 1.12) + modelBytes + reliefBytes + wallBytes + 160_000 + 220_000;
const loadGame = () => import('../game');
/** The build writes the chunk's address into that call. Reading it back is the only way to watch those bytes arrive. */
const gameUrl = /[^`'"]*game-[\w-]+\.js/.exec(String(loadGame))?.[0];

const root = document.documentElement;
let started: 'phone' | 'gate' | null = null;

async function startPhone(): Promise<void> {
  const fill = document.getElementById('boot-fill')!;
  const track = fill.parentElement!;
  const line = document.getElementById('boot-line')!;
  let n = 0;
  const rotate = setInterval(() => { line.innerHTML = hang(LOADING_LINES[++n % LOADING_LINES.length]!); }, 2400);
  const loader = new Loader((f) => {
    fill.style.transform = `scaleX(${f})`;
    track.setAttribute('aria-valuenow', String(Math.round(f * 100)));
  });
  const code = loader.task(__GAME_BYTES__);
  loader.expect(LATER);
  try {
    if (gameUrl) await loader.fetch(new URL(gameUrl, import.meta.url).href, code);     // the import below then comes out of the cache
    const game = await loadGame();
    loader.finish(code);
    await document.fonts.load("16px 'Helvetica Roman'").catch(() => {});               // the numerals measure themselves against it
    await game.start(loader);
  } catch (e) {
    line.innerHTML = hang(FAILED);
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
