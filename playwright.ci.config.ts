import { defineConfig } from '@playwright/test'

/**
 * The walks that run on GitHub only (`npm run e2e:ci`, .github/workflows): the built one-file game
 * opened from disk. `CI_SUITE` picks what runs:
 * - `ci` (default): tests/ci — file:// self-containment, a year on the island, old saves loading;
 * - `all`: tests/ci and the everyday walks of tests/e2e (the nightly run, also in Firefox).
 * Run `npm run build` first. The save check also needs `OLD_DIST` (see save-compat.e2e.ts).
 */
const suite = process.env.CI_SUITE ?? 'ci'

export default defineConfig({
  testDir: 'tests',
  testMatch: suite === 'all' ? ['ci/*.e2e.ts', 'e2e/*.e2e.ts'] : ['ci/*.e2e.ts'],
  timeout: 900_000,
  expect: { timeout: 30_000 },
  workers: 1,
  // one file's walks are independent (each makes its own island): CI shares them out among runners one by one
  fullyParallel: true,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'e2e-report' }]],
  outputDir: 'e2e-results',
  use: { viewport: { width: 1100, height: 700 }, trace: 'off' },
  projects: [
    {
      name: 'chromium',
      use: { browserName: 'chromium', launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } },
    },
    { name: 'webkit', use: { browserName: 'webkit' } },
    // runners have no GPU: Firefox turns WebGL off on software rendering, and without WebGL the game
    // cannot start, as its renderer is made with the game. Chromium is given SwiftShader above for this;
    // headless Firefox still gets no context (HEY-166), so nightly.yml runs it headed under xvfb-run.
    {
      name: 'firefox',
      use: { browserName: 'firefox', launchOptions: { firefoxUserPrefs: { 'webgl.force-enabled': true, 'webgl.disabled': false } } },
    },
  ],
})
