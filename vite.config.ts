import { defineConfig, type Plugin } from 'vite';
import { fileURLToPath } from 'node:url';
import { statSync } from 'node:fs';

// Rapier's npm package imports its .wasm as an ES module. We want the bytes ourselves instead, so the
// loading bar can report real download progress. This swaps that one glue file for src/sim/rapier-glue.ts.
function rapierGlue(): Plugin {
  const glue = fileURLToPath(new URL('./src/sim/rapier-glue.ts', import.meta.url));
  return {
    name: 'rapier-glue',
    enforce: 'pre',
    resolveId(source, importer) {
      if (/rapier_wasm3d(\.js)?$/.test(source) && importer?.includes('@dimforge/rapier3d')) return glue;
      return null;
    },
  };
}

// `import n from './x.wasm?bytes'` gives a file's real size, which is what the loading bar is weighted by.
function byteSizes(): Plugin {
  return {
    name: 'byte-sizes',
    enforce: 'pre',
    async resolveId(source, importer) {
      if (!source.endsWith('?bytes')) return null;
      const r = await this.resolve(source.slice(0, -6), importer, { skipSelf: true });
      return r ? `\0bytes:${r.id}` : null;
    },
    load(id) {
      return id.startsWith('\0bytes:') ? `export default ${statSync(id.slice(7).replace(/\?.*$/, '')).size}` : null;
    },
  };
}
// The game chunk's own size is only known once it exists, so the boot script gets the number at the very end.
function gameBytes(): Plugin {
  return {
    name: 'game-bytes',
    config: (_c, { command }) => ({ define: command === 'serve' ? { __GAME_BYTES__: '900000' } : {} }),
    generateBundle(_o, bundle) {
      const game = Object.values(bundle).find((f) => f.type === 'chunk' && f.name === 'game');
      for (const f of Object.values(bundle)) if (f.type === 'chunk' && f.code.includes('__GAME_BYTES__')) f.code = f.code.replaceAll('__GAME_BYTES__', String(game?.type === 'chunk' ? Buffer.byteLength(game.code) : 1));
    },
  };
}

export default defineConfig({
  plugins: [rapierGlue(), byteSizes(), gameBytes()],
  optimizeDeps: { exclude: ['@dimforge/rapier3d', '@dimforge/rapier3d-simd'] },
  build: {
    target: ['es2022', 'safari16'],
    sourcemap: false,
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: (a) => (/\.woff2$/.test(a.names?.[0] ?? '') ? 'fonts/[name]-[hash][extname]' : 'assets/[name]-[hash][extname]'),
      },
    },
  },
});
