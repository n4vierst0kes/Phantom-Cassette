import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Hasil build berupa SATU file dist/index.html (JS, CSS, dan font di-inline),
// sehingga dashboard bisa dibuka langsung dengan klik dua kali tanpa server.
// Port dev/preview sengaja beda dari dashboard utama (5173/4173) agar keduanya bisa jalan bersamaan.
export default defineConfig({
  base: './',
  plugins: [vue(), viteSingleFile({ removeViteModuleLoader: true })],
  build: {
    target: 'es2020',
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 4000,
    reportCompressedSize: false,
  },
  server: { host: true, port: 5174 },
  preview: { host: true, port: 4174 },
});
