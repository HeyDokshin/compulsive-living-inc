/** The `villagers` console command: who lives here, and ways to nudge them while testing. */
import type { Entity, PluginApi } from '@sdk'
import type { VillagersConfig } from './config'
import type { VillagerRegistries } from './registries'
import { hearts, MAX_POINTS } from './talk'
import type { Brain, Home, MoodDef, Npc, OutfitDef, Player, Resident, VillagerDef, VillagerState } from './types'

interface Deps extends Pick<VillagerRegistries, 'defs' | 'outfits'> {
  cfg: VillagersConfig
  state: { readonly value: VillagerState }
  touch: () => void
  resident: (id: string) => Resident | undefined
  npcOf: (id: string) => Npc | undefined
  homeOf: (id: string) => Home | undefined
  player: () => Player | undefined
  brains: Map<Entity, Brain>
  visits: { enter(actor: Entity, id: string): void }
  moveIn: (v: VillagerDef) => boolean
  newcomers: () => VillagerDef[]
  moodDefOf: (id: string) => MoodDef | undefined
  wornBy: (id: string) => string | undefined
  canWear: (v: VillagerDef, outfit: OutfitDef) => boolean
  applyOutfit: (npc: Entity, v: VillagerDef, outfitId?: string) => void
  morningPost: () => void
}

const OWN = 'своя одежда'

export function registerCommands(api: PluginApi, deps: Deps) {
  const {
    cfg,
    defs,
    outfits,
    state,
    touch,
    resident,
    npcOf,
    homeOf,
    player,
    brains,
    visits,
    moveIn,
    newcomers,
    moodDefOf,
    wornBy,
    canWear,
    applyOutfit,
    morningPost,
  } = deps
  api.commands.register({
    name: 'villagers',
    description:
      'Жители: villagers · villagers add [id] · villagers day (настроение и наряд дня) · villagers outfit <id> [наряд|own|random] · villagers friend <id> <очки> · villagers leave <id> · villagers visit [id] · villagers post',
    usage: '[add [id] | day | outfit [id] [outfit] | friend id points | leave id | visit [id] | post]',
    run: ([what, id, n]) => {
      if (what === 'add') {
        const v = id ? defs.get(id.includes(':') ? id : `villagers:${id}`) : newcomers()[0]
        if (!v || resident(v.id)) throw new Error('нет такого или уже живёт')
        if (!moveIn(v)) throw new Error('нет места для дома')
      }
      const full = id && (id.includes(':') ? id : `villagers:${id}`)
      if (what === 'day')
        return Object.entries(state.value.residents)
          .map(([rid]) => `${(defs.get(rid)?.name ?? rid).padEnd(10)} ${moodDefOf(rid)?.name ?? '—'} · ${outfits.get(wornBy(rid) ?? '')?.name ?? OWN}`)
          .join('\n')
      if (what === 'outfit') {
        if (!full)
          return outfits
            .all()
            .map((o) => `${o.id.padEnd(26)} ${o.name}`)
            .join('\n')
        const v = defs.get(full)
        const r = resident(full)
        const npc = npcOf(full)
        if (!v || !r || !npc) throw new Error('такой сосед здесь не живёт')
        if (n === 'own') {
          delete r.outfit
          delete r.today?.outfit
          applyOutfit(npc, v)
          touch()
          return `${v.name}: ${OWN}`
        }
        const allOutfits = outfits.all().filter((o) => canWear(v, o))
        const pick =
          !n || n === 'random'
            ? allOutfits[Math.floor(Math.random() * allOutfits.length)]
            : outfits.get(n.includes(':') ? n : n.startsWith('outfit_') ? `villagers:${n}` : `villagers:outfit_${n}`)
        if (!pick || !allOutfits.includes(pick)) throw new Error(`нет наряда "${n}"`)
        r.outfit = pick.id
        applyOutfit(npc, v, pick.id)
        touch()
        return `${v.name} теперь носит: ${pick.name} (${pick.id})`
      }
      if (what === 'friend' && full && resident(full)) {
        resident(full)!.points = Math.max(0, Math.min(MAX_POINTS, Number(n)))
        touch()
      }
      if (what === 'post') {
        // as if everyone had met you and the morning had come
        for (const r of Object.values(state.value.residents)) r.met = true
        morningPost()
        touch()
      }
      if (what === 'visit') {
        // straight into a neighbour's home, as if they had just let you in
        const vid = full || Object.keys(state.value.residents)[0]
        const npc = vid ? npcOf(vid) : undefined
        const home = vid ? homeOf(vid) : undefined
        const pl = player()
        if (!vid || !npc || !home || !pl) throw new Error('никто не живёт')
        const b = brains.get(npc)
        if (b) Object.assign(b, { home: true, asleep: false, path: [] })
        Object.assign(npc.transform, { x: home.transform.x, z: home.transform.z })
        visits.enter(pl, vid)
        return `в гостях: ${defs.get(vid)?.name}`
      }
      if (what === 'leave' && full && resident(full)) {
        resident(full)!.leaving = api.time.dayIndex + 1
        touch()
      }
      return Object.entries(state.value.residents)
        .map(([rid, r]) => {
          const v = defs.get(rid)
          const npc = npcOf(rid)
          const b = npc ? brains.get(npc) : undefined
          return `${(v?.name ?? rid).padEnd(10)} ${'♥'.repeat(hearts(r.points))}${'♡'.repeat(5 - hearts(r.points))} ${cfg.levels[hearts(r.points)]} · ${b?.asleep ? 'спит' : (b?.activity ?? '')}${r.request ? ` · просит ${r.request.label}` : ''}${r.leaving >= 0 ? ' · собирается уезжать' : ''}`
        })
        .join('\n')
    },
  })
}
