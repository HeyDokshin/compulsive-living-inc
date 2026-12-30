/** The meadow's plants look like their models even though the content comes after the plugin has started. */
import { existsSync, readFileSync } from 'node:fs'
import * as three from 'three'
import { describe, expect, it } from 'vitest'
import { EventBus } from '../../../src/engine/events/EventBus'
import { ModelDefSchema } from '../../../src/engine/models/defs'
import { Registry } from '../../../src/engine/registry/Registry'
import type { GameEvents } from '../../../src/engine/types'
import meadow from '../../../src/plugins/meadow'
import type { PluginApi } from '../../../src/sdk'
import { repoJson5, repoPath } from '../../helpers/content'
import { nothing } from '../../helpers/fakeApi'

const defs = repoJson5<unknown[]>('content/meadow/models.json5').map((d) => ModelDefSchema.parse(d))

function start() {
  const models = new Registry<{ id: string }>('models')
  const events = new EventBus<GameEvents>()
  const asked: string[] = []
  let lists: string[][] = []
  const render: Record<string, unknown> = { three, stylize: (m: unknown) => m, models: { meshParts: (id: string) => (asked.push(id), Promise.resolve(null)) } }
  const own: Record<string, unknown> = {
    id: 'meadow',
    config: {
      define: (schema: { parse(v: unknown): Record<'bushes' | 'blooms' | 'lily' | 'weeds', { models: string[] }> }) => {
        const c = schema.parse({})
        lists = [c.bushes.models, c.blooms.models, c.lily.models, c.weeds.models]
        return c
      },
      onChange: () => {},
    },
    registry: (name: string) => (name === 'models' ? models : nothing),
    events,
    render: new Proxy(render, { get: (o, k) => (k in o ? o[k as string] : nothing) }),
    time: { season: 'summer' },
  }
  meadow.setup!(new Proxy(own, { get: (o, k) => (k in o ? o[k as string] : nothing) }) as unknown as PluginApi)
  return { models, events, asked, wanted: lists.flat() }
}

describe('models of the meadow', () => {
  it('are loaded when the content comes, and once', () => {
    const { models, events, asked, wanted } = start()
    expect(asked).toEqual([])
    for (const d of defs) models.register(d, 'content')
    events.emit('content:loaded', { packs: ['meadow'] })
    expect(asked).toEqual(wanted)
    events.emit('content:loaded', { packs: ['other'] })
    expect(asked).toEqual(wanted)
  })

  it('are made anew when the models are others', () => {
    const { models, events, asked, wanted } = start()
    for (const d of defs) models.register(d, 'content')
    events.emit('content:loaded', { packs: ['meadow'] })
    events.emit('models:changed', {})
    expect(asked).toEqual([...wanted, ...wanted])
  })

  it('are all there, each with its node in its pack', () => {
    const ids = new Set(defs.map((d) => d.id))
    expect(start().wanted.filter((id) => !ids.has(id))).toEqual([])
    for (const d of defs) {
      const file = repoPath(`content/meadow/models/${d.mesh!.file.split(':')[1]}.glb`)
      expect(existsSync(file), file).toBe(true)
      const glb = readFileSync(file)
      const gltf = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8')) as { nodes: Array<{ name: string }> }
      expect(
        gltf.nodes.some((n) => n.name === d.mesh!.node),
        d.id,
      ).toBe(true)
    }
  })
})
