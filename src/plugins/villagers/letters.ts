/** Letters from the neighbours: thanks, news of a friendship, a goodbye, sometimes with a present inside. */
import type { PluginApi } from '@sdk'
import type { VillagersConfig } from './config'
import { letterGifts } from './letterGifts'
import type { VillagerRegistries } from './registries'
import { endings, fill, hearts, lettersDue, pickLine, type LetterTopic, type Situation } from './talk'
import type { Resident, VillagerDef, VillagerState } from './types'

interface Deps extends Pick<VillagerRegistries, 'defs' | 'personalities' | 'lines'> {
  cfg: VillagersConfig
  state: { readonly value: VillagerState }
  situation: (v: VillagerDef, r: Resident) => Situation
}

export function setupLetters(api: PluginApi, { cfg, defs, personalities, lines, state, situation }: Deps) {
  /** Something from what they like to give (their character's `gives`), or nothing. */
  const somethingFrom = (v: VillagerDef): string | undefined => {
    const items = api.registry('items')
    const tags = personalities.get(v.personality)?.gives ?? []
    const pool = letterGifts(items, tags, cfg.letterSkip)
    return pool[Math.floor(Math.random() * pool.length)]?.id
  }
  /** A letter from a neighbour: a line for the topic, signed, maybe with a present inside. */
  const write = (v: VillagerDef, r: Resident, topic: LetterTopic | 'letter_farewell', gift: boolean, extra: Record<string, string | number> = {}) => {
    if (!api.services.find('mail:box')) return
    const line = pickLine(lines.all(), topic, situation(v, r), Math.random)
    if (!line) return
    const items = api.registry('items')
    const text = fill(line, {
      name: v.name,
      phrase: v.phrase,
      animal: v.animal,
      player: api.session.player || cfg.playerName,
      ...endings(v.she),
      hearts: hearts(r.points),
      level: cfg.levels[hearts(r.points)]!.toLowerCase(),
      ...extra,
    })
      // faces don't show on paper
      .replace(/\[\w+\]\s*/g, '')
    const present = gift ? somethingFrom(v) : undefined
    // a postscript about what's in the envelope
    const ps = present
      ? fill(pickLine(lines.all(), 'letter_ps', { ...situation(v, r), hour: 12 }, Math.random) ?? '{item} — тебе.', {
          item: items.get(present)?.name ?? present,
          phrase: v.phrase,
        })
      : ''
    api.services.find('mail:box')?.send({
      from: v.name,
      fromId: v.id,
      text: ps ? `${text}\n\nP. S. ${ps}` : text,
      ...(present ? { gift: { item: present, count: 1 } } : {}),
    })
    api.events.emit('villagers:wrote', { id: v.id, topic })
  }
  /** Morning post: thanks, news of a friendship, sometimes one friend just writes. */
  const morningPost = () => {
    const items = api.registry('items')
    const chatter =
      Math.random() < cfg.letterChance ? Object.keys(state.value.residents)[Math.floor(Math.random() * Object.keys(state.value.residents).length)] : undefined
    for (const [id, r] of Object.entries(state.value.residents)) {
      const v = defs.get(id)
      if (!v || r.leaving >= 0) continue
      for (const topic of lettersDue(r, id === chatter)) {
        const item = topic === 'letter_thanks' ? r.thanks : topic === 'letter_help' ? r.helped : undefined
        const gift = topic === 'letter_level' ? hearts(r.points) >= cfg.levelGiftFrom : Math.random() < cfg.letterGiftChance
        write(v, r, topic, gift, item ? { item: items.get(item)?.name ?? item } : {})
      }
      r.level = Math.max(r.level ?? 0, hearts(r.points))
      delete r.thanks
      delete r.helped
    }
  }
  return { write, morningPost }
}
