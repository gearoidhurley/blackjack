import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Relative paths, so the built site works at https://<user>.github.io/<repo>/
  // whatever the repository is called.
  base: './',
  // Two pages: blackjack at the top, and the poker trainer at /poker/.
  build: { rollupOptions: { input: ['index.html', 'poker/index.html'] } },
  // The simulations take several seconds each on GitHub's slower machines.
  test: { testTimeout: 30_000 },
})
