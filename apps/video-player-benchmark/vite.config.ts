import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: '../../.benchmarks/outputs/runs',

  server: {
    port: 7777,
    hmr: false,
    watch: null,
  },

  build: {
    copyPublicDir: false,
  },
});
