import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// CRITICAL for Atlassian Forge Custom UI: relative asset paths (`base: './'`)
// and outputting directly into `static/ui/build` matching `manifest.yml`.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    fs: {
      // Allow importing the shared pure JS SIMOPS engine from ../../src/engine
      allow: ['../..'],
    },
  },
  build: {
    outDir: 'build',
    emptyOutDir: true,
    sourcemap: false,
  },
});
