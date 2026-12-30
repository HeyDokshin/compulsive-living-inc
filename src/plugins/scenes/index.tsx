/**
 * Little scenes from data: characters talk (lines typed out with their voices and faces, close-ups
 * through `cutscene`), ask, walk, wave, wait — and now and then hand the controls back for a small
 * lesson ("walk over to me"), with a card that says what to do and which keys do it on this device.
 *
 * Scripts live in the `scenes:scripts` registry (`content/<pack>/scenes.scripts.json5`, see
 * `script.ts`). A plugin plays one with `scenes:play` and casts it: who plays whom, the named spots
 * walks go to, what its `run` steps do and its own tasks. Common tasks are in `scenes:tasks`.
 * While a scene plays the player's controls are taken (`player:control`) and the HUD steps aside.
 *
 * What is only to be told when there is a moment for it goes through `scenes:play.tell`: all the news of one teller
 * is one performance (`director.ts`: whose turn it is, `weave.ts`: one speech of several scripts, `scenes:links`: the
 * words between them).
 */
import { definePlugin } from '@sdk'
import { posOf, setupCast } from './cast'
import { Config } from './config'
import { Overlay } from './overlay'
import { alone, setupPerformer } from './perform'
import { ScriptSchema, checkScript, type Script } from './script'
import './strings'
import { commonTasks } from './tasks'
import { setupTelling } from './tell'
import type { PlayOptions, SceneActorEntry, Scenes, SceneTaskEntry } from './types'
import { LinksSchema, type Links } from './weave'

export type { News, PlayOptions, SceneActorEntry, SceneEnd, Scenes, SceneTask, SceneTaskEntry, Target, TaskContext } from './types'

export default definePlugin({
  id: 'scenes',
  version: '0.2.0',
  description: 'Сценки: диалоги, ходьба, жесты и маленькие уроки — по сценариям из данных; несколько новостей — одним рассказом',
  dependsOn: ['player'],
  optionalDependsOn: ['cutscene', 'emotes', 'faces'],

  setup(api) {
    const cfg = api.config.define(Config)
    const scripts = api.createRegistry<Script>('scenes:scripts', ScriptSchema)
    const tasks = api.createRegistry<SceneTaskEntry>('scenes:tasks')
    api.createRegistry<SceneActorEntry>('scenes:actors')
    api.createRegistry<Links>('scenes:links', LinksSchema)
    scripts.onChange(() => {
      for (const s of scripts.all()) for (const p of checkScript(s)) api.log.warn(`scene ${s.id}: ${p}`)
    })
    for (const task of commonTasks(cfg, posOf)) tasks.register(task)

    const performer = setupPerformer(api, cfg, setupCast(api, cfg))
    const { current, line, hint, skippable, skip } = performer
    const play = async (id: string, opts: PlayOptions = {}) => {
      const script = scripts.get(id)
      if (!script) {
        api.log.warn(`no scene "${id}"`)
        return { skipped: true, how: 'failed' as const }
      }
      if (opts.interrupt) skip('interrupted')
      return performer.play(alone(script, opts))
    }
    const service: Scenes = { play, tell: setupTelling(api, cfg, performer), current, skip: () => skip() }
    api.services.provide('scenes:play', service)

    // the use key goes on to the next line (or shows the whole line while it types)
    let typing = false
    api.input.on('player:use', () => {
      const l = line.value
      if (!l || api.ui.modalOpen.value) return
      if (typing) document.querySelector<HTMLElement>('.cl-scene .cl-dialogue')?.click()
      else if (!l.ask.length) l.answer()
      else pressAnswer()
    })
    /** The use key gives the answer chosen; none yet: it chooses the first (whoever hurries the words along has not answered). */
    const pressAnswer = () => {
      if (typeof document === 'undefined') return
      const answers = [...document.querySelectorAll<HTMLElement>('.cl-scene .cl-choices button')]
      const now = answers.find((b) => b === document.activeElement)
      if (now) now.click()
      else answers[0]?.focus()
    }
    api.ui.slot('screen', () => (
      <Overlay api={api} line={line} hint={hint} current={current} skippable={skippable} skip={() => skip()} onTyping={(on) => (typing = on)} />
    ))

    api.commands.register({
      name: 'scene',
      description: 'Сценки: scene <id> — сыграть (актёры — только игрок), scene skip, scene list',
      usage: '<id> | skip | list',
      run: ([a]) => {
        if (a === 'skip') return void skip()
        if (!a || a === 'list') return scripts.ids().join('\n')
        void play(a.includes(':') ? a : `scenes:${a}`, { interrupt: true })
        return `сценка ${a}`
      },
    })
  },
})
