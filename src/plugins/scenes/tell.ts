/** News told: gathered by the director, woven into one speech for each teller, performed. */
import { t, type PluginApi, type z } from '@sdk'
import type { Config } from './config'
import { Director, type Told } from './director'
import { alone, namesOf, type Act, type Performance, type setupPerformer } from './perform'
import { fill, kindOf } from './script'
import type { News, PlayOptions, SceneEnd } from './types'
import { weavable, weave, type Links, type Piece } from './weave'

interface Waiting extends Told {
  news: News
  /** Whoever told it, and whoever told it before and was not heard. */
  heard: Array<(end: SceneEnd | Promise<SceneEnd>) => void>
}

const ANYONE = 'scenes:anyone'
/** Several pieces told as one. */
const TOLD = 'scenes:told'

export function setupTelling(api: PluginApi, cfg: z.infer<typeof Config>, performer: ReturnType<typeof setupPerformer>) {
  const links = api.registry('scenes:links')
  const scripts = api.registry('scenes:scripts')
  const director = new Director<Waiting>(cfg)
  const keyLabel = (a: string) => api.input.keyLabel(a)
  const linksOf = (teller: string): Links | undefined => links.all().find((l) => l.id.split(':').pop() === teller) ?? links.get(ANYONE)

  /** The group as one speech; null: these have no words to be joined with. */
  const together = (group: readonly Waiting[], acts: readonly Act[]): Performance | null => {
    const first = group[0]!.news
    const words = linksOf(first.teller)
    if (!words) return null
    const pieces = group.map(({ news }, i): Piece => {
      const { script, opts } = acts[i]!
      const vars = { ...namesOf(api), ...opts.vars }
      // (a line with nothing in it today is not there: the words that join it go to the next)
      const steps = script.steps.filter((s) => kindOf(s) !== 'say' || performer.lineOf(s, vars).trim())
      return { steps, topic: news.topic, what: news.facts?.what, done: news.facts?.done }
    })
    const woven = weave(pieces, words, first.as ?? first.teller, api.time.dayIndex, cfg, t('scenes.and'), director.hasMore(first.teller))
    const names = { ...namesOf(api), ...woven.vars }
    const said = (text: string) => fill(t(text), names, keyLabel)
    return {
      id: TOLD,
      acts,
      steps: woven.steps.map((s) => ({ ...s, ...(s.link && s.text && !s.role ? { text: said(s.text) } : {}), ...(s.lead ? { lead: said(s.lead) } : {}) })),
    }
  }

  /** What a piece is played with now (null: there is nothing to tell any more). */
  const stageOf = (news: News, others: number): PlayOptions | null => {
    try {
      const stage = news.stage ? news.stage() : {}
      return stage && { ...stage, vars: typeof news.vars === 'function' ? news.vars(others) : news.vars }
    } catch (e) {
      api.log.error(`news "${news.script}" failed:`, e)
      return null
    }
  }

  const perform = (group: readonly Waiting[]) => {
    const acts: Act[] = []
    const here: Waiting[] = []
    for (const w of group) {
      const { news } = w
      const script = scripts.get(news.script)
      const opts = stageOf(news, group.length - 1)
      if (!script || !opts) {
        for (const done of w.heard) done({ skipped: true, how: 'failed' })
        continue
      }
      here.push(w)
      acts.push({ script, opts, place: news.facts?.place })
    }
    if (!acts.length) return
    const one = acts.length > 1 ? together(here, acts) : null
    const parts = one ? [one] : acts.map((a) => alone(a.script, a.opts, a.place))
    for (const p of parts) {
      const end = performer.play(p)
      for (const w of one ? here : [here[parts.indexOf(p)]!]) for (const done of w.heard) done(end)
    }
  }

  api.systems.add({
    id: 'tell',
    phase: 'update',
    run: ({ dt }) => {
      const group = director.tick(dt, api.control.free && !performer.current.value && api.interiors.current === null)
      if (group) perform(group)
    },
  })

  return (news: News) =>
    new Promise<SceneEnd>((heard) => {
      const script = scripts.get(news.script)
      if (!script) {
        api.log.warn(`no scene "${news.script}" to tell`)
        return heard({ skipped: true, how: 'failed' })
      }
      const { topic, teller, order = 0, key = news.script } = news
      const told: Waiting = { key, topic, teller, order, woven: weavable(script), news, heard: [heard] }
      const was = director.tell(told)
      if (was) told.heard.push(...was.heard)
    })
}
