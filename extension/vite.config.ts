import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';
import fs from 'fs';

function copyAssetsPlugin() {
  return {
    name: 'copy-assets',
    closeBundle() {
      const srcManifest = resolve(__dirname, 'manifest.json');
      const destManifest = resolve(__dirname, 'dist/manifest.json');
      fs.copyFileSync(srcManifest, destManifest);
      console.log('[vite-plugin] Copied manifest.json to dist/');

      const srcIcons = resolve(__dirname, 'public/icons');
      const destIcons = resolve(__dirname, 'dist/icons');
      if (fs.existsSync(srcIcons)) {
        fs.mkdirSync(destIcons, { recursive: true });
        const files = fs.readdirSync(srcIcons);
        for (const file of files) {
          fs.copyFileSync(resolve(srcIcons, file), resolve(destIcons, file));
        }
        console.log('[vite-plugin] Copied icons to dist/icons/');
      }
    },
  };
}

function iifeWrapperPlugin() {
  return {
    name: 'iife-wrapper',
    renderChunk(code: string, chunk: { fileName: string }) {
      // content.js (isolated world) must not leak globals
      if (chunk.fileName === 'content.js') {
        return {
          code: `(function(){\n${code}\n})();`,
          map: null,
        };
      }
      return null;
    },
  };
}

export default defineConfig({
  plugins: [react(), iifeWrapperPlugin(), copyAssetsPlugin()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        background: resolve(__dirname, 'src/background/index.ts'),
        content: resolve(__dirname, 'src/content/index.tsx'),
      },
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: 'assets/[name].[ext]',
      },
    },
  },
});
