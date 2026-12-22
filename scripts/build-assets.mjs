// Turns the supplied brand originals into the files that ship.
// Run by hand when an original changes: `node scripts/build-assets.mjs`. Output is committed.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, statSync, existsSync } from 'node:fs';
import sharp from 'sharp';

const SRC = 'brand-src';
const OUT = 'src/assets';
mkdirSync(OUT, { recursive: true });
const jobs = [];

// WALL: print-weight source, never shipped at source size. The PNG is fully opaque; canvas plum is only a safety net.
// Two flaws in the original are mended here, once, so every screen shows the same clean wall. Size and framing stay exactly as supplied.
const { data: px, info: { width: PW, height: PH } } = await sharp(`${SRC}/hero-bg-wrap.png`).flatten({ background: '#150609' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
// 1. Two small rectangles are tinted, one orange and one grey. Their light is intact and only the colour is off, so each pixel keeps its own
//    light and takes its colour from the same column just above and just below, where the same tile or grout line carries on.
const light = (i) => 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
for (const [x0, y0, x1, y1] of [[477, 1111, 564, 1160], [0, 575, 69, 595]]) for (let x = x0; x <= x1; x++) {
  const tint = (from) => { const t = [0, 0, 0]; for (let y = from; y < from + 6; y++) for (let k = 0, i = (y * PW + x) * 3; k < 3; k++) t[k] += (px[i + k] - light(i)) / 6; return t; };
  const above = tint(y0 - 7), below = tint(y1 + 2);
  for (let y = y0; y <= y1; y++) { const i = (y * PW + x) * 3, l = light(i), t = (y - y0) / (y1 - y0); for (let k = 0; k < 3; k++) px[i + k] = Math.max(0, Math.min(255, Math.round(l + above[k] + (below[k] - above[k]) * t))); }
}
// 2. The outermost pixels fade to a black hairline. The first clean ones carry on to the edge instead.
const RIM = 3, trimmed = await sharp(px, { raw: { width: PW, height: PH, channels: 3 } }).extract({ left: RIM, top: RIM, width: PW - RIM * 2, height: PH - RIM * 2 }).png().toBuffer();
const mended = await sharp(trimmed).extend({ top: RIM, bottom: RIM, left: RIM, right: RIM, extendWith: 'copy' }).png().toBuffer();
const wall = () => sharp(mended).resize(2000);
jobs.push(wall().avif({ quality: 62, effort: 6, chromaSubsampling: '4:4:4' }).toFile(`${OUT}/wall.avif`));
jobs.push(wall().webp({ quality: 82, effort: 6 }).toFile(`${OUT}/wall.webp`));
// The same photo, small enough to travel inside the page, so there are tiles behind the logo from the first frame. The real one sharpens up over it.
jobs.push(sharp(mended).resize(800).avif({ quality: 40, effort: 9 }).toFile(`${OUT}/wall-first.avif`));

// PIP: byte-for-byte. She is 13 KB and her silhouette is law, so nothing re-encodes her.
copyFileSync(`${SRC}/map-pin-pip.png`, `${OUT}/pip.png`);

// TYPE: printable ASCII plus the punctuation the copy uses. The original kerns the word space itself (space before Y is -90),
// and Chrome obeys where Safari does not, so CAN YOU closed up on Android alone. Those pairs go. A space is a space.
// It also calls itself plain "Helvetica", and Chrome on a Mac adds 15% of air above any font with that name. It goes by its full name.
if (existsSync(`${SRC}/Helvetica_Roman.ttf`)) {
  execFileSync(process.env.PYTHON ?? '/usr/bin/python3', ['-c', `
import sys
from fontTools import subset
o = subset.Options(layout_features=['*'], legacy_kern=True, hinting=False, flavor='woff2')
font = subset.load_font(sys.argv[1], o)
for t in font['kern'].kernTables: t.kernTable = {pair: v for pair, v in t.kernTable.items() if 'space' not in pair}
for n in font['name'].names:
    if n.nameID == 1: n.string = 'Helvetica Roman'
s = subset.Subsetter(o)
s.populate(unicodes=subset.parse_unicodes('U+0020-007E,U+00A0,U+00A9,U+00B7,U+00D7,U+2013,U+2014,U+2018,U+2019,U+201C,U+201D,U+2026'))
s.subset(font)
subset.save_font(font, sys.argv[2], o)`, `${SRC}/Helvetica_Roman.ttf`, `${OUT}/helvetica-roman.woff2`], { stdio: ['ignore', 'ignore', 'inherit'] });
}
await Promise.all(jobs);
for (const f of ['wall.avif', 'wall.webp', 'wall-first.avif', 'pip.png', 'helvetica-roman.woff2']) console.log(f, statSync(`${OUT}/${f}`).size);
