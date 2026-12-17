import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

const page = (name) => fileURLToPath(new URL(name, import.meta.url))

export default defineConfig({
  // Relative base so the build works at user.github.io/<repo>/ and at a custom domain.
  base: './',
  plugins: [tailwindcss()],
  build: {
    rollupOptions: {
      input: {
        main: page('./index.html'),
        docs: page('./docs.html'),
        docsTorus: page('./docs-torus.html'),
        docsCreatures: page('./docs-creatures.html'),
        docsLife: page('./docs-life.html'),
        docsFlock: page('./docs-flock.html'),
        docsRd: page('./docs-rd.html'),
        docsMaze: page('./docs-maze.html'),
        docsNono: page('./docs-nono.html'),
        archive: page('./archive.html'),
        lsystem: page('./lsystem.html'),
        docsLsystem: page('./docs-lsystem.html'),
        docsFourier: page('./docs-fourier.html'),
        docsThreebody: page('./docs-threebody.html'),
        docsRubik: page('./docs-rubik.html'),
      },
    },
  },
})
