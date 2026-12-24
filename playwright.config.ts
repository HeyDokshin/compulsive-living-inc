import { defineConfig } from '@playwright/test'

/**
 * End-to-end: the built one-file game (dist/index.html) opened from disk, as players open it,
 * in Chromium and in WebKit (the macOS app and Safari). Run `npm run build` first: `npm run e2e`.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '*.e2e.ts',
  timeout: 300_000,
  expect: { timeout: 30_000 },
  // one walk at a time: the software GPU takes the whole machine, and the frame budgets are measured on it
  workers: 1,
  // one file's walks are independent (each makes its own island): CI shares them out among runners one by one
  fullyParallel: true,
  // on GitHub a walk that fails gets one more try; one that passes only then is named in the run's summary
  retries: process.env.CI ? 1 : 0,
  // the JSON report is what tools/e2e-shares.mjs reads: who needed a second try, how long each walk took
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'e2e-report' }], ['json', { outputFile: 'e2e-results/report.json' }]],
  outputDir: 'e2e-results',
  use: { viewport: { width: 1100, height: 700 }, trace: 'off' },
  projects: [
    {
      name: 'chromium',
      use: { browserName: 'chromium', launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } },
    },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
})
