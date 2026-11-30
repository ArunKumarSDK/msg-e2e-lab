// @ts-check
const { defineConfig } = require('@playwright/test');

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const CI = !!process.env.CI;

module.exports = defineConfig({
  testDir: './tests',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  forbidOnly: CI,
  // retry once in CI; a pass-on-retry is reported as "flaky" and tracked by tools/flaky-report.js
  retries: CI ? 1 : 0,
  workers: CI ? 2 : undefined,
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
    ['junit', { outputFile: 'test-results/junit.xml' }],
    ['json', { outputFile: 'test-results/results.json' }],
    ['allure-playwright', { resultsDir: 'allure-results' }],
  ],
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  // app is started automatically unless pointing at an external BASE_URL
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: 'node app/server.js',
        url: 'http://localhost:3000/health',
        reuseExistingServer: !CI,
      },
  projects: [
    { name: 'e2e', testDir: './tests/e2e' },
    { name: 'api', testDir: './tests/api' },
    { name: 'integration', testDir: './tests/integration' },
    // chaos flips global faults on the app, so it must not run in parallel with anything else
    { name: 'chaos', testDir: './tests/chaos', fullyParallel: false, workers: 1, dependencies: ['e2e', 'api', 'integration'] },
  ],
});
