/** Villagers' houses and bodies in the world: where a home goes, what they wear, the day's mood on their face. */
import { ringSearch, seededRandom, type Entity, type PluginApi, type Services } from '@sdk'
import { drawOnPlot } from '@shared/smallPlot'
import type { VillagersConfig } from './config'
import { homeSeed } from './arrivals'
import { dayLook } from './day'
import { bringUpToDate, dressOf as dressIn, modelIn, shadowOf } from './dress'
import { houseOf } from './homes'
import type { VillagerRegistries } from './registries'
import type { Home, OutfitDef, Resident, VillagerDef } from './types'

interface Deps extends Pick<VillagerRegistries, 'defs' | 'outfits' | 'personalities' | 'moods'> {
  cfg: VillagersConfig
  homes: Iterable<Home>
  resident: (id: string) => Resident | undefined
  npcOf: (id: string) => Entity | undefined
}

export function setupBodies(api: PluginApi, { cfg, defs, outfits, personalities, moods, homes, resident, npcOf }: Deps) {
  // the first free row in front of the home's plot
  const door = (home: Entity) => {
    const d = home.blocker?.d ?? cfg.homeSize
    return { x: Math.floor(home.transform!.x), z: Math.floor(home.transform!.z - d / 2 + 0.001) + d }
  }

  /** A tent on the island is of the cloth it is of inside (`tent` of their home's look); a house has its own colours. */
  const clothOf = (id: string, ref: string | undefined) => {
    const cloth = ref === cfg.tent ? api.findRegistry('villagers:homes')?.get(defs.get(id)?.personality ?? '')?.tent?.cloth : undefined
    return cloth && { C: cloth[0], c: cloth[1] }
  }
  /** What a home's plot needs. */
  const site = () => ({ w: cfg.homeSize, d: cfg.homeSize, front: 1, ground: ['#core:grassland'], level: api.world.ground, apart: cfg.homeClearance })
  /** A flat square plot (`homeSize`) with a free row in front, away from other buildings and homes. */
  const placeHome = (v: VillagerDef, tent = false): Entity | null => {
    const cx = Math.floor(api.placement.sizeX / 2)
    const cz = Math.floor(api.placement.sizeZ / 2)
    const n = cfg.homeSize
    const spec = site()
    const first = homeSeed(api.world.seed, v.id)
    const plot = api.placement.relax((fits) => {
      const ok = (x: number, z: number) => {
        for (const h of homes) if (Math.hypot(h.transform.x - (x + n / 2), h.transform.z - (z + n / 2)) < cfg.homeSpacing) return false
        return fits(x, z, spec) !== null
      }
      // somewhere around the middle of the island; on a crowded one, wherever there is room
      const rand = seededRandom(first)
      for (let tries = 0; tries < 900; tries++) {
        const a = rand() * Math.PI * 2
        const d = 10 + rand() * 34
        const x = Math.floor(cx + Math.cos(a) * d)
        const z = Math.floor(cz + Math.sin(a) * d)
        if (ok(x, z)) return { x, z }
      }
      return ringSearch(cx, cz, 10, Math.max(cx, cz), ok)
    })
    if (!plot) return null
    api.placement.clear(plot, spec)
    const ref = tent ? cfg.tent : houseOf(cfg.houses, v.id, v.building)
    return api.entities.spawn({
      name: `Дом: ${v.name}`,
      transform: { x: plot.x + n / 2, y: api.world.ground, z: plot.z + n / 2, rotY: 0 },
      model: { shape: 'voxel', ref, palette: clothOf(v.id, ref), size: [n, 3, n], color: '#f7ecd6', anchor: 'bottom' },
      blocker: { w: n, d: n, h: 4 },
      villagerHome: { id: v.id },
    })
  }
  /** Their home with this building (the one it has, by default), as big as its plot lets it. */
  const drawHome = (home: Entity, ref = home.model?.ref) => {
    const n = cfg.homeSize
    if (home.model) drawOnPlot(api, home, { ...home.model, ref, palette: clothOf(home.villagerHome!.id, ref), size: [n, 3, n] }, { w: n, d: n })
  }
  /** A home from a save made when homes were smaller: as big as now, on nothing that stands there; whoever is in stays in. */
  const growHome = (home: Home) => {
    const n = cfg.homeSize
    const was = home.blocker?.w
    if (!was || was === n) return
    const npc = npcOf(home.villagerHome.id)?.transform
    const inside = !!npc && Math.abs(npc.x - home.transform.x) < was / 2 && Math.abs(npc.z - home.transform.z) < was / 2
    // no room anywhere: it stays the size it was, drawn as small as its plot lets it
    if (api.placement.grow(home, { w: n, d: n, h: 4 }, site()) === 'stuck') api.log.warn(`no room for a home to grow: ${home.villagerHome.id}`)
    drawHome(home)
    if (inside) Object.assign(npc, { x: home.transform.x, y: home.transform.y, z: home.transform.z })
  }
  /** What they wear today: what they were told to (`villagers outfit`), or the day's choice. */
  const wornBy = (id: string) => resident(id)?.outfit ?? resident(id)?.today?.outfit
  const outfitOf = (id: string) => outfits.get(id)
  const dressOf = (v: VillagerDef, outfitId?: string) => dressIn(v, outfitOf, outfitId)

  const applyOutfit = (npc: Entity, v: VillagerDef, outfitId?: string) => {
    const look = dressOf(v, outfitId)
    const { prop } = look
    npc.model = modelIn(v, look)
    if (npc.inventory) {
      npc.inventory.slots = [{ id: cfg.tool, count: 1 }, ...(prop ? [{ id: prop, count: 1 }] : [])]
      npc.inventory.equipped = prop ? 1 : null
    }
    api.render.views.refresh(npc)
  }

  /** A body from a save made when they looked, or were dressed, another way: as they are now. */
  const settle = (npc: Entity, v: VillagerDef) => {
    const dress = dressOf(v, wornBy(v.id))
    const changed = bringUpToDate(npc, v, dress)
    // (outfits no longer here had things to carry of their own)
    if (npc.inventory && npc.inventory.slots.find((s) => s && s.id !== cfg.tool)?.id !== dress.prop) applyOutfit(npc, v, wornBy(v.id))
    else if (changed) api.render.views.refresh(npc)
  }

  /** Can they wear it over what they have on: is there a place for the scarf, or a model of theirs for the outfit? */
  const canWear = (v: VillagerDef, outfit: OutfitDef) => {
    if (!outfit.wrap) return !!v.skins?.[outfit.id]
    const places = api.registry('models').get(v.skin)?.skinned?.attachment
    return !!v.scarf || !!places?.some((a) => a.slot === 'wrap' && !a.own)
  }

  /** The day's mood and clothes: worked out once a day and kept (a reload changes nothing). */
  const wakeUp = (id: string) => {
    const v = defs.get(id)
    const r = resident(id)
    const day = api.time.dayIndex
    if (!v || !r || r.today?.day === day) return
    const p = personalities.get(v.personality)
    const was = wornBy(id)
    const wardrobe = (p?.wardrobe ?? []).filter((o) => {
      const outfit = outfits.get(o)
      return !!outfit && canWear(v, outfit)
    })
    r.today = dayLook(v, { moods: p?.moods ?? {}, wardrobe, changeChance: cfg.changeChance, seed: api.world.seed, day })
    const npc = npcOf(id)
    if (npc && wornBy(id) !== was) applyOutfit(npc, v, wornBy(id))
  }
  const moodDefOf = (id: string) => moods.get(resident(id)?.today?.mood ?? '')
  /** Their face rests in the day's mood. */
  const wearMood = (npc: Entity) => {
    const face = moodDefOf(npc.villager!.id)?.face
    if (face) api.services.find('faces:control')?.mood(npc, face as Parameters<Services['faces:control']['mood']>[1])
  }

  /** What they are drawn by, as they are dressed today. */
  const modelOf = (v: VillagerDef): NonNullable<Entity['model']> => modelIn(v, dressOf(v, wornBy(v.id)))

  const spawnBody = (v: VillagerDef, home: Entity) => {
    // on the doorstep, or as near to it as there is room to stand
    const step = door(home)
    const d = api.placement.find(step, { anywhere: true }) ?? { ...step, y: home.transform!.y }
    const { prop } = dressOf(v, wornBy(v.id))
    return api.entities.spawn({
      name: v.name,
      transform: { x: d.x + 0.5, y: d.y, z: d.z + 0.5, rotY: 0 },
      model: modelOf(v),
      biped: { speed: 0 },
      blobShadow: shadowOf(v),
      villager: { id: v.id },
      inventory: { slots: [{ id: cfg.tool, count: 1 }, ...(prop ? [{ id: prop, count: 1 }] : [])], equipped: prop ? 1 : null },
    })
  }
  return { door, site, placeHome, drawHome, growHome, wornBy, dressOf, canWear, applyOutfit, settle, wakeUp, moodDefOf, wearMood, modelOf, spawnBody }
}
