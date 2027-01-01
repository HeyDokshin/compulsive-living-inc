/** Somebody at random, but for what is locked. Pure. */
import { colorGap, WEAR, type Cloth } from '@sdk'
import { bodyIn, type Change, type Model } from './dress'
import { BROW_SHAPES, BUILD, MADE, type Mark } from './own'
import { PLACES, type Body, type Stock, type Thing } from './options'
import { partOf, type Part } from './pages'

interface Dice {
  stock: Stock
  random: () => number
  /** How often a thing is on in a place for one (0…1). */
  things: number
  /** How often each of these is their own (0…1): the height, the head, the girth, the eyes, the brows, something drawn on the face. */
  own?: number
  /** Whom they are not to be taken for: a coat is no nearer to that of a neighbour with the same head than `coat` (0…1). */
  neighbours?: ReadonlyArray<{ skin: string; colors: Readonly<Record<string, string>> }>
  coat?: number
  now: Model
  /** What stays as it is: the face with its head, the clothes with their body, each in its colours. */
  locked?: ReadonlySet<Part>
}

/**
 * A body, a head it takes, a colour for each of their channels, now and then a thing. What is locked stays, so only what
 * goes with it and has a place for all of it comes.
 */
export function anyone({ stock, random, things, now, own: chance = 0, neighbours = [], coat = 0, locked = new Set() }: Dice): Change {
  const { options, looks, headsOf, bodyOf, wears } = stock
  const pick = <T>(list: readonly T[]): T | undefined => list[Math.floor(random() * list.length)]
  const before = bodyIn(stock, now)
  const worn = before.slots.filter((slot) => now.wear?.[slot])
  const held = Object.keys(before.colors).filter((c) => locked.has(partOf(c, before)))
  const dyed = held.filter((c) => now.palette?.[c] || now.clothing?.[c])
  const stays = (c: string, body: Body) => c in body.colors && partOf(c, body) === partOf(c, before)
  const kept = (locked.has('things') ? worn : []).map((slot) => ({
    slot,
    thing: options.find((o): o is Thing => o.kind === 'thing' && o.slot === slot && o.model === now.wear![slot]),
  }))
  /** Is there a place on it for what is locked, is it for them, and can they be built so? */
  const holds = (body: Body) =>
    dyed.every((c) => stays(c, body)) &&
    kept.every(({ slot, thing }) => (thing ? wears(body, thing) : body.slots.includes(slot))) &&
    (!locked.has('build') || builds(now.build, body))
  const [ref = '', top = ref] = [now.ref, now.head]
  // (who first, then whose head: each of them comes as often as the others)
  const bodies = locked.has('clothes') ? [ref] : looks.map((o) => o.skin)
  const sets = bodies.flatMap((skin) => {
    const heads = headsOf(skin).filter((head) => (!locked.has('face') || head === top) && holds(bodyOf(skin, head)))
    return heads.length ? [{ skin, heads }] : []
  })
  const set = pick(sets) ?? { skin: ref, heads: [top] }
  const skin = set.skin
  if (!skin) return {}
  const head = pick(set.heads)!
  const body = bodyOf(skin, head)
  const palette: Record<string, string> = {}
  const clothing: Record<string, Cloth> = {}
  const wear: Record<string, string> = {}
  for (const [channel, own] of Object.entries(body.colors)) {
    if (held.includes(channel) && stays(channel, body)) {
      // (undyed it has the colour of its file: on another body that is a dye)
      const color = now.palette?.[channel] ?? before.colors[channel]
      if (color && color !== own) palette[channel] = color
      const cloth = now.clothing?.[channel]
      if (cloth) clothing[channel] = cloth
      continue
    }
    // (brows are of the hair)
    if (channel === 'b') continue
    const furry = body.fur.has(channel)
    const like = furry ? neighbours.filter((v) => v.skin === head).map((v) => v.colors[channel] ?? own) : []
    const o = pick(
      options.filter(
        (c) => c.kind === 'color' && c.channel === channel && c.fur === furry && like.every((theirs) => colorGap(c.color as string, theirs) >= coat),
      ),
    )
    const color = o ? (o.color as string) : body.ready[channel]!
    if (color !== own) palette[channel] = color
  }
  // (a patch is sewn on the clothes)
  if (locked.has('clothes')) for (const patch of body.patches) if (now.clothing?.[patch]) clothing[patch] = now.clothing[patch]
  if (locked.has('things')) {
    for (const slot of worn) {
      wear[slot] = now.wear![slot]!
      const { key } = WEAR[slot]
      if (now.palette?.[key]) palette[key] = now.palette[key]
      if (now.clothing?.[slot]) clothing[slot] = now.clothing[slot]
    }
  } else
    for (const place of PLACES) {
      if (random() >= things) continue
      const o = pick(options.filter((t): t is Thing => t.kind === 'thing' && !!t.model && place.includes(t.slot) && wears(body, t)))
      if (o) wear[o.slot] = o.model!
    }
  const rare = () => random() < chance
  const build = locked.has('build')
    ? now.build
    : Object.fromEntries(BUILD.flatMap((of) => (rare() ? [[of, between(random, body.limits?.[of], MADE[of])]] : [])))
  const face: NonNullable<Change['face']> = {}
  let marks: readonly Mark[] | undefined
  if (locked.has('face')) {
    Object.assign(face, now.face)
    marks = now.marks
  } else {
    if (rare()) face.eyes = between(random, body.limits?.eyes, MADE.eyes)
    const shape = rare() ? pick(BROW_SHAPES) : undefined
    if (shape) Object.assign(face, { browArch: shape.arch, browTilt: shape.tilt })
    const mark = rare() ? pick(body.marks) : undefined
    if (mark) marks = [{ id: mark.id }]
  }
  return { skin, ...(head === skin ? {} : { head }), palette, clothing, wear, build, face, marks }
}

/** Can this body be built so? */
const builds = (build: Model['build'], { limits }: Body): boolean =>
  BUILD.every((of) => {
    const size = build?.[of] ?? MADE[of]
    return size >= (limits?.[of].least ?? MADE[of]) && size <= (limits?.[of].most ?? MADE[of])
  })

/** Somebody at random goes so far of the way to the ends of what there is. */
const GENTLE = 0.5
/** A size between the ends, as often on either side of how it is made. */
function between(random: () => number, ends: { least: number; most: number } | undefined, made: number): number {
  const to = random() * 2 - 1
  const end = (to < 0 ? ends?.least : ends?.most) ?? made
  return Math.round((made + (end - made) * Math.abs(to) * GENTLE) * 100) / 100
}
