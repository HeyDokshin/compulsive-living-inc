/** What one can do inside the museum: look at whoever is in a case (one after another, where a cell has several), talk to the curator. */
import { t, type Entity, type PluginApi } from '@sdk'
import { overDesk } from '@shared/seatedKeeper'
import type { HallConfig } from './hallConfig'
import type { Shown } from './onShow'

/** Whose shape it is that is still waiting, by kind. */
const WAITING: Record<string, string> = { fish: 'mus.wait.fish', bug: 'mus.wait.bug', fossil: 'mus.wait.fossil', mineral: 'mus.wait.mineral' }

export function setupLooking(
  api: PluginApi,
  cfg: HallConfig,
  opts: {
    inside: () => boolean
    /** Everyone with a place at a cell of the world; null: no case there. */
    at: (x: number, z: number) => readonly Shown[] | null
    /** Mira, if she is at the desk. */
    curator: () => Entity | null
    onDesk: (actor: Entity) => void
  },
): void {
  /** The cell looked at last, and how many times: each look shows the next one there. */
  const last = { x: NaN, z: NaN, looks: 0 }
  const lookedAt = (x: number, z: number): Shown | null => {
    const all = opts.at(x, z)
    if (!all?.length) return null
    let here = 0
    for (const s of all) if (s.here) here++
    if (!here) return all[0]!
    let skip = last.x === x && last.z === z ? last.looks % here : 0
    for (const s of all) if (s.here && skip-- === 0) return s
    return all[0]!
  }
  const interactions = api.registry('interactions')
  interactions.register({
    id: 'museum:look',
    block: '#museum:displays',
    priority: 60,
    anim: 'none',
    label: (ctx) => {
      const s = lookedAt(ctx.x, ctx.z)
      if (s?.artifact) return s.here ? t('mus.artifact_look', { name: t(s.artifact.def.title) }) : t('mus.artifact_empty')
      if (s?.thematic) return t(s.here ? 'Экспозиция: {name}' : 'Витрина: {name}', { name: t(s.thematic.title) })
      if (s?.archive && s.species) return t('Архив: {name}', { name: t(s.species.name) })
      if (!s?.species) return t('Пустая витрина')
      return s.here ? t('Посмотреть: {name}', { name: t(s.species.name) }) : t('Тут кого-то ждут')
    },
    when: (ctx) => opts.inside() && !!opts.at(ctx.x, ctx.z),
    run: (ctx) => {
      const s = lookedAt(ctx.x, ctx.z)
      last.looks = !s?.here ? 0 : last.x === ctx.x && last.z === ctx.z ? last.looks + 1 : 1
      last.x = ctx.x
      last.z = ctx.z
      const story = (text: string) => void api.ui.toast(text, { ms: cfg.storyToastMs })
      if (s?.artifact) {
        const { def, chain, found } = s.artifact
        return story(found ? `${t(def.title)}. ${t(def.lore)}` : t('mus.artifact_hint', { chain: t(chain) }))
      }
      if (s?.thematic) {
        const title = t(s.thematic.title)
        const about = t(s.thematic.curatorText)
        return story(s.here && s.species ? `${title} — ${t(s.species.name)}. ${about}` : `${title}. ${about} ${t('Подарите подходящий экспонат у стойки.')}`)
      }
      if (s?.archive && s.species) return story(`${t(s.archive.title)} — ${t(s.species.name)}. ${t(s.archive.curatorNote)}`)
      const about = s?.here
        ? `${t(s.species!.name)}. ${t(s.species!.description ?? '')}`
        : t((s?.species && WAITING[s.species.kind]) ?? 'Здесь пока пусто. Подарите музею находку у стойки.')
      api.ui.toast(about, { ms: cfg.plainToastMs })
    },
  })
  const ask = { priority: 60, anim: 'none', sound: 'ui:pop', run: (ctx: { actor: Entity }) => opts.onDesk(ctx.actor) } as const
  interactions.register({
    id: 'museum:desk',
    block: '#museum:desks',
    label: () => t(opts.curator() ? 'Поговорить со смотрительницей' : 'mus.desk'),
    when: () => opts.inside(),
    ...ask,
  })
  interactions.register({ id: 'museum:curator', label: 'Поговорить со смотрительницей', ...overDesk(opts.curator), ...ask })
}
