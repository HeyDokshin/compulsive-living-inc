/**
 * The atelier as a plugin: a new island's character is made in the studio — in through the door, the editor
 * opens there by itself and can't be closed until "that's me", which saves, says the character is made and
 * steps out of the studio. The choices of content/wardrobe pass the plugin's own schema. The outfits kept go through a
 * save; what is tried on is over when the window closes.
 */
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import wardrobe from '../../../src/plugins/wardrobe'
import type { EditorProps } from '../../../src/plugins/wardrobe/editor'
import type { Entity } from '../../../src/sdk'
import { fakeGame, nothing } from '../../helpers/fakeApi'
import { upgrade, type Saver } from '../../helpers/saves'
import released from '../../fixtures/heroes-0.99.0.json'
import { mend } from '../../../src/plugins/wardrobe/outfit'
import { MODELS, OPTIONS, STOCK } from './choices'

type System = { id: string; run(ctx: { dt: number; time: number }): void }
type Window = { id: string; closable(): boolean; component(): { props: EditorProps } }

const STUDIO = 'wardrobe:studio'

afterEach(() => void vi.useRealTimers())

function withWardrobe() {
  const g = fakeGame()
  const systems: System[] = []
  const windows: Record<string, Window> = {}
  const moves: Array<{ to: string | null; who: Entity }> = []
  const savers: Array<Saver & { schema: { parse(d: unknown): never } }> = []
  const data = { has: true }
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
    save: {
      register: (s: (typeof savers)[number]) => void savers.push(s),
      get hasData() {
        return data.has
      },
      saveNow: () => Promise.resolve(void saved++),
    },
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
  const frame = () => systems.find((s) => s.id === 'trying')!.run({ dt: 0.1, time: 0 })
  const walkIn = (room: string | null) => {
    interiors.current = room
    g.events.emit('interior:changed', { id: room } as never)
  }
  return { ...g, me, ui, windows, systems, moves, play, frame, walkIn, saver: savers[0]!, data, saved: () => saved }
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

  describe('a hero come back from a save', () => {
    const back = (model: object) => {
      const g = withWardrobe()
      for (const o of OPTIONS) g.registry('wardrobe:options').register(o as never, 'test')
      for (const m of MODELS.values()) g.registry('models').register(m as never, 'test')
      g.me.model = model as never
      g.events.emit('session:started', { loaded: true, slot: 'test' } as never)
      return g.me.model
    }
    const plain = { shape: 'skinned', scale: 1, size: [1, 1, 1], color: '#fff', anchor: 'bottom' }

    it('in a body nobody has now (a mod was switched off) gets the first there is, and keeps on what fits it', () => {
      const look = { palette: { h: '#8fd3c0', Q: '#112233' }, wear: { hat: 'worn:beret', wrap: 'mod:gone' }, face: { lashes: 3 } }
      expect(back({ ...plain, ref: 'mod:gone', ...look })).toEqual({
        ...{ ...plain, ref: 'player:boy', palette: { h: '#8fd3c0' }, clothing: {}, wear: { hat: 'worn:beret' }, face: { lashes: 3 } },
      })
    })

    it('in one there is stays as he is, whatever the atelier thinks of it', () => {
      for (const model of [
        { ...plain, ref: 'player:maggie', palette: { Q: '#112233' } },
        { ...plain, ref: 'player:boy', wear: { wrap: 'mod:gone' } },
      ])
        expect(back(model)).toBe(model)
    })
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

  it('keeps the outfits and the colours mixed with the island; a new island has none', () => {
    const g = withWardrobe()
    const { closet } = g.windows['wardrobe:editor']!.component().props
    const outfit = {
      skin: 'player:boy',
      palette: { h: '#8fd3c0' },
      clothing: { t: { quality: 'patterned' as const, color: '#112233', weave: 'rib' as const, pattern: 'stars' as const } },
      wear: { hat: 'worn:beret' },
    }
    closet.outfits.value = [{ id: 1, name: 'Морской', outfit }]
    for (let i = 0; i < 9; i++) closet.mix(`#00000${i}`)
    closet.mix('#000007')
    expect(closet.colors.value).toEqual(['#000007', '#000008', '#000006', '#000005', '#000004', '#000003'])
    const saved = JSON.parse(JSON.stringify(g.saver.save()))
    expect([g.saver.version, saved]).toEqual([2, { outfits: closet.outfits.value, colors: closet.colors.value }])

    const next = withWardrobe()
    next.saver.load(next.saver.schema.parse(saved))
    next.events.emit('session:started', {} as never)
    const mine = next.windows['wardrobe:editor']!.component().props.closet
    expect([mine.outfits.value, mine.colors.value]).toEqual([saved.outfits, saved.colors])
    next.data.has = false
    next.events.emit('session:started', {} as never)
    expect([mine.outfits.value, mine.colors.value]).toEqual([[], []])
  })

  it('outfits from before heads were chosen are as they were; a head, the size of a pattern and a patch go through a save', () => {
    const outfit = { skin: 'player:curly', palette: { h: '#8fd3c0' }, clothing: {}, wear: { hat: 'worn:beret' } }
    const old = { outfits: [{ id: 2, name: 'Морской', outfit }], colors: ['#123456'] }
    const cloth = { quality: 'patterned', color: '#112233', pattern: 'dots', size: 'large' }
    const now = { ...old, outfits: [{ id: 1, name: '', outfit: { ...outfit, head: 'player:professor', clothing: { t: cloth, backPatch: cloth } } }] }
    for (const [data, version] of [
      [old, 1],
      [now, 2],
    ] as const) {
      const g = withWardrobe()
      g.saver.load(g.saver.schema.parse(upgrade(g.saver, JSON.parse(JSON.stringify(data)), version)))
      expect(JSON.parse(JSON.stringify(g.saver.save()))).toEqual(data)
    }
  })

  it('outfits kept in 0.99.0 are read and can be put on whole', () => {
    const { version, data } = released.closet
    const g = withWardrobe()
    g.saver.load(g.saver.schema.parse(upgrade(g.saver, structuredClone(data), version)))
    expect([version, JSON.parse(JSON.stringify(g.saver.save()))]).toEqual([1, data])
    for (const { outfit } of data.outfits) expect(mend(outfit, STOCK)).toEqual({ outfit, whole: true })
  })

  it('a mood and a walk on the spot last while the window is open', () => {
    const g = withWardrobe()
    const moods: string[] = []
    Object.assign(g.services, { 'faces:control': { mood: (_: Entity, mood: string) => void moods.push(mood) } })
    Object.assign(g.me, { biped: { speed: 0 }, view: {} })
    const { trying } = g.windows['wardrobe:editor']!.component().props
    g.events.emit('ui:opened', { id: 'wardrobe:editor' } as never)
    trying.mood.value = 'joy'
    trying.walking.value = true
    g.frame()
    g.frame()
    expect([g.me.biped!.speed, moods]).toEqual([1, ['joy']])
    Object.assign(g.me, { view: {} }) // (another body: another face to tell)
    g.frame()
    expect(moods).toEqual(['joy', 'joy'])
    g.events.emit('ui:closed', { id: 'wardrobe:editor' } as never)
    g.me.biped!.speed = 0
    g.frame()
    expect([g.me.biped!.speed, moods.at(-1)]).toEqual([0, 'neutral'])
  })

  it('an evening is tried on where one stands, by day; it goes with the window, and by night there is none', () => {
    const g = withWardrobe()
    const { trying } = g.windows['wardrobe:editor']!.component().props
    const lamp = (isNight = false) =>
      g.hooks.run(
        'light:adjust',
        {
          sun: new THREE.Color('white'),
          sunIntensity: 2,
          sky: new THREE.Color('white'),
          ground: new THREE.Color('white'),
          ambient: 1,
          background: new THREE.Color('white'),
          dir: [0, 1, 0],
          isNight,
          gloom: 0,
        },
        { hour: 12 },
      )
    const draw = () => g.systems.find((s) => s.id === 'studio')!.run({ dt: 1, time: 0 })
    draw()
    expect([lamp().ambient, trying.light]).toEqual([1, 'here'])
    trying.evening.value = true
    draw()
    expect([lamp().ambient, lamp().sunIntensity]).toEqual([0.5, 1])
    expect(lamp().sky.getHexString()).not.toBe('ffffff')
    expect([lamp(true).ambient, trying.light]).toEqual([1, null])
    g.events.emit('ui:opened', { id: 'wardrobe:editor' } as never)
    g.events.emit('ui:closed', { id: 'wardrobe:editor' } as never)
    draw()
    expect(lamp().ambient).toBe(1)
  })
})
