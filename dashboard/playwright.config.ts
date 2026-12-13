import { defineConfig, devices } from '@playwright/test';

// Points at the deployed URL by default. Override with DASHBOARD_URL.
const baseURL = process.env.DASHBOARD_URL ?? 'https://devsecops-dashboard.vercel.app';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  retries: 1,
  reporter: [['list']],
  use: {
    baseURL,
    trace: 'off',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
