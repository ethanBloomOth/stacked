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

// TYPE: printable ASCII plus the punctuation the copy uses.
if (existsSync(`${SRC}/Helvetica_Roman.ttf`)) {
  execFileSync(process.env.PYFTSUBSET ?? `${process.env.HOME}/Library/Python/3.9/bin/pyftsubset`, [
    `${SRC}/Helvetica_Roman.ttf`,
    '--unicodes=U+0020-007E,U+00A0,U+00A9,U+00B7,U+00D7,U+2013,U+2014,U+2018,U+2019,U+201C,U+201D,U+2026',
    '--flavor=woff2', '--layout-features=*', '--legacy-kern', '--no-hinting', `--output-file=${OUT}/helvetica-roman.woff2`,
  ], { stdio: ['ignore', 'ignore', 'ignore'] });
}
await Promise.all(jobs);
for (const f of ['wall.avif', 'wall.webp', 'pip.png', 'helvetica-roman.woff2']) console.log(f, statSync(`${OUT}/${f}`).size);
