import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  // Relative base so the build works at user.github.io/<repo>/ and at a custom domain.
  base: './',
  plugins: [tailwindcss()],
})
