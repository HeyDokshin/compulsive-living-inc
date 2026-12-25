/**
 * What happens by chance on the island comes from `api.random` (the island's seed, saved with it). `Math.random` is
 * left for what only decorates a frame: sparks, a bird's turn, a sound's pitch. The files that use it are listed
 * with how often; a file may use it less, never more, and a new file not at all without being added here on purpose.
 */
import { readFileSync } from 'node:fs'
import { relative } from 'node:path'
import { expect, it } from 'vitest'
import { ROOT, SRC, walkTs } from './sources'

/** Decoration only: wildlife of a frame (bugs, fish shadows), weather and sky, sounds, gestures, picked lines. */
const LOOKS: Record<string, number> = {
  'src/plugins/ambience/index.ts': 5,
  'src/plugins/ambience/music.ts': 1,
  'src/plugins/bugs/index.ts': 27,
  'src/plugins/cutscene/index.tsx': 6,
  'src/plugins/decor/index.ts': 2,
  'src/plugins/events/index.tsx': 1,
  'src/plugins/expeditions/index.tsx': 1,
  'src/plugins/faces/index.ts': 2,
  'src/plugins/fishing/index.ts': 15,
  'src/plugins/garden/index.ts': 1,
  'src/plugins/items/ground.ts': 2,
  'src/plugins/museum/curator.tsx': 1,
  'src/plugins/nature/index.ts': 1,
  'src/plugins/night/index.ts': 5,
  'src/plugins/rooms/index.ts': 4,
  'src/plugins/seasons/index.ts': 8,
  'src/plugins/shop/counter.tsx': 1,
  'src/plugins/shop/keeper.ts': 1,
  'src/plugins/sky/index.ts': 6,
  'src/plugins/terrain/index.ts': 1,
  'src/plugins/villagers/commands.ts': 1,
  'src/plugins/voices/index.ts': 2,
  'src/plugins/wardrobe/index.tsx': 2,
  'src/plugins/weather/index.tsx': 3,
  'src/plugins/weather/live.ts': 1,
  'src/plugins/weather/particles.ts': 12,
  'src/plugins/weather/precipitation.ts': 6,
}

/** What the list held when it was last made shorter: the files on it, and their uses added up. Both only go down. */
const LISTED = 27
const USES = 118

const uses = new Map<string, number>()
for (const dir of ['plugins', 'shared']) {
  for (const f of walkTs(`${SRC}/${dir}`)) {
    const n = readFileSync(f, 'utf8').match(/Math\.random/g)?.length ?? 0
    if (n) uses.set(relative(ROOT, f), n)
  }
}

it('no plugin takes more chances from Math.random than it did', () => {
  const more = [...uses]
    .filter(([f, n]) => n > (LOOKS[f] ?? 0))
    .map(([f, n]) => `${f}: ${n} (allowed ${LOOKS[f] ?? 0}) — use api.random for what happens on the island`)
  expect(more).toEqual([])
})

it('lowers the counts as files stop using it', () => {
  const stale = Object.entries(LOOKS)
    .filter(([f, n]) => (uses.get(f) ?? 0) < n)
    .map(([f, n]) => `${f}: ${uses.get(f) ?? 0} now, the list says ${n}`)
  expect(stale).toEqual([])
})

it('adds no file to the list, and no use to a file on it', () => {
  // (exactly: a pin above the list would leave room to add as much)
  expect(Object.keys(LOOKS).length, 'the list only gets shorter; then lower LISTED too').toBe(LISTED)
  expect(
    Object.values(LOOKS).reduce((a, b) => a + b, 0),
    'this only goes down: when a file takes fewer chances, lower USES to the sum',
  ).toBe(USES)
})
