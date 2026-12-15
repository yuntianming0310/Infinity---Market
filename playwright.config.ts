import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4179'
export default defineConfig({
  testDir: './tests',
  use: {
    baseURL,
    channel: 'chrome',
    locale: 'en-US',
    reducedMotion: 'reduce',
    actionTimeout: 5000,
  },
  webServer: {
    command: 'vite --mode test --host 127.0.0.1 --port 4179 --strictPort',
    url: baseURL,
    env: { VITE_BASE_URL: '/api/v1' },
  },
})
