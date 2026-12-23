// A plain static server for looking at a build, with the live site's cache rules. usage: serve.mjs <dir> <port>
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const [dir = 'dist', port = 4173] = process.argv.slice(2), types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.avif': 'image/avif', '.webp': 'image/webp', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary' };
createServer(async (q, r) => {
  const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try { const b = await readFile(join(dir, p === '/' ? 'index.html' : p)); r.writeHead(200, { 'content-type': types[extname(p) || '.html'] ?? 'application/octet-stream', 'content-length': b.length, 'cache-control': /^.(assets|fonts)/.test(p) ? 'public, max-age=31536000, immutable' : 'no-store' }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(Number(port), () => console.log(`http://localhost:${port}`));
