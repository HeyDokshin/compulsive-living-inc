/** What there is to choose from in the atelier: the entries of `wardrobe:options`, and what of it there is here (the pages: `pages.ts`). */
import { Dye, PATCHES, WEAR, z, type BuildLimits, type FaceAllows, type MarkDef, type ModelDef, type Patch, type RegistryEntry, type WearSlot } from '@sdk'

const Entry = { id: z.string(), tags: z.array(z.string()).optional() }
const Kind = z.enum(['people', 'animals'])
/** Heads go from people to people and from animals to animals. */
export type Kind = z.infer<typeof Kind>
export const OptionSchema = z.discriminatedUnion('kind', [
  /** A ready-made character: a skinned model, `of` people or animals. */
  z.looseObject({
    ...Entry,
    kind: z.literal('look'),
    name: z.string(),
    skin: z.string(),
    of: Kind.default('people'),
    /** The colours it comes in, by channel, where they are not those of its file (a neighbour has it too). */
    palette: z.record(z.string(), Dye).default({}),
    /** What its channels are called, where that is not what the page calls them. */
    names: z.record(z.string(), z.string()).default({}),
  }),
  /** A colour for a channel (`h` hair, `s` skin, `e` eyes, `t` `u` `p` `o` clothes, `a` a hat or a scarf of the body's own, and all that is put on; `patch`: a patch; `mark`: what is drawn on a face); `fur`: for fur of that channel, and nothing else. */
  z.looseObject({ ...Entry, kind: z.literal('color'), channel: z.string(), color: z.string(), fur: z.boolean().default(false) }),
  /** A thing put on, in its slot; without a model: nothing there. `for`: only they can wear it. */
  z.looseObject({
    ...Entry,
    kind: z.literal('thing'),
    name: z.string(),
    slot: z.enum(Object.keys(WEAR) as [WearSlot, ...WearSlot[]]),
    model: z.string().optional(),
    for: Kind.optional(),
  }),
])
export type WardrobeOption = RegistryEntry & z.infer<typeof OptionSchema>
export type Look = Extract<WardrobeOption, { kind: 'look' }>
export type Thing = Extract<WardrobeOption, { kind: 'thing' }>

/** Slots that are one place on the body: what is put on there takes the place of what was. */
export const PLACES: ReadonlyArray<readonly WearSlot[]> = [['hat'], ['glasses'], ['ears'], ['wrap', 'neck'], ['bag', 'back']]
export const placeOf = (slot: WearSlot) => PLACES.find((slots) => slots.includes(slot))!

/** What of a character put together (a body, and the head on it) can be changed. */
export interface Body {
  readonly kind: Kind
  /** The colours of the files, by the channels that dye them. */
  readonly colors: Readonly<Record<string, string>>
  /** The colours it comes in: those of the files, but for what is said of its looks. */
  readonly ready: Readonly<Record<string, string>>
  /** Whose each channel is: the character the head is of, or the one the body is of. */
  readonly from: Readonly<Record<string, string>>
  /** The channels that are fur. */
  readonly fur: ReadonlySet<string>
  readonly names: Readonly<Record<string, string>>
  /** Where things can be put on it (none where one of its own is in the file). */
  readonly slots: readonly WearSlot[]
  /** Where a patch can be sewn on its clothes. */
  readonly patches: readonly Patch[]
  /** How far its build and its face go, and what of the face can be another; null: nothing of it can. */
  readonly limits: BuildLimits | null
  readonly allows: FaceAllows | null
  /** So many lashes to an eye it is made with. */
  readonly lashes: number
  /** What can be drawn on its face, in the order it is offered. */
  readonly marks: readonly MarkDef[]
}

/** The channels of a trunk: whatever of them comes up to a head (a hood, a collar) stays when that goes. */
const TRUNK = ['t', 'u', 'p', 'o']
const ON_HEAD: readonly WearSlot[] = ['hat', 'glasses', 'ears']
/** What reaches so far over or under the neck (the file's units) is of the head, or of the body. */
const NEAR_NECK = 0.12

type Skinned = NonNullable<ModelDef['skinned']>
/** The channels to be seen on the head of a character, and on the body under it. */
function sides({ neck, surfaces = [] }: Skinned): { head: Set<string>; body: Set<string> } {
  const level = neck ? neck.ring.reduce((sum, [, y]) => sum + y, 0) / neck.ring.length : 0
  const head = new Set<string>()
  const body = new Set<string>()
  for (const { dye, from = -Infinity, to = Infinity } of surfaces) {
    if (!dye) continue
    if (!TRUNK.includes(dye) && to > level + NEAR_NECK) head.add(dye)
    if (!neck || from < level - NEAR_NECK || TRUNK.includes(dye)) body.add(dye)
  }
  return { head, body }
}

/** What there is to dress in: all that is offered and has its model here. */
export interface Stock {
  readonly options: readonly WardrobeOption[]
  readonly looks: readonly Look[]
  bodyOf(skin: string, head?: string): Body
  /** Whose heads can be on this body, its own first. */
  headsOf(skin: string): readonly string[]
  /** Is there a place on it for this thing, and is it for them? */
  wears(body: Body, thing: Thing): boolean
}

export interface Models {
  get(id: string): ModelDef | undefined
  /** Whose heads a body takes, its own not among them. */
  headsFor(id: string): readonly string[]
  /** What of a head's face can be another, how far a body goes, and all marks there are (`api.render.models`). */
  faceAllows(id: string): FaceAllows | null
  buildLimits(id: string): BuildLimits | null
  readonly marks: readonly MarkDef[]
}

export function stockOf(all: readonly WardrobeOption[], models: Models): Stock {
  const has = (o: WardrobeOption) => o.kind === 'color' || (o.kind === 'look' ? !!models.get(o.skin)?.skinned : !o.model || !!models.get(o.model))
  const options = all.filter(has)
  const looks = options.filter((o) => o.kind === 'look')
  const named = models.marks.filter((m) => m.name)
  const lookOf = (skin: string) => looks.find((o) => o.skin === skin)
  const headsOf = (skin: string) => {
    const kind = lookOf(skin)?.of
    const taken = models.headsFor(skin)
    return [skin, ...looks.flatMap((o) => (o.of === kind && o.skin !== skin && taken.includes(o.skin) ? [o.skin] : []))]
  }
  return {
    options,
    looks,
    headsOf,
    wears: ({ kind, slots }, thing) => slots.includes(thing.slot) && (thing.for ?? kind) === kind,
    bodyOf(skin, head = skin) {
      const colors: Record<string, string> = {}
      const ready: Record<string, string> = {}
      const from: Record<string, string> = {}
      const names: Record<string, string> = {}
      const fur = new Set<string>()
      const add = (channel: string, color: string, of: string, furry = false) => {
        if (channel in colors) return
        colors[channel] = color
        ready[channel] = lookOf(of)?.palette[channel] ?? color
        from[channel] = of
        if (furry) fur.add(channel)
        const name = lookOf(of)?.names[channel]
        if (name) names[channel] = name
      }
      const top = models.get(head)?.skinned
      const trunk = models.get(skin)?.skinned
      const { eyes } = top ?? {}
      if (eyes?.drawn) add('e', eyes.iris ?? eyes.color, head)
      const addAll = (def: Skinned | undefined, side: 'head' | 'body', of: string) => {
        const seen = def && sides(def)[side]
        for (const s of def?.surfaces ?? []) if (s.dye && seen!.has(s.dye)) add(s.dye, s.color, of, s.is === 'fur')
      }
      addAll(top, 'head', head)
      addAll(trunk, 'body', skin)
      const slotsOf = (def: Skinned | undefined, onHead: boolean) =>
        (def?.attachment ?? []).flatMap((fit) => (!fit.own && ON_HEAD.includes(fit.slot) === onHead ? [fit.slot] : []))
      const allows = models.faceAllows(head)
      return {
        kind: lookOf(head)?.of ?? 'people',
        colors,
        ready,
        from,
        fur,
        names,
        slots: [...slotsOf(top, true), ...slotsOf(trunk, false)],
        patches: PATCHES.filter((p) => trunk?.patches?.[p]),
        limits: models.buildLimits(skin),
        allows,
        lashes: eyes?.lashes ?? 0,
        marks: allows?.marks ? named.filter((m) => m.color !== 'skin' || allows.pale) : [],
      }
    },
  }
}
