/** The kit: the newcomer's things wait at Тоша's, who hands them over in the shop. */
import type { Entity, PluginApi, Services } from '@sdk'
import type { OnboardingConfig } from './config'
import type { Saved, Stage } from './state'

interface Deps {
  state: Saved
  player: () => Entity | undefined
  inventory: () => Services['items:inventory']
  scenes: () => Services['scenes:play']
  setStage: (s: Stage) => void
  /** False once the plugin is unloaded. */
  alive: () => boolean
}

export function setupKit(api: PluginApi, cfg: OnboardingConfig, { state, player, inventory, scenes, setStage, alive }: Deps) {
  /** Keep overflow in the saved kit until the player is safely back outdoors. */
  const giveAll = () => {
    const p = player()
    if (!p?.transform) return
    const { x, y, z } = p.transform
    const remaining: Saved['kit'] = []
    for (const k of state.kit) {
      const left = inventory().add(p, k.id, k.count, { quiet: true, moved: true })
      if (left && api.interiors.current) remaining.push({ ...k, count: left })
      else if (left) {
        const drop = inventory().spawnDrop(k.id, left, x, y, z)
        if (drop.item) drop.item.dropped = true
      }
    }
    state.kit = remaining
  }

  const kitScene = async (since = performance.now()) => {
    if (!alive() || state.stage !== 'shop' || api.interiors.current !== 'shop:room' || scenes().current.value) return
    const shop = api.services.has('shop:counter') ? api.services.get('shop:counter') : null
    const tosha = shop?.keeper() ?? undefined
    // the room puts her in on its first frame, which a slow device draws late
    if (shop && !tosha && performance.now() - since < cfg.keeperWait * 1000) {
      setTimeout(() => void kitScene(since), 250)
      return
    }
    // the player steps up to her, on the room's side of her (by the door the other side is the wall)
    const room = api.interiors.area('shop:room')
    const side = tosha && tosha.position.z > room.z + room.d / 2 ? -1 : 1
    const spots: Record<string, { x: number; z: number }> = {}
    if (tosha) {
      const { x, y, z } = tosha.position
      const gap = cfg.counterGap
      const clear = (px: number, pz: number) => api.world.getBlock(Math.floor(px), Math.floor(y), Math.floor(pz)) === 'air'
      // furniture on that side of her: beside her then, on the side the player is already on
      const beside = (player()?.transform?.x ?? x) < x ? -1 : 1
      const tries = [
        { x, z: z + gap * side },
        { x: x + gap * beside, z },
        { x: x - gap * beside, z },
      ]
      spots.counter = tries.find((t) => clear(t.x, t.z)) ?? tries[0]!
    }
    await scenes().play('onboarding:kit', {
      actors: tosha ? { tosha } : {},
      spots,
      actions: {
        give: () => {
          giveAll()
          api.audio.play('onboarding:gift')
        },
      },
    })
    if (!alive()) return
    giveAll()
    setStage('home')
    void api.save.saveNow()
  }
  return { giveAll, kitScene }
}
