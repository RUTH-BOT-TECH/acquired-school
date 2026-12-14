import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Every build stamps a unique id into every asset file name. Chunks whose
// code didn't change would otherwise keep their old names — and browsers
// that cached an older (broken) copy would keep serving it from cache after
// a fix ships. With the stamp, every deploy is a guaranteed cache miss.
const BUILD_STAMP = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy: { '/api': 'http://localhost:3000' } },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        entryFileNames: `assets/[name]-[hash]-${BUILD_STAMP}.js`,
        chunkFileNames: `assets/[name]-[hash]-${BUILD_STAMP}.js`,
        assetFileNames: `assets/[name]-[hash]-${BUILD_STAMP}[extname]`,
      },
    },
  },
});
