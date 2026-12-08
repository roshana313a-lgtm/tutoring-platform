import fs from 'node:fs'
import { defineConfig, devices } from '@playwright/test'

const PORT = 3100
const BASE_URL = `http://127.0.0.1:${PORT}`
const CONTAINER_CHROME_HEADLESS =
  '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell'

export default defineConfig({
  testDir: './e2e/tests',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  expect: {
    timeout: 15_000,
  },
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    headless: true,
    launchOptions: fs.existsSync(CONTAINER_CHROME_HEADLESS)
      ? { executablePath: CONTAINER_CHROME_HEADLESS }
      : undefined,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: `rm -f backend/e2e-test.sqlite* && SQLITE_DB_PATH=backend/e2e-test.sqlite PORT=${PORT} npx tsx server.ts`,
    url: `${BASE_URL}/health`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
