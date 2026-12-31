/**
 * The atelier as a plugin: a new island's character is made in the studio — in through the door, the editor
 * opens there by itself and can't be closed until "that's me", which saves, says the character is made and
 * steps out of the studio. The choices of content/wardrobe pass the plugin's own schema.
 */
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import wardrobe from '../../../src/plugins/wardrobe'
import type { Entity } from '../../../src/sdk'
import { fakeGame, nothing } from '../../helpers/fakeApi'
import { OPTIONS } from './choices'

type System = { id: string; run(ctx: { dt: number; time: number }): void }
type Window = { id: string; closable(): boolean; component(): { props: { finish(): void } } }

const STUDIO = 'wardrobe:studio'

afterEach(() => void vi.useRealTimers())

function withWardrobe() {
  const g = fakeGame()
  const systems: System[] = []
  const windows: Record<string, Window> = {}
  const moves: Array<{ to: string | null; who: Entity }> = []
  let saved = 0
  const interiors = {
    current: null as string | null,
    changing: false,
    define: () => {},
    area: () => ({ x: 100, z: 100, w: 16, d: 16 }),
    enter: (id: string, who: Entity) => void moves.push({ to: id, who }),
    exit: (who: Entity) => void moves.push({ to: null, who }),
  }
  const ui = {
    modalOpen: { value: false },
    openId: { value: null as string | null },
    window: (w: Window) => void (windows[w.id] = w),
    open: (id: string) => ((ui.openId.value = id), (ui.modalOpen.value = true)),
    close: () => ((ui.openId.value = null), (ui.modalOpen.value = false)),
  }
  Object.assign(g.api.world as object, { setBlock: () => {} })
  Object.assign(g.api, {
    interiors,
    ui,
    save: { register: () => {}, saveNow: () => Promise.resolve(void saved++) },
    systems: { add: (s: System) => void systems.push(s) },
    input: { action: () => 'wardrobe:open', on: () => {} },
    render: new Proxy({ three: THREE, add: <T>(o: T) => o, stylize: <T>(m: T) => m }, { get: (o, k) => (k in o ? o[k as never] : nothing) }),
  })
  g.load(wardrobe)
  const me = g.player(1)
  me.model = { shape: 'skinned', ref: 'player:boy' } as never
  const play = (seconds: number) => {
    for (const s of systems) if (s.id === 'studioDoor') s.run({ dt: seconds, time: 0 })
  }
  const walkIn = (room: string | null) => {
    interiors.current = room
    g.events.emit('interior:changed', { id: room } as never)
  }
  return { ...g, me, ui, windows, moves, play, walkIn, saved: () => saved }
}

describe('wardrobe plugin', () => {
  it('a new island’s character is made in the studio, and steps out once made', () => {
    vi.useFakeTimers()
    const g = withWardrobe()
    const created: unknown[] = []
    g.events.on('wardrobe:created', (e) => void created.push(e))
    g.events.emit('session:created', { slot: 'test', intro: true } as never)
    expect(g.moves).toEqual([{ to: STUDIO, who: g.me }])

    g.walkIn(STUDIO)
    g.play(0.1)
    expect(g.ui.openId.value).toBe(null) // a moment in the studio first
    g.play(1)
    expect(g.ui.openId.value).toBe('wardrobe:editor')
    const editor = g.windows['wardrobe:editor']!
    expect(editor.closable()).toBe(false)

    editor.component().props.finish()
    expect(g.ui.openId.value).toBe(null)
    expect(g.saved()).toBe(1)
    expect(created).toHaveLength(1)
    expect(editor.closable()).toBe(true)
    // nothing opens again on the way out
    g.play(1)
    expect(g.ui.openId.value).toBe(null)
    vi.advanceTimersByTime(300)
    expect(g.moves.at(-1)).toEqual({ to: null, who: g.me })
  })

  it('opened later (C), "done" changes nobody’s island', () => {
    const g = withWardrobe()
    const created: unknown[] = []
    g.events.on('wardrobe:created', (e) => void created.push(e))
    g.ui.open('wardrobe:editor')
    const editor = g.windows['wardrobe:editor']!
    expect(editor.closable()).toBe(true)
    editor.component().props.finish()
    expect(created).toEqual([])
    expect(g.saved()).toBe(0)
  })

  it('takes the choices of its content', () => {
    const g = withWardrobe()
    const options = g.registry('wardrobe:options')
    for (const o of OPTIONS) options.register(o as never, 'test')
    expect(options.all()).toHaveLength(OPTIONS.length)
    expect(() => options.register({ id: 'test:bad', kind: 'hat' } as never, 'test')).toThrow(/invalid entry "test:bad": kind/)
    // no body, no look: nobody is put together from pieces any more
    expect(() => options.register({ id: 'test:own', kind: 'look', name: 'Свой стиль' } as never, 'test')).toThrow(/invalid entry "test:own": skin/)
  })
})
