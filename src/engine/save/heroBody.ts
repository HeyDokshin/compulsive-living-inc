/**
 * The hero of a save from when one could be put together from pieces (a head, garments and shoes on the rig): the
 * ready-made body with hair nearest to his, in his colours and cloths, with the nearest of what he wore. Pure.
 */
import type { Finish } from '../items/finish'
import { WEAR, type WearSlot } from '../models/defs'

interface OldHero {
  skin?: string
  palette?: Record<string, string>
  clothing?: Record<string, Finish>
  parts?: Record<string, string>
  face?: Record<string, unknown>
}

const BOY = 'player:boy'
/** A beard and a moustache say more of a face than the hair does. */
const BY_FACE: Record<string, string> = { 'wardrobe:facial_beard': 'player:sailor', 'wardrobe:facial_mustache': 'player:professor' }
const BY_HAIR: Record<string, string> = {
  'wardrobe:head_grandpa': 'player:professor',
  'wardrobe:head_topbun': 'player:maggie',
  'core:chibi_head_bob': 'player:maggie',
  'core:chibi_head_long': 'player:maggie',
  'core:chibi_head_buns': 'player:curly',
  'core:chibi_head_curly': 'player:curly',
}
/** The body whose overalls are its trousers too. */
const OVERALLS = 'player:curly'
/** What of a body's own is dyed as his hats and scarves were (`a`), and which of them has to have been on for that. */
const OWN: Record<string, string> = { 'player:maggie': 'hat', 'player:sailor': 'hat', 'player:curly': 'neck' }
/** Where a body has no place for a thing (it has one of its own there): put on, it would lie in the save unseen, with no way to take it off. */
const NO_PLACE: Record<string, readonly WearSlot[]> = {
  'player:maggie': ['hat'],
  'player:sailor': ['hat'],
  'player:professor': ['glasses'],
  'player:curly': ['wrap', 'neck'],
}
/** Now worn in place of a piece of the rig, and the letter that coloured the piece. */
const WORN: Record<string, { slot: WearSlot; model: string; by?: string }> = {
  'wardrobe:hat_knit_beanie': { slot: 'hat', model: 'worn:knit_cap', by: 'a' },
  'wardrobe:hat_postman': { slot: 'hat', model: 'worn:captain_cap', by: 'a' },
  'wardrobe:hat_chef': { slot: 'hat', model: 'worn:chef_hat' },
  'wardrobe:hat_bow': { slot: 'hat', model: 'worn:headband', by: 'a' },
  'core:chibi_head_beanie': { slot: 'hat', model: 'worn:knit_cap', by: 't' },
  'core:chibi_head_beret': { slot: 'hat', model: 'worn:beret', by: 't' },
  'wardrobe:glasses_round': { slot: 'glasses', model: 'worn:round_glasses' },
  'wardrobe:neck_scarf_cozy': { slot: 'wrap', model: 'wardrobe:neck_scarf_cozy', by: 'k' },
  'wardrobe:neck_scarf_striped': { slot: 'wrap', model: 'wardrobe:neck_scarf_striped', by: 'k' },
  'wardrobe:neck_bowtie': { slot: 'neck', model: 'worn:bow', by: 'k' },
  'workshops:smock': { slot: 'neck', model: 'worn:kerchief', by: 't' },
  'workshops:cape': { slot: 'neck', model: 'worn:kerchief', by: 't' },
  'core:chibi_backpack': { slot: 'bag', model: 'worn:backpack', by: 'a' },
  'wardrobe:bag_backpack': { slot: 'bag', model: 'worn:backpack' },
  'wardrobe:bag_satchel': { slot: 'bag', model: 'worn:satchel' },
}
/** What was worn, the later giving way to what is on already: a scarf is in the place of a kerchief, a hat in that of a cap with hair. */
const PIECES = ['hat', 'head', 'glasses', 'neck', 'top', 'bag'] as const
const PLACE: Record<WearSlot, string> = { hat: 'head', glasses: 'eyes', wrap: 'neck', neck: 'neck', bag: 'back', ears: 'ears', back: 'back' }

export function heroBody({ palette = {}, clothing = {}, parts = {}, face, ...model }: OldHero): object {
  // (a ready-made body had the rig's palette, cloths and parts under it unseen: they are not for it)
  if (model.skin) return model
  const on = (part: string) => (parts[part] ?? 'none') !== 'none'
  const skin = BY_FACE[parts.facial ?? ''] ?? BY_HAIR[parts.head ?? ''] ?? BOY
  const colors: Record<string, string> = {}
  const cloths: Record<string, Finish> = {}
  const wear: Record<string, string> = {}
  const color = (channel: string, hex?: unknown) => void (typeof hex === 'string' && (colors[channel] = hex))
  const cloth = (channel: string, finish?: Finish) => void (finish && (cloths[channel] = finish))

  for (const channel of ['h', 's', 't', 'p', 'o']) color(channel, palette[channel])
  color('e', palette.e ?? face?.eyeColor)
  cloth('t', clothing.top)
  cloth('p', clothing.legL)
  cloth('o', clothing.shoeL)
  // (a coat he had not on would come out of nowhere)
  if (on('outer')) {
    color('u', palette.u)
    cloth('u', clothing.outer)
  } else if (skin === OVERALLS) {
    color('u', palette.p)
    cloth('u', clothing.legL)
  }
  const own = OWN[skin]
  if (own && on(own)) {
    color('a', palette.a)
    cloth('a', clothing[own])
  }

  const taken = new Set<string>()
  for (const part of PIECES) {
    const it = WORN[parts[part] ?? (part === 'bag' ? 'core:chibi_backpack' : '')]
    if (!it || taken.has(PLACE[it.slot]) || NO_PLACE[skin]?.includes(it.slot)) continue
    taken.add(PLACE[it.slot])
    wear[it.slot] = it.model
    if (it.by) color(WEAR[it.slot].key, palette[it.by])
    if (part !== 'top' && part !== 'head') cloth(it.slot, clothing[part])
  }
  return { ...model, skin, palette: colors, clothing: cloths, wear }
}
