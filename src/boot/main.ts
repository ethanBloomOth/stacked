import { Loader } from './loader';
import { engine } from './engine';
import { LOADING_LINES } from '../ui/copy';
import { hang } from '../ui/type';
import modelUrl from '../assets/products.glb?url';
import modelBytes from '../assets/products.glb?bytes';
import reliefUrl from '../assets/cotton.avif';
import reliefBytes from '../assets/cotton.avif?bytes';
import wallUrl from '../assets/wall.avif';
import wallBytes from '../assets/wall.avif?bytes';
import wallWebp from '../assets/wall.webp';
import logoUrl from '../assets/logo_mascot.svg';
import pipUrl from '../assets/pip.png';

type Game = typeof import('../game');
const loadGame = (): Promise<Game> => import('../game');
/** The build writes the chunk's address into that call. Reading it back is the only way to watch those bytes arrive. */
const gameUrl = /[^`'"]*game-[\w-]+\.js/.exec(String(loadGame))?.[0];
/** The bar counts bytes as they travel, and code travels squeezed: the engine to a third, the game to a quarter. */
const ENGINE = 0.3, CODE = 0.24;
/** Setting the game up, once everything is here, is most of the wait on a fast line and a tenth of it on a slow one. This makes it three tenths of the bar. */
const WORK = 600_000;

const root = document.documentElement;
/** What a tap, or the signal coming back, does on the screen that says it did not load. The page brings one of its own, a fresh page, for when this script is what got lost. It is not. */
const page = window as unknown as { again: () => void }, reload = page.again;
page.again = () => {};
/** For the end of the run and the share card. Fetched while she reads the title, and kept, so a run in a dead spot still ends properly. */
const later: HTMLImageElement[] = [];
let started: 'phone' | 'gate' | null = null;

/**
 * The bytes have been counted, and the import finds them in the cache, where Chrome also keeps a compiled copy for the next visit. A private tab in Safari
 * has no cache and would download them all again, so there (the one engine with gesture events) the bytes themselves are run. The file's imports are
 * written relative to where it came from, so they are spelled out in full.
 */
async function run(url: string, bytes: ArrayBuffer): Promise<Game> {
  if (!('GestureEvent' in window)) return loadGame();
  const base = new URL('.', new URL(url, import.meta.url)).href, code = new TextDecoder().decode(bytes).replace(/(\bfrom|\bimport\(?)"\.\//g, `$1"${base}`);
  const own = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  try { return await (import(/* @vite-ignore */ own) as Promise<Game>); } catch { return loadGame(); } finally { URL.revokeObjectURL(own); }
}

/** One copy of the photo for every screen that shows it, sharpening up over the small one inside the page. */
async function hangWall(bytes: ArrayBuffer): Promise<void> {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'image/avif' })), photo = new Image();
  photo.src = url;
  const shown = await photo.decode().then(() => url, () => wallWebp);
  root.style.setProperty('--wall', `url("${shown}")`); root.dataset.wall = '';
}

function startPhone(): void {
  const fill = document.getElementById('boot-fill')!, track = fill.parentElement!, line = document.getElementById('boot-line')!;
  const loader = new Loader((f) => {
    fill.style.transform = `scaleX(${f})`;
    track.setAttribute('aria-valuenow', String(Math.round(f * 100)));
  });
  const work = loader.task(WORK);
  let game: Promise<Game> | undefined;

  async function go(): Promise<void> {
    page.again = () => {};
    delete root.dataset.lost;
    loader.again();
    let n = 0, here = false;
    line.innerHTML = hang(LOADING_LINES[0]!);
    const rotate = setInterval(() => { line.innerHTML = hang(LOADING_LINES[++n % LOADING_LINES.length]!); }, 2400);
    try {
      // Everything off the network first, all at once. Nothing has been built yet, so going again only fetches what is missing.
      const wall = loader.begin(wallUrl, wallBytes);
      if (!root.style.getPropertyValue('--wall')) void wall.then(hangWall).catch(() => {});
      const all = [wall, loader.begin(engine.url, engine.bytes, engine.bytes * ENGINE), loader.begin(modelUrl, modelBytes), loader.begin(reliefUrl, reliefBytes)];
      game ??= gameUrl ? loader.begin(new URL(gameUrl, import.meta.url).href, __GAME_BYTES__, __GAME_BYTES__ * CODE).then((b) => run(gameUrl, b)) : loadGame();
      game.catch(() => { game = undefined; });
      await Promise.all([game, ...all]);
      here = true;                                                           // from here on only a fresh page will do
      await (await game).start(loader, work);
      for (const url of [logoUrl, pipUrl]) { const i = new Image(); i.src = url; later.push(i); }
    } catch (e) {
      page.again = here ? reload : () => { void go(); };
      root.dataset.lost = '';
      if (import.meta.env.DEV) throw e;
    } finally {
      clearInterval(rotate);
    }
  }
  void go();
}

function route(): void {
  const mode = root.dataset.mode as 'phone' | 'gate';
  if (started === mode) return;
  // A device that stops being a phone (emulation switched off, window dragged) loses the game outright.
  if (started) { location.reload(); return; }
  started = mode;
  if (mode === 'phone') startPhone();
  else void import('../ui/gate').then((m) => m.showGate(document.getElementById('gate-body')!));
}

addEventListener('stacked:mode', route);
for (const t of ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu', 'selectstart', 'dragstart'])
  document.addEventListener(t, (e) => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
route();
