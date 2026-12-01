import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Relative paths, so the built site works at https://<user>.github.io/<repo>/
  // whatever the repository is called.
  base: './',
})
