import { defineConfig, devices } from '@playwright/test';

const PORT = 7421;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://127.0.0.1:${String(PORT)}`,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node packages/server/dist/bin.js -- node packages/mock-agent/dist/bin.js',
    url: `http://127.0.0.1:${String(PORT)}`,
    env: { PORT: String(PORT), MOCK_AGENT_DELAY_MS: '5' },
    reuseExistingServer: !process.env.CI,
  },
});
