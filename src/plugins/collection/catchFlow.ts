import { signal, type Entity, type PluginApi } from '@sdk'
import type { SpeciesDef } from './index'

export type Catch = { actor: Entity; fish: SpeciesDef; first: boolean }
type Choice = { slot: number; stack: NonNullable<NonNullable<Entity['inventory']>['slots'][number]>; count: number }
type Step = { page: 'discovery' | 'full' | 'pockets' | 'release' } | { page: 'swap'; choice: Choice }
export type Shot = Catch & Step
export const windowId = 'collection:fishCatch'

export function catchFlow(api: PluginApi, lookup: (id: string) => SpeciesDef | undefined, complete: (item: Catch) => void) {
  const current = signal<Shot | null>(null)
  const inv = () => api.services.get('items:inventory')
  const show = (item: Catch, step: Step) => {
    current.value = { actor: item.actor, fish: item.fish, first: item.first, ...step }
  }
  const offer = (item: Catch) => {
    if (current.peek()) return false
    show(item, { page: item.first ? 'discovery' : 'full' })
    api.ui.open(windowId)
    return true
  }
  const finish = (item: Catch) => {
    current.value = null
    if (api.ui.openId.peek() === windowId) api.ui.close()
    complete(item)
  }
  const keep = (s: Shot) => {
    if (current.peek() !== s) return
    if (!inv().add(s.actor, s.fish.id, 1, { quiet: true })) return finish(s)
    show(s, { page: s.page === 'discovery' ? 'full' : 'pockets' })
  }
  const select = (s: Shot, slot: number) => {
    if (current.peek() !== s || s.page !== 'pockets') return
    const stack = inv().of(s.actor)?.slots[slot]
    if (stack) show(s, { page: 'swap', choice: { slot, stack, count: stack.count } })
  }
  const swap = (s: Shot) => {
    if (current.peek() !== s || s.page !== 'swap') return
    const { slot, stack, count } = s.choice
    const service = inv()
    // The pockets can change during a reward. Never discard a stale selection.
    if (service.of(s.actor)?.slots[slot] !== stack || stack.count !== count) return show(s, { page: 'pockets' })
    if (!service.add(s.actor, s.fish.id, 1, { quiet: true })) return finish(s)
    if (!service.exchange(s.actor, slot, s.fish.id)) return show(s, { page: 'pockets' })
    finish(s)
  }
  const release = (s: Shot) => {
    if (current.peek() !== s) return
    if (s.page === 'release') finish(s)
    else if (s.page === 'full') show(s, { page: 'release' })
  }
  const back = () => {
    const s = current.peek()
    if (s?.page === 'swap') show(s, { page: 'pockets' })
    else if (s?.page === 'release' || s?.page === 'pockets') show(s, { page: 'full' })
    return true
  }
  // Keep a pending catch separate from both the encyclopedia and the inventory.
  type Saved = { id: string; first: boolean; discovered: boolean } | null
  let restored: Saved = null
  api.save.register<Saved>(
    {
      version: 1,
      save: () => {
        const s = current.peek()
        return s ? { id: s.fish.id, first: s.first, discovered: s.page !== 'discovery' } : null
      },
      load: (data) => {
        restored = data
      },
    },
    'pendingCatch',
  )
  api.events.on('session:started', ({ loaded }) => {
    current.value = null
    const saved = restored
    restored = null
    if (!loaded || !saved) return
    const fish = lookup(saved.id)
    const actor = [...api.entities.world.with('player', 'transform')][0]
    if (fish?.kind === 'fish' && actor) show({ fish, actor, first: saved.first }, { page: saved.discovered ? 'full' : 'discovery' })
  })
  // If the loading veil or another window temporarily owns input, resume when it clears.
  api.systems.add({
    id: 'pendingCatch',
    phase: 'render',
    run: () => {
      if (current.peek() && !api.ui.openId.peek()) api.ui.open(windowId)
    },
  })
  return { current, offer, keep, select, swap, release, back }
}
export type CatchFlow = ReturnType<typeof catchFlow>
