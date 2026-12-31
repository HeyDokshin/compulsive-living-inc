/** The console's way through the story: `atlas` and `lighthouse`. */
import { t, type Entity, type PluginApi, type RegistryView, type Signal } from '@sdk'
import { NIGHT } from './afterNight'
import type { ChapterDef, FindDef, QuestDef, Saved } from './defs'
import type { FinaleDef } from './finaleSetup'
import { activeQuest, currentChapter } from './story'

interface Deps {
  state: Signal<Saved>
  order(): readonly QuestDef[]
  chapters: RegistryView<ChapterDef>
  finale: RegistryView<FinaleDef>
  finds: RegistryView<FindDef>
  told(): boolean
  markers(): Entity[]
  towers(): Array<Entity & { transform: { z: number } }>
  questTitle(q: QuestDef): string
  begin(): void
  finish(q: QuestDef): void
  /** A page put into the atlas; one taken off its stake. */
  keep(find: string): void
  found(e: Entity): void
  layOut(): void
  touch(): void
  /** Without a word of each quest and page. */
  quietly(run: () => void): void
  fresh(): Saved
}

export function storyCommands(api: PluginApi, d: Deps): void {
  const story = () => d.state.value.story
  const now = () => activeQuest(d.order(), story()) as QuestDef | null
  /** The whole story at once, with all it gives: every page found, every quest done. Of its scenes only the last is told. */
  const finishAll = () => {
    const s = story()
    // (the finale is left to the player)
    const left = () => {
      const q = now()
      return q && d.chapters.has(q.chapter) ? q : null
    }
    const last = d.told() ? undefined : d.chapters.all().sort((a, b) => b.order - a.order)[0]?.end
    d.quietly(() => {
      s.started = true
      for (const e of d.markers()) api.entities.despawn(e)
      for (const f of d.finds.all()) d.keep(f.id)
      for (let q = left(); q; q = left()) d.finish(q)
    })
    s.scenes.splice(0, s.scenes.length, ...(last ? [last] : []))
    d.touch()
  }
  /** All of it played up to the last quest: the night of the lighthouse is to be begun. */
  const toNight = () => {
    finishAll()
    const ids = d.finale.all().map((c) => c.id)
    d.state.value = { ...d.state.value, finale: ids, begun: ids }
    d.quietly(() => {
      for (let q = now(); q && q.id !== NIGHT; q = now()) d.finish(q)
    })
    story().scenes.splice(0)
    d.touch()
  }
  const summary = () => {
    const s = story()
    return `${s.started ? currentChapter(d.order(), s) : 'not started'} · done ${s.done.length}/${d.order().length} · finds ${s.finds.length}/${d.finds.all().length}`
  }
  api.commands.register({
    name: 'atlas',
    description: t('lh.command.atlas'),
    usage: '[all]',
    run: ([what]) => {
      if (what === 'all') finishAll()
      return summary()
    },
  })
  api.commands.register({
    name: 'lighthouse',
    description: 'Маяк: lighthouse · start · next (выполнить задание) · chapter (всю главу) · find [all] · night (всё до ночи маяка) · go (к маяку) · reset',
    usage: '[start | next | chapter | find [all] | night | go | reset]',
    run: ([what, arg]) => {
      const s = story()
      if (what === 'start') d.begin()
      if (what === 'night') toNight()
      if (what === 'next' || what === 'chapter') {
        const ch = now()?.chapter
        const whole = what === 'chapter'
        for (let q = now(); q; q = whole && now()?.chapter === ch ? now() : null) {
          if (q.track === 'find') for (const e of d.markers().slice(0, Math.max(0, q.count - s.finds.length))) d.found(e)
          else d.finish(q)
        }
      }
      if (what === 'find') for (const e of d.markers().slice(0, arg === 'all' ? undefined : 1)) d.found(e)
      if (what === 'go') {
        const c = d.state.value.sites.lighthouse
        const p = api.entities.player()
        if (!c || !p?.transform) throw new Error('no lighthouse')
        // before its door: a cell out from the front of its plot
        const tower = d.towers()[0]
        const front = Math.floor(tower ? tower.transform.z + (tower.blocker?.d ?? 1) / 2 : c.z + 1)
        p.transform.x = c.x + 0.5
        p.transform.z = front + 1.5
        p.transform.y = api.world.surfaceY(c.x, front + 1)
      }
      if (what === 'reset') {
        d.state.value = { ...d.fresh(), sites: d.state.value.sites }
        d.layOut()
      }
      const q = now()
      return [summary(), q ? `now: ${d.questTitle(q)}` : '', `lighthouse at ${JSON.stringify(d.state.value.sites.lighthouse)}`].filter(Boolean).join('\n')
    },
  })
}
