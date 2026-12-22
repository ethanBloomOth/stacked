import logo from '../assets/logo_mascot.svg';
import pip from '../assets/pip.png';
import wall from '../assets/wall.webp';
import { SHARE } from './copy';
import { lay } from './digits';

const W = 1080, H = 1920, M = 84;
const LIME = '#C0FF71', COCOA = '#381405', INK = '#FFFFFF';
const face = (px: number): string => `400 ${px}px 'Helvetica Roman'`;

const load = (src: string): Promise<HTMLImageElement> => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
/** The lockup has no size of its own, and some browsers will not draw an SVG like that. Give it one, large. */
async function lockup(width: number): Promise<HTMLImageElement> {
  const svg = await (await fetch(logo)).text();
  const url = URL.createObjectURL(new Blob([svg.replace('<svg ', `<svg width="${width}" height="${Math.round((width * 115) / 264)}" `)], { type: 'image/svg+xml' }));
  try { return await load(url); } finally { URL.revokeObjectURL(url); }
}

function wrap(g: CanvasRenderingContext2D, text: string, room: number): string[] {
  const rows = [''];
  for (const word of text.split(' ')) { const next = `${rows.at(-1)} ${word}`.trim(); if (rows.at(-1) && g.measureText(next).width > room) rows.push(word); else rows[rows.length - 1] = next; }
  return rows;
}

/** The picture that gets sent to the group chat. 1080 by 1920, drawn once, ahead of the tap. */
export async function draw(cm: number, line: string): Promise<File> {
  await document.fonts.load(face(100));
  if (!document.fonts.check(face(100))) throw new Error('type not ready');
  const [bg, her, mark] = await Promise.all([load(wall), load(pip), lockup(520)]);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!, ls = (em: number, px: number) => { if ('letterSpacing' in g) g.letterSpacing = `${(em * px).toFixed(2)}px`; };
  const k = Math.max(W / bg.width, H / bg.height);
  g.drawImage(bg, (W - bg.width * k) * 0.34, (H - bg.height * k) / 2, bg.width * k, bg.height * k);
  const dusk = g.createLinearGradient(0, H * 0.2, 0, H);
  dusk.addColorStop(0, 'rgba(21,6,9,0)'); dusk.addColorStop(1, 'rgba(21,6,9,.72)');
  g.fillStyle = dusk; g.fillRect(0, 0, W, H);
  g.textBaseline = 'alphabetic';

  // Lockup, on its plate, with its clear space.
  const plate = { w: 520 + 96, h: Math.round((520 * 115) / 264) + 88 };
  g.fillStyle = LIME; g.beginPath(); g.roundRect(M, 130, plate.w, plate.h, 12); g.fill();
  g.drawImage(mark, M + 48, 130 + 44, 520, Math.round((520 * 115) / 264));

  // The number, as wide as the card allows.
  const { x, width } = lay(cm), size = Math.min(900, (W - M * 2) / width), foot = 1230;
  g.font = face(size); ls(0, 1); g.fillStyle = LIME;
  [...String(cm)].forEach((d, i) => g.fillText(d, M + x[i]! * size, foot));
  g.font = face(56); ls(-0.015, 56); g.fillStyle = 'rgba(255,255,255,.55)'; g.fillText(SHARE.unit, M, foot + 96);

  // Her line, on the pill.
  const px = 92, pad = 0.26 * px; let y = 1545;
  g.font = face(px); ls(-0.025, px);
  const w = g.measureText(SHARE.line).width;
  g.fillStyle = LIME; g.beginPath(); g.roundRect(M, y - px * 0.9, w + pad * 2, px * 1.24, px * 0.08); g.fill();
  g.fillStyle = COCOA; g.fillText(SHARE.line, M + pad, y);
  g.font = face(50); ls(-0.015, 50); g.fillStyle = INK; y += 104;
  for (const row of wrap(g, line, W - M * 2 - 230)) { g.fillText(row, M, y); y += 58; }
  g.font = face(36); ls(0, 36); g.fillStyle = 'rgba(255,255,255,.55)'; g.fillText(location.host, M, H - 130);
  g.drawImage(her, W - M - 262, H - 130 - 255, 300, 300);                    // native size, never a pixel over

  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
  if (!blob) throw new Error('no picture');
  return new File([blob], `stacked-${cm}cm.png`, { type: 'image/png' });
}

/** Must run straight off the tap: iOS only opens the sheet while the gesture is live. */
export async function send(file: File, cm: number): Promise<void> {
  const data: ShareData = { files: [file], text: SHARE.text(cm), url: location.origin };
  if (navigator.canShare?.(data)) {
    try { await navigator.share(data); return; } catch (e) { if ((e as DOMException).name === 'AbortError') return; }
  }
  const a = document.createElement('a'), url = URL.createObjectURL(file);
  a.href = url; a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
