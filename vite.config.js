import { defineConfig } from 'vite'

// Two pages share one codebase: the walk, and the guide that draws its figures with the walk's own rules.
export default defineConfig({
  build: { chunkSizeWarningLimit: 900, rollupOptions: { input: ['index.html', 'how-the-wood-grows.html'] } },
})
