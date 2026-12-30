#!/usr/bin/env node
/**
 * Stops a build that outgrew the limit (GitHub only: the "Size" job of .github/workflows/test.yml, and
 * publish.yml right after the build):
 *
 *   node tools/size_limit.mjs <file> [bytes]
 *
 * The default is 100 MB (100 000 000 bytes): GitHub takes no file over 100 MiB into a branch, and the page to
 * play in the browser is one. How much a build grew is another matter: tools/size.mjs shows it and stops nothing.
 */
import { statSync } from 'node:fs'

const [file, limitArg] = process.argv.slice(2)
const limit = Number(limitArg ?? 100_000_000)
if (!file || !(limit > 0)) {
  console.error('usage: node tools/size_limit.mjs <file> [bytes]')
  process.exit(2)
}

const { size } = statSync(file)
if (size > limit) {
  console.error(`::error title=Build size::${file} is ${size} bytes, ${size - limit} over the limit of ${limit}`)
  process.exit(1)
}
console.log(`${file} is ${size} bytes: ${limit - size} under the limit of ${limit}`)
