import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Relative paths so the built app works from any folder (e.g. GitHub Pages /repo-name/).
  base: './',
  worker: { format: 'es' },
});
