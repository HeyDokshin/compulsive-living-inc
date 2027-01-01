/**
 * What of a character is one's own beyond colours and clothes: how they are built, their eyes and brows, what is drawn on
 * their face; all of it held to what the body and the head there are can have. Pure.
 */
import { Dye, MOST_LASHES, MOST_MARKS } from '@sdk'
import type { Model } from './dress'
import type { Body } from './options'

export type Own = Pick<Model, 'build' | 'face' | 'marks'>
export type Mark = NonNullable<Model['marks']>[number]

export const BUILD = ['height', 'head', 'girth'] as const
const BROWS = ['browThick', 'browArch', 'browTilt'] as const
type Size = (typeof BUILD)[number] | (typeof BROWS)[number] | 'eyes'
/** Each as the model is made: said of nobody. */
export const MADE: Readonly<Record<Size, number>> = { height: 1, head: 1, girth: 1, eyes: 1, browThick: 1, browArch: 1, browTilt: 0 }

/** Shapes of brows to choose from (`browArch`, `browTilt`). */
export const BROW_SHAPES = [
  { id: 'made', name: 'Свои', arch: MADE.browArch, tilt: MADE.browTilt },
  { id: 'flat', name: 'Прямые', arch: 0.1, tilt: 0 },
  { id: 'round', name: 'Дугой', arch: 1.9, tilt: 0 },
  { id: 'soft', name: 'Домиком', arch: 1, tilt: -0.7 },
  { id: 'stern', name: 'Строгие', arch: 0.7, tilt: 0.6 },
] as const

const entriesOf = (v: unknown): Array<[string, unknown]> => (v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v) : [])
const isOne = <K extends string>(keys: readonly K[], key: string): key is K => (keys as readonly string[]).includes(key)

/** What of `raw` this body can have; `whole`: that is all there is in it. */
export function ownOf(raw: { [K in keyof Own]?: unknown }, { limits, allows, lashes, marks }: Body): { own: Own; whole: boolean } {
  let whole = true
  const held = (value: unknown, least: number, most: number): number | undefined => {
    const n = typeof value === 'number' && Number.isFinite(value) ? Math.min(most, Math.max(least, value)) : undefined
    if (n !== value) whole = false
    return n
  }
  const read = <T>(of: unknown, one: (key: string, value: unknown) => T | undefined): Record<string, T> | undefined => {
    const got: Record<string, T> = {}
    for (const [key, value] of entriesOf(of)) {
      const kept = value === undefined ? undefined : one(key, value)
      if (kept !== undefined) got[key] = kept
    }
    return Object.keys(got).length ? got : undefined
  }
  const strange = () => void (whole = false)
  const size = (key: Size, value: unknown) => {
    const n = held(value, limits?.[key].least ?? MADE[key], limits?.[key].most ?? MADE[key])
    return n === MADE[key] ? undefined : n
  }
  const build = read(raw.build, (key, value) => (isOne(BUILD, key) ? size(key, value) : void strange()))
  const face = read<string | number>(raw.face, (key, value) => {
    if (key === 'eyes' && allows?.eyes) return size(key, value)
    if (key === 'lashes' && allows?.lashes) {
      const n = held(value, 0, MOST_LASHES)
      return n === undefined || Math.round(n) === lashes ? undefined : Math.round(n)
    }
    if (isOne(BROWS, key) && allows?.brows) return size(key, value)
    const color = key === 'browColor' && allows?.brows ? Dye.safeParse(value).data : undefined
    return color ?? void strange()
  })
  const drawn = new Map<string, Mark>()
  for (const one of Array.isArray(raw.marks) ? (raw.marks as unknown[]) : []) {
    const { id, color, strength, side } = Object.fromEntries(entriesOf(one))
    const def = marks.find((m) => m.id === id)
    if (!def || drawn.has(def.id) || drawn.size >= MOST_MARKS) {
      whole = false
      continue
    }
    const dye = color === undefined || def.color === 'skin' ? undefined : Dye.safeParse(color).data
    if (dye !== color) whole = false
    const strong = strength === undefined ? undefined : held(strength, 0, 1)
    const at = def.on === 'cheek' && (side === 'left' || side === 'right' || side === 'both') ? side : undefined
    if (at !== side) whole = false
    drawn.set(def.id, { id: def.id, ...(dye ? { color: dye } : {}), ...(strong === undefined ? {} : { strength: strong }), ...(at ? { side: at } : {}) })
  }
  // (in the order they are offered: the same marks are the same picture, whichever came first)
  const all = marks.flatMap((m) => drawn.get(m.id) ?? [])
  return { own: { ...(build ? { build } : {}), ...(face ? { face } : {}), ...(all.length ? { marks: all } : {}) }, whole }
}

/** The colour their brows were given, whether the game draws them or they are of the picture. */
export const browOf = ({ palette, face }: Model): string | undefined => palette?.b ?? Dye.safeParse(face?.browColor).data
