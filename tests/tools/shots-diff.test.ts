import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import { afterAll, describe, expect, it } from 'vitest'
import { compare, readPng, writePng } from '../../tools/png.mjs'

const picture = (width: number, height: number, color: (i: number) => number[]) => ({
  width,
  height,
  data: new Uint8Array(Array.from({ length: width * height }, (_, i) => color(i)).flat()),
})

/** A picture of three points a row, a row for each way PNG has to tell a row by its neighbours. */
function filtered(): Buffer {
  const rows = [
    [0, 10, 20, 30, 40, 50, 60, 70, 80, 90],
    [1, 10, 20, 30, 5, 5, 5, 250, 1, 2],
    [2, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [3, 9, 9, 9, 9, 9, 9, 9, 9, 9],
    [4, 3, 1, 4, 1, 5, 9, 2, 6, 5],
  ]
  const chunk = (kind: string, body: Buffer) => {
    const named = Buffer.concat([Buffer.from(kind, 'latin1'), body])
    const size = Buffer.alloc(4)
    const sum = Buffer.alloc(4)
    size.writeUInt32BE(body.length)
    sum.writeUInt32BE(crc32(named))
    return Buffer.concat([size, named, sum])
  }
  const head = Buffer.from([0, 0, 0, 3, 0, 0, 0, 5, 8, 2, 0, 0, 0])
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(Buffer.from(rows.flat()))),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

describe('PNG files of the tools', () => {
  it('come back as they were written', () => {
    const p = picture(7, 5, (i) => [i * 7, 255 - i, (i * 31) % 256, i % 2 ? 255 : 128])
    expect(readPng(writePng(p))).toEqual(p)
  })

  it('are read whatever way their rows are told', () => {
    const { data } = readPng(filtered())
    const row = (y: number) => [0, 1, 2].flatMap((x) => [...data.subarray((y * 3 + x) * 4, (y * 3 + x) * 4 + 3)])
    expect(row(0)).toEqual([10, 20, 30, 40, 50, 60, 70, 80, 90])
    expect(row(1)).toEqual([10, 20, 30, 15, 25, 35, 9, 26, 37])
    expect(row(2)).toEqual([11, 22, 33, 19, 30, 41, 16, 34, 46])
    expect(row(3)).toEqual([14, 20, 25, 25, 34, 42, 29, 43, 53])
    expect(row(4)).toEqual([17, 21, 29, 26, 39, 51, 31, 49, 58])
  })

  it('of another kind are refused', () => {
    expect(() => readPng(Buffer.from('nothing of the kind'))).toThrow(/not a PNG/)
  })
})

describe('two pictures side by side', () => {
  const grey = picture(10, 10, () => [100, 100, 100, 255])

  it('are nothing apart when they are the same', () => {
    expect(compare(grey, grey)).toMatchObject({ mean: 0, max: 0, far: 0 })
  })

  it('tell how much, how far at most, and how many points are far', () => {
    const other = picture(10, 10, (i) => (i === 0 ? [130, 100, 100, 255] : i === 1 ? [108, 100, 100, 255] : [100, 100, 100, 255]))
    const { mean, max, far } = compare(grey, other)
    expect(mean).toBeCloseTo(38 / 300)
    expect(max).toBe(30)
    expect(far).toBe(0.01)
  })

  it('of two sizes are as far apart as can be', () => {
    expect(
      compare(
        grey,
        picture(5, 5, () => [100, 100, 100, 255]),
      ),
    ).toMatchObject({ far: 1, picture: null })
  })
})

describe('the command', () => {
  const dir = mkdtempSync(join(tmpdir(), 'shots-diff-'))
  afterAll(() => rmSync(dir, { recursive: true, force: true }))
  const folder = (name: string, shots: Record<string, number>) => {
    mkdirSync(join(dir, name))
    for (const [shot, grey] of Object.entries(shots)) writeFileSync(join(dir, name, `${shot}.png`), writePng(picture(8, 8, () => [grey, grey, grey, 255])))
    return join(dir, name)
  }
  const run = (...args: string[]) => spawnSync(process.execPath, ['tools/shots-diff.mjs', ...args, '--out', join(dir, 'out')], { encoding: 'utf8' })

  it('passes the same pictures and fails a changed colour and a lost one', () => {
    const before = folder('before', { a: 10, b: 20 })
    expect(run(before, folder('same', { a: 10, b: 20 })).status).toBe(0)
    const changed = run(before, folder('after', { a: 10, b: 29 }))
    expect(changed.status).toBe(1)
    expect(changed.stdout).toMatch(/ok +a[\s\S]*APART b/)
    expect(readFileSync(join(dir, 'out/index.html'), 'utf8')).toContain('1 of 2 apart')
    expect(run(before, folder('fewer', { a: 10 })).stdout).toContain('only before')
    expect(run(before, join(dir, 'nowhere')).status).toBe(2)
  })
})
