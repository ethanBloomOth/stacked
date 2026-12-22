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
const wall = () => sharp(`${SRC}/hero-bg-wrap.png`).flatten({ background: '#150609' }).resize(2000);
jobs.push(wall().avif({ quality: 62, effort: 6, chromaSubsampling: '4:4:4' }).toFile(`${OUT}/wall.avif`));
jobs.push(wall().webp({ quality: 82, effort: 6 }).toFile(`${OUT}/wall.webp`));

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
for (const f of ['wall.avif', 'wall.webp', 'pip.png', 'helvetica-roman.woff2']) console.log(f, statSync(`${OUT}/${f}`).size);
