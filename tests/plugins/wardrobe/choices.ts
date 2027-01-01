/** All that the atelier offers, and the models it is about: as the content has them. */
import JSON5 from 'json5'
import { BuildLimitsSchema, faceAllows as allowsOf, limitsOf } from '../../../src/engine/models/build'
import { ModelDefSchema, type ModelDef } from '../../../src/engine/models/defs'
import { MarkDefSchema } from '../../../src/engine/models/markDefs'
import { OptionSchema, stockOf, type WardrobeOption } from '../../../src/plugins/wardrobe/options'
import { repoText } from '../../helpers/content'

const entries = (path: string) => JSON5.parse(repoText(`content/${path}.json5`)) as Array<{ id: string }>

export const OPTIONS: WardrobeOption[] = ['wardrobe', 'workshops'].flatMap((pack) => entries(`${pack}/wardrobe.options`)).map((o) => OptionSchema.parse(o))
export const MODELS = new Map<string, ModelDef>(
  ['player', 'villagers', 'worn', 'wardrobe'].flatMap((pack) => entries(`${pack}/models`)).map((m) => [m.id, ModelDefSchema.parse(m) as ModelDef]),
)
export const LOOKS = OPTIONS.filter((o) => o.kind === 'look')
export const THINGS = OPTIONS.filter((o) => o.kind === 'thing')
export const headsFor = (id: string) => (MODELS.get(id)?.skinned?.heads ?? []).filter((head) => MODELS.has(head))
export const MARKS = entries('core/marks').map((m) => MarkDefSchema.parse(m))
const LIMITS = BuildLimitsSchema.parse({})
const skinnedOf = (id: string) => MODELS.get(id)?.skinned
export const faceAllows = (id: string) => (skinnedOf(id) ? allowsOf(skinnedOf(id)!) : null)
export const buildLimits = (id: string) => (skinnedOf(id) ? limitsOf(skinnedOf(id)!, LIMITS) : null)
export const STOCK = stockOf(OPTIONS, { get: (id) => MODELS.get(id), headsFor, faceAllows, buildLimits, marks: MARKS })
export const bodyIn = STOCK.bodyOf
