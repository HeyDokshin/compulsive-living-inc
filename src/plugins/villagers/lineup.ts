/** `lineup`: the characters side by side in front of the camera, to compare with the concepts. */
import type { Entity, PluginApi, RegistryView } from '@sdk'
import type { dressOf as dress } from './dress'
import type { Player, VillagerDef } from './types'

interface Deps {
  defs: RegistryView<VillagerDef>
  dressOf: (v: VillagerDef, outfitId?: string) => ReturnType<typeof dress>
  wornBy: (id: string) => string | undefined
  player: () => Player | undefined
}

export function setupLineup(api: PluginApi, { defs, dressOf, wornBy, player }: Deps) {
  const lineupProps: Entity[] = []
  let lineupActive = false
  const clearLineup = () => {
    for (const e of lineupProps) if (api.entities.world.has(e)) api.entities.despawn(e)
    lineupProps.length = 0
    if (lineupActive) {
      lineupActive = false
      api.render.camera.cut(false, 0.25)
    }
  }
  api.events.on('session:started', clearLineup)
  api.events.on('interior:changed', clearLineup)
  api.onDispose(clearLineup)

  // Concept 07 showcase order: Badger/Raccoon Scholar, Fox Postman, Hedgehog Baker, [Player], Owl Bookworm, Bear/Otter Lantern, Rabbit Gardener
  const DEFAULT_LINEUP = ['villagers:bublik', 'villagers:iriska', 'villagers:kolyuchka', 'villagers:ugu', 'villagers:ponchik', 'villagers:pryg']
  api.commands.register({
    name: 'lineup',
    description: 'Линейка персонажей для сравнения с концептами: lineup [ids...] · lineup off — убрать',
    usage: '[off | id1 id2 ...]',
    run: (args) => {
      if (args[0] === 'off') {
        clearLineup()
        return 'lineup off'
      }
      clearLineup()
      const pl = player()
      if (!pl) throw new Error('нет игрока')
      const ids = args.length ? args.map((a) => (a.includes(':') ? a : `villagers:${a}`)) : DEFAULT_LINEUP
      const list = ids.map((id) => defs.get(id)).filter((v): v is VillagerDef => !!v)
      if (!list.length) throw new Error('нет таких жителей')
      const px = pl.transform.x
      const pz = pl.transform.z
      const py = api.world.surfaceY(px, pz)
      pl.transform.y = py
      pl.transform.rotY = 0
      const step = 1.24
      const half = Math.floor(list.length / 2)
      list.forEach((v, i) => {
        const slot = i < half ? i - half : i - half + 1
        const x = px + slot * step
        const y = api.world.surfaceY(x, pz)
        const s = v.scale ?? 1
        const { parts, palette, prop, skin } = dressOf(v, wornBy(v.id))
        lineupProps.push(
          api.entities.spawn({
            name: v.name,
            transform: { x, y, z: pz, rotY: 0 },
            model: {
              shape: 'rig',
              ref: 'core:chibi',
              scale: s / 12,
              palette,
              parts,
              skin,
              size: [1, 1, 1],
              color: '#fff',
              anchor: 'bottom',
            },
            biped: { speed: 0 },
            blobShadow: { radius: 0.38 * s, opacity: 0.34 },
            ...(prop ? { inventory: { slots: [{ id: prop, count: 1 }], equipped: 0 } } : {}),
          }),
        )
      })
      const cam = api.render.camera
      cam.shot.target.set(px, py + 0.72, pz)
      cam.shot.yaw = 0
      cam.shot.pitch = 13
      cam.shot.zoom = Math.max(2.6, Math.min(4.8, 26 / ((list.length + 1.4) * step)))
      cam.shot.clip = 200
      cam.cut(true, 0.05)
      lineupActive = true
      return `lineup: ${list.map((v) => v.name).join(', ')}`
    },
  })
}
