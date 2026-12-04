import { defineConfig } from '@playwright/test'

// Smoke tests run against `vite preview` of a production build with the
// notes server on :8787. Start both before running: npm run build &&
// (npm run server &) && npm run preview -- --port 4173
export default defineConfig({
  testDir: './e2e',
  timeout: 30000,
  retries: 0,
  use: {
    baseURL: 'http://localhost:4173',
  },
  webServer: [
    {
      command: 'npm run server',
      url: 'http://127.0.0.1:8787/api/health',
      reuseExistingServer: true,
      timeout: 15000,
    },
    {
      command: 'npm run preview -- --port 4173 --strictPort',
      url: 'http://localhost:4173',
      reuseExistingServer: true,
      timeout: 15000,
    },
  ],
})
