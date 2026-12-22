// Asset manifest and the 8 MB budget. Fails the build if the whole site, as transferred, is over.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, constants } from 'node:zlib';
import { join, extname } from 'node:path';
const LIMIT = 8 * 1024 * 1024, squeezes = new Set(['.html', '.js', '.css', '.svg', '.wasm', '.json']);
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const rows = walk('dist').filter((f) => !/_headers$|_routes\.json$|manifest\.json$/.test(f)).map((f) => {
  const b = readFileSync(f), wire = squeezes.has(extname(f)) ? brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }).length : b.length;
  return { file: f.slice(5), bytes: statSync(f).size, transfer: wire };
}).sort((a, b) => b.transfer - a.transfer);
if (rows.some((r) => r.file.endsWith('.map'))) { console.error('source map in output'); process.exit(1); }
const total = rows.reduce((s, r) => s + r.transfer, 0);
for (const r of rows) console.log(r.file.padEnd(52), String(r.bytes).padStart(9), String(r.transfer).padStart(9));
console.log('TOTAL TRANSFER', (total / 1024 / 1024).toFixed(2), 'MB of 8.00 MB');
writeFileSync('asset-manifest.json', JSON.stringify({ total, files: rows }, null, 1));
if (total > LIMIT) { console.error('Over the 8 MB transfer budget'); process.exit(1); }
