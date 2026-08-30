import { defineConfig } from 'vite';
import { resolve } from 'path';

/**
 * Standalone build for the MAIN-world console bridge (dist/main.js).
 *
 * Built as a single self-contained IIFE so it can be registered directly as a
 * content script with `"world": "MAIN"` in manifest.json. It must not share
 * chunks with the isolated-world bundle (ES imports are not allowed inside
 * content scripts).
 */
export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    rollupOptions: {
      input: resolve(__dirname, 'src/main/index.ts'),
      output: {
        format: 'iife',
        entryFileNames: 'main.js',
        chunkFileNames: 'main-[hash].js',
        assetFileNames: 'assets/[name].[ext]',
      },
    },
  },
});
