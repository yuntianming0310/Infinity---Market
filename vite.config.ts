import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  // Concurrent dev, showcase and Playwright servers must not replace each other's React bundles.
  cacheDir: `node_modules/.vite/${mode}`,
  plugins: [react(), tailwindcss()],
  server: {
    strictPort: false,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
    extensions: ['.js', '.jsx', '.ts', '.tsx'],
  },
}))
