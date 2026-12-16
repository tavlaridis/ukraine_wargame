import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `base` is relative so the build also works from a GitHub Pages sub-path.
export default defineConfig({
  base: './',
  plugins: [react()],
});
