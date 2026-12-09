/**
 * The checks that run on GitHub only (`npm run test:ci`, .github/workflows/test.yml): slower or
 * whole-project scans kept out of the everyday `npm test`.
 */
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/ci/**/*.test.ts'],
  },
})
