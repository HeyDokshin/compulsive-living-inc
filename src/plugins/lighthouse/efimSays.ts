/** Which words Efim has now (pure, tested in tests/plugins/lighthouse/efim-says.test.ts), and what of him can be set. */
import { z, type RegistryEntry } from '@sdk'
import { MOST_TEMPO } from '@shared/idle'

export const Efim = z
  .object({
    /** How far from the door he may stand at the most (cells). */
    from: z.number().int().min(1).max(20).default(7),
    /** So near the middle of the island (cells) the way from the door is no longer looked after. */
    inland: z.number().int().min(1).max(60).default(14),
    /** He looks at whoever comes this near (blocks), and turns so fast (radians a second). */
    looks: z.number().min(0).max(20).default(5).meta({ step: 0.5 }),
    turns: z.number().min(0.2).max(20).default(5).meta({ step: 0.1 }),
    /** What he does more or less than others with nothing to do: he is slow, and has an eye on the sky and the sea. */
    habits: z
      .object({ tempo: z.number().min(0).max(MOST_TEMPO).optional(), moves: z.record(z.string(), z.number().min(0)).optional() })
      .default({ tempo: 0.8, moves: { skyward: 2, peer: 1.8, rock: 1.6, stretch: 0.6, yawn: 1.4 } }),
  })
  .prefault({})

export interface EfimLine extends RegistryEntry {
  /** A text key. */
  text: string
  when?: { hours?: [number, number]; weather?: string[]; seasons?: string[] }
}

export interface Moment {
  /** The hour of light (the sun rises at 6 and sets at 18). */
  hour: number
  weather: string | null
  season: string
  /** The day: each begins with other words. */
  day: number
}

const within = ([from, to]: [number, number], hour: number) => (from <= to ? hour >= from && hour < to : hour >= from || hour < to)

const fits = ({ when }: EfimLine, now: Moment) =>
  (!when?.hours || within(when.hours, now.hour)) &&
  (!when?.weather || (now.weather !== null && when.weather.includes(now.weather))) &&
  (!when?.seasons || when.seasons.includes(now.season))

/**
 * The next of the lines that fit: words for the moment before those for any, and none again (`said`, the latest last)
 * before all the others have been. Marks it as said.
 */
export function nextLine(lines: readonly EfimLine[], now: Moment, said: string[]): EfimLine | null {
  const fit = lines.filter((l) => fits(l, now))
  if (!fit.length) return null
  let fresh = fit.filter((l) => !said.includes(l.id))
  if (!fresh.length) {
    const last = said.at(-1)
    for (const l of fit) if (l.id !== last || fit.length === 1) said.splice(0, said.length, ...said.filter((id) => id !== l.id))
    fresh = fit.filter((l) => !said.includes(l.id))
  }
  const own = fresh.filter((l) => l.when)
  const pool = own.length ? own : fresh
  const line = pool[now.day % pool.length]!
  said.push(line.id)
  return line
}
