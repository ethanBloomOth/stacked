import { SHARE } from './copy';
import { CAP, lay } from './digits';

const W = 1080, H = 1920, M = 84;
/** A story puts its own buttons over the top 250 and the bottom 340, and a feed keeps the middle 1350. Everything but the wall is inside all of that, with air round it. */
const TOP = 345, FOOT = 1545;
const LIME = '#C0FF71', COCOA = '#381405', INK = '#FFFFFF', MUTED = 'rgba(255,255,255,.55)';
const face = (px: number): string => `400 ${px}px 'Helvetica Roman'`;

/** Unpacked before it is used, or the first drawing of it would do that and stop everything else. */
const load = async (src: string): Promise<HTMLImageElement> => { const i = new Image(); i.src = src; await i.decode(); return i; };
const address = (css: string): string => /url\("?(.*?)"?\)/.exec(css)?.[1] ?? '';
/** The photo that is on the wall behind her now, or the small one inside the page if the big one never came. Neither is asked of the network again. */
const wall = (): Promise<HTMLImageElement> => {
  const root = getComputedStyle(document.documentElement).getPropertyValue('--wall');
  return load(address(root)).catch(() => load(address(getComputedStyle(document.querySelector('.wall')!).backgroundImage)));
};
/** The lockup has no size of its own, and some browsers will not draw an SVG like that. Give it one, large. */
async function lockup(src: string, width: number, height: number): Promise<HTMLImageElement> {
  const svg = await (await fetch(src)).text();
  const url = URL.createObjectURL(new Blob([svg.replace('<svg ', `<svg width="${width}" height="${height}" `)], { type: 'image/svg+xml' }));
  try { return await load(url); } finally { URL.revokeObjectURL(url); }
}

/** Packing two million pixels into a file stops Safari for a quarter of a second on a small iPhone, so it is done in a worker wherever one can draw. */
async function pack(c: HTMLCanvasElement): Promise<Blob | null> {
  if ('OffscreenCanvas' in window) try {
    const code = URL.createObjectURL(new Blob(['onmessage = async ({ data: b }) => { const c = new OffscreenCanvas(b.width, b.height); c.getContext("2d").drawImage(b, 0, 0); postMessage(await c.convertToBlob({ type: "image/png" })); };'], { type: 'text/javascript' }));
    const worker = new Worker(code), bitmap = await createImageBitmap(c);
    try { return await new Promise<Blob>((ok, no) => { worker.onmessage = (e: MessageEvent<Blob>) => ok(e.data); worker.onerror = no; worker.postMessage(bitmap, [bitmap]); }); }
    finally { worker.terminate(); URL.revokeObjectURL(code); }
  } catch { /* this one cannot, so it is done here */ }
  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}

/** The picture that gets sent to the group chat. 1080 by 1920. */
async function draw(cm: number, line: string, logo: string): Promise<File> {
  await document.fonts.load(face(100));
  if (!document.fonts.check(face(100))) throw new Error('type not ready');
  const lock = { w: 340, h: Math.round((340 * 115) / 264) }, her = document.querySelector<HTMLImageElement>('.stagepip img')!;
  const [bg, mark] = await Promise.all([wall(), lockup(logo, lock.w, lock.h)]);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!, ls = (em: number, px: number) => { if ('letterSpacing' in g) g.letterSpacing = `${(em * px).toFixed(2)}px`; };
  const k = Math.max(W / bg.width, H / bg.height);
  g.drawImage(bg, (W - bg.width * k) * 0.34, (H - bg.height * k) / 2, bg.width * k, bg.height * k);
  const dusk = g.createLinearGradient(0, H * 0.2, 0, H);
  dusk.addColorStop(0, 'rgba(21,6,9,0)'); dusk.addColorStop(1, 'rgba(21,6,9,.72)');
  g.fillStyle = dusk; g.fillRect(0, 0, W, H);
  g.textBaseline = 'alphabetic';

  // Lockup, on its plate, with its clear space.
  const plate = { w: lock.w + 72, h: lock.h + 64 };
  g.fillStyle = LIME; g.beginPath(); g.roundRect(M, TOP, plate.w, plate.h, 10); g.fill();
  g.drawImage(mark, M + 36, TOP + 32, lock.w, lock.h);

  // From the foot up, so whatever she says there is no hole in it. Where to go, what she said, her line on the pill, and what was measured.
  let y = FOOT;
  g.font = face(36); ls(0, 36); g.fillStyle = MUTED; g.fillText(location.host, M, y);
  g.font = face(50); ls(-0.015, 50); g.fillStyle = INK; y -= 66;
  for (const row of line.split('\n').reverse()) { g.fillText(row, M, y); y -= 58; }
  const px = 92, pad = 0.26 * px; y -= 43;
  g.font = face(px); ls(-0.025, px);
  const w = g.measureText(SHARE.line).width;
  g.fillStyle = LIME; g.beginPath(); g.roundRect(M, y - px * 0.97, w + pad * 2, px * 1.24, px * 0.08); g.fill();
  g.fillStyle = COCOA; g.fillText(SHARE.line, M + pad, y);
  y -= px * 0.97 + 58;
  g.font = face(56); ls(-0.015, 56); g.fillStyle = MUTED; g.fillText(SHARE.unit, M, y);

  // The number, as large as the room that leaves.
  y -= 92;
  const { x, width } = lay(cm), size = Math.min((W - M * 2) / width, (y - TOP - plate.h - 56) / CAP);
  g.font = face(size); ls(0, 1); g.fillStyle = LIME;
  [...String(cm)].forEach((d, i) => g.fillText(d, M + x[i]! * size, y));
  g.drawImage(her, W - M - 243, FOOT - 255, 300, 300);                       // native size, never a pixel over

  const blob = await pack(c);
  if (!blob) throw new Error('no picture');
  return new File([blob], `stacked-${cm}cm.png`, { type: 'image/png' });
}

function save(file: File): void {
  const a = document.createElement('a'), url = URL.createObjectURL(file);
  a.href = url; a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** One run's picture. Made ahead of the tap, and made again by the tap if that went wrong. */
export class Card {
  private file: File | null = null; private making: Promise<File | null> | null = null; private saved = false;
  constructor(private cm: number, private line: string, private logo: string) {}

  make(): Promise<File | null> { return (this.making ??= draw(this.cm, this.line, this.logo).then((f) => (this.file = f), () => (this.making = null))); }

  /** Must run straight off the tap: iOS only opens the sheet while the gesture is live. Comes back true if it had to be saved to the phone instead. */
  async send(): Promise<boolean> {
    const file = this.file ?? (await this.make()), words: ShareData = { text: SHARE.text(this.cm), url: location.origin }, data = file ? { ...words, files: [file] } : words;
    if (file ? navigator.canShare?.(data) : 'share' in navigator) {
      // Closed by her, or already open because she tapped twice: either way that is all she asked for.
      try { await navigator.share(data); return false; } catch (e) { if (/AbortError|InvalidStateError/.test((e as DOMException).name)) return false; }
    }
    if (!file || this.saved) return false;
    this.saved = true; setTimeout(() => (this.saved = false), 2000);
    save(file);
    return true;
  }
}
