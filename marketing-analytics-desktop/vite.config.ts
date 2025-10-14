import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import electron from 'vite-plugin-electron'
import path from 'node:path'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    electron([
      {
        entry: 'electron/main.ts',
        vite: {
          build: {
            outDir: 'dist-electron/main',
            lib: { entry: 'electron/main.ts', formats: ['cjs'] },
            rollupOptions: {
              external: ['better-sqlite3'],
              output: { entryFileNames: 'main.cjs' },
            },
          },
        },
      },
      {
        entry: 'electron/preload.ts',
        vite: {
          build: {
            outDir: 'dist-electron/preload',
            lib: { entry: 'electron/preload.ts', formats: ['cjs'] },
            rollupOptions: { output: { entryFileNames: 'preload.cjs' } },
          },
        },
      },
    ]),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
})
