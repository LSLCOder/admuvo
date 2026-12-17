import { defineConfig, devices } from '@playwright/test'

try {
  process.loadEnvFile('.env.local')
} catch {
  // CI provides env vars directly
}

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  use: { baseURL: 'http://localhost:3000' },
  projects: [
    { name: 'setup', testMatch: /global\.setup\.ts/ },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['setup'],
      testIgnore: /global\.setup\.ts/,
    },
  ],
  webServer: {
    command: 'npm run build && npm start',
    // E2E rows go to the isolated `e2e` schema, never `public`.
    env: { DB_SCHEMA: 'e2e' },
    url: 'http://localhost:3000',
    // Never reuse a foreign server: it may not be running with DB_SCHEMA=e2e.
    reuseExistingServer: false,
    timeout: 240_000,
  },
})
