// MAGI
import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// base './' + ハッシュルーティングなので、GitHub Pages のどのパス（user.github.io/Tsudoi/ 等）でも動く
export default defineConfig({
  base: './',
  plugins: [svelte()],
  build: { target: 'es2022', chunkSizeWarningLimit: 700 },
  test: { include: ['src/**/*.test.ts'] },
});
// /MAGI
