/**
 * The home computer (stage 36, the island office's fifth level sends it): the player draws patterns
 * of their own, cell by cell, and keeps them. A kept pattern is a finish like the ready-made ones
 * (`own:…`, the drawing itself — see the engine's ui/patterns), offered wherever a finish is picked.
 *
 * The rules are pure (logic.ts); this file keeps the list with the island and opens the window.
 */
import { definePlugin, signal, t, z, type Signal } from '@sdk'
import { drop, keep, loadSaved, type Saved } from './logic'
import './strings'
import { Editor } from './ui'

/** The patterns kept, for the window and for whoever picks a finish. */
export interface Desk {
  readonly saved: Signal<readonly Saved[]>
  list(): readonly Saved[]
  keep(cells: readonly boolean[], name: string): ReturnType<typeof keep>['result']
  drop(id: string): void
  max: number
  /** How many steps back a drawing remembers. */
  steps: number
}

declare module '@sdk' {
  interface Services {
    'patterns:saved': Desk
  }
}

const Config = z.object({
  /** How many patterns are kept. */
  max: z.number().int().min(1).max(48).default(12).meta({ label: 'patterns kept', step: 1 }),
  /** How many steps back a drawing remembers. */
  steps: z.number().int().min(1).max(200).default(60).meta({ label: 'undo steps', step: 1 }),
  /** The decor piece they are drawn at. */
  piece: z.string().default('decor:computer'),
})

export default definePlugin({
  id: 'patterns',
  version: '0.1.0',
  description: 'Домашний компьютер: свои узоры по клеточкам, которые подходят любой вещи как отделка',
  // (drawn at a decor piece: the home computer)
  dependsOn: ['decor'],

  setup(api) {
    const cfg = api.config.define(Config)
    const saved = signal<readonly Saved[]>([])
    api.save.register<{ saved: readonly Saved[] }>({ version: 1, save: () => ({ saved: saved.value }), load: (d) => (saved.value = loadSaved(d, cfg.max)) })
    api.events.on('session:started', () => {
      if (!api.save.hasData) saved.value = []
    })

    const desk: Desk = {
      saved,
      list: () => saved.value,
      keep: (cells, name) => {
        const got = keep(saved.value, cells, name, cfg.max)
        saved.value = got.list
        return got.result
      },
      drop: (id) => void (saved.value = drop(saved.value, id)),
      max: cfg.max,
      steps: cfg.steps,
    }
    api.services.provide('patterns:saved', desk)

    api.ui.window({
      id: 'patterns:editor',
      get title() {
        return t('pt.title')
      },
      sheet: 'full',
      component: () => <Editor desk={desk} />,
    })
    api.registry('interactions').register({
      id: 'patterns:use',
      entity: 'decor',
      priority: 40,
      anim: 'none',
      sound: 'ui:open',
      label: () => t('pt.use'),
      when: (ctx) => !!ctx.actor.player && ctx.target?.decor?.piece === cfg.piece,
      run: () => void api.ui.open('patterns:editor'),
    })
    api.commands.register({
      name: 'patterns',
      description: 'Домашний компьютер: patterns (сколько узоров) · patterns open',
      usage: '[open]',
      run: ([what]) => {
        if (what === 'open') api.ui.open('patterns:editor')
        return `узоров: ${saved.value.length} из ${cfg.max}${saved.value.map((p) => ` · ${p.name}`).join('')}`
      },
    })
  },
})
