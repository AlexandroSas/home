import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  publicDir: 'asset',
  plugins: [tailwindcss()]
})
