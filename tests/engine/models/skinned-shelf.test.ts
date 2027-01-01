/** A character's file leaves memory some time after the last one who wears it, and comes back with the next. */
import { BufferGeometry, Mesh, MeshStandardMaterial, Quaternion, Scene, Texture, type Object3D } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { ModelDefSchema, RigDefSchema } from '../../../src/engine/models/defs'
import { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import { Shelf, type Kept } from '../../../src/engine/models/skinnedShelf'
import { LAYS, type SkinnedAnim } from '../../../src/engine/models/skinnedTypes'
import { Registry } from '../../../src/engine/registry/Registry'
import { disposeView } from '../../../src/engine/render/disposeView'
import { applyCharacterLook } from '../../../src/engine/render/look'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { cast } from '../../helpers/cast'
import { noPictures } from '../../helpers/models'

/** Lets what was promised so far come true. */
const settle = () => new Promise((done) => setTimeout(done))

describe('a shelf', () => {
  /** A shelf of names, each file with a number of its own; it comes when the test says so, or at once. */
  function shelf() {
    const freed: string[] = []
    const arrive: Array<(thing: string | null) => void> = []
    let files = 0
    const all = new Shelf<string>((thing) => void freed.push(thing))
    /** What was taken of each name and not given back yet. */
    const taken = new Map<string, Kept<string>[]>()
    const at = {
      take(key: string, load: () => Promise<string | null>, brief = false) {
        const k = all.take(key, load, brief)
        taken.set(key, [...(taken.get(key) ?? []), k])
        return k.coming
      },
      giveBack: (key: string) => all.giveBack(taken.get(key)!.pop()!),
      held: (key: string) => taken.get(key) ?? [],
      giveBackOne: (k: Kept<string>) => all.giveBack(k),
      tidy: (dt: number, keep: number) => all.tidy(dt, keep),
      clear: () => all.clear(),
    }
    const load = vi.fn(() => Promise.resolve(`file ${++files}` as string | null))
    const slow = vi.fn(() => new Promise<string | null>((done) => arrive.push(done)))
    return { at, freed, arrive, load, slow }
  }

  it('frees what nobody has used for so long', async () => {
    const { at, freed, load } = shelf()
    await at.take('a', load)
    at.giveBack('a')
    at.tidy(100, 180)
    expect(freed).toEqual([])
    at.tidy(81, 180)
    at.tidy(999, 180)
    expect(freed).toEqual(['file 1'])
  })

  it('keeps what is on stage, however long', async () => {
    const { at, freed, load } = shelf()
    await at.take('a', load)
    await at.take('a', load)
    at.giveBack('a')
    at.tidy(999, 180)
    expect(freed).toEqual([])
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('frees what was taken for a picture alone sooner, unless somebody had it to wear', async () => {
    const { at, freed, load } = shelf()
    for (const key of ['picture', 'worn']) {
      await at.take(key, load, true)
      at.giveBack(key)
    }
    await at.take('worn', load)
    at.giveBack('worn')
    at.tidy(5, 180)
    expect(freed).toEqual([])
    at.tidy(16, 180)
    expect(freed).toEqual(['file 1'])
    at.tidy(180, 180)
    expect(freed).toHaveLength(2)
  })

  it('counts who asked before the file came', async () => {
    const { at, freed, arrive, slow } = shelf()
    const here = at.take('a', slow)
    at.tidy(999, 180)
    arrive[0]!('file')
    expect(await here).toBe('file')
    at.tidy(999, 180)
    expect(freed).toEqual([])
  })

  it('counts the time from when it was last put back', async () => {
    const { at, freed, load } = shelf()
    for (let i = 0; i < 3; i++) {
      await at.take('a', load)
      at.giveBack('a')
      at.tidy(100, 180)
    }
    expect(freed).toEqual([])
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('a file whose only one left before it came is there, and goes in its time', async () => {
    const { at, freed, arrive, slow } = shelf()
    void at.take('a', slow)
    at.giveBack('a')
    at.tidy(999, 180)
    arrive[0]!('file')
    await settle()
    at.tidy(100, 180)
    expect(freed).toEqual([])
    at.tidy(100, 180)
    expect(freed).toEqual(['file'])
  })

  it('reads the file again for whoever comes back', async () => {
    const { at, load } = shelf()
    await at.take('a', load)
    at.giveBack('a')
    at.tidy(181, 180)
    expect(await at.take('a', load)).toBe('file 2')
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('keeps everything for ever when told to', async () => {
    const { at, freed, load } = shelf()
    await at.take('a', load)
    at.giveBack('a')
    at.tidy(1e9, 0)
    expect(freed).toEqual([])
  })

  it('tries a broken file again, but not before nobody has wanted it for so long, and has nothing to free of it', async () => {
    const { at, freed } = shelf()
    const broken = vi.fn(() => Promise.resolve(null))
    for (let i = 0; i < 3; i++) {
      expect(await at.take('a', broken)).toBeNull()
      at.giveBack('a')
      at.tidy(100, 180)
    }
    expect(broken).toHaveBeenCalledTimes(1)
    at.tidy(100, 180)
    expect(await at.take('a', broken)).toBeNull()
    expect(broken).toHaveBeenCalledTimes(2)
    expect(freed).toEqual([])
    // (or until all is read anew)
    at.giveBack('a')
    at.clear()
    await at.take('a', broken)
    expect(broken).toHaveBeenCalledTimes(3)
  })

  it('one that could not be had at all is asked for by the next who wants it, and the first gives nothing back of the new one', async () => {
    const { at, freed, load } = shelf()
    expect(await at.take('a', () => Promise.reject(new Error('no network')))).toBeNull()
    const [lost] = at.held('a')
    expect(await at.take('a', load)).toBe('file 1')
    at.giveBackOne(lost!)
    at.tidy(999, 180)
    expect(freed).toEqual([])
  })

  it('a broken file somebody waits for is left alone, and all of them are counted', async () => {
    const { at, load } = shelf()
    const broken = vi.fn(() => Promise.resolve(null))
    await Promise.all([at.take('a', broken), at.take('a', broken)])
    at.giveBack('a')
    at.tidy(999, 180)
    expect(await at.take('a', load)).toBeNull()
    at.giveBack('a')
    at.giveBack('a')
    at.tidy(181, 180)
    expect(await at.take('a', load)).toBe('file 1')
    expect(broken).toHaveBeenCalledTimes(1)
  })

  it('one that turns out broken after everybody left is tried again in its time', async () => {
    const { at, arrive, load, slow } = shelf()
    void at.take('a', slow)
    at.giveBack('a')
    at.tidy(999, 180)
    arrive[0]!(null)
    await settle()
    at.tidy(100, 180)
    expect(await at.take('a', load)).toBeNull()
    at.giveBack('a')
    at.tidy(181, 180)
    expect(await at.take('a', load)).toBe('file 1')
  })

  it('cleared, it frees everything once, and what was on its way as it comes', async () => {
    const { at, freed, arrive, load, slow } = shelf()
    await at.take('a', load)
    const late = at.take('b', slow)
    at.clear()
    expect(freed).toEqual(['file 1'])
    arrive[0]!('late')
    expect(await late).toBeNull()
    at.giveBack('a')
    at.tidy(999, 180)
    expect(freed).toEqual(['file 1', 'late'])
  })
})

describe('characters and their files', () => {
  const open: ModelLibrary[] = []
  afterEach(() => {
    for (const lib of open.splice(0)) lib.dispose()
    vi.unstubAllGlobals()
  })

  /** A library whose files are made here: `files` are those read so far, `freed` those whose picture is freed. */
  function library(slow = false) {
    const models = new Registry('models', ModelDefSchema)
    for (const id of ['t:cat', 't:dog']) {
      models.register({ id, url: id, skinned: { height: 1, clips: {}, light: `${id}_light` } } as never, 't')
      models.register({ id: `${id}_light`, url: `${id}_light` } as never, 't')
    }
    const lib = new ModelLibrary(createSceneUniforms(), models, new Registry('rigs', RigDefSchema))
    const files: string[] = []
    const freed: string[] = []
    const arrive: Array<() => void> = []
    const load = async (id: string, light: boolean) => {
      const name = `${id}${light ? '_light' : ''} ${files.length + 1}`
      files.push(name)
      if (slow) await new Promise<void>((done) => arrive.push(done))
      const map = new Texture()
      map.addEventListener('dispose', () => void freed.push(name))
      const scene = new Scene()
      scene.add(new Mesh(new BufferGeometry(), new MeshStandardMaterial({ map })))
      const lays = Object.fromEntries(LAYS.map((lay) => [lay, []]))
      return { scene, pictures: noPictures(), scale: 1, clips: new Map(), roles: {}, hits: {}, grip: new Quaternion(), lays, soft: [], idleRise: 0 }
    }
    Object.assign(lib.skinned, { load })
    open.push(lib)
    /** So many seconds of pictures. */
    const wait = (seconds: number) => lib.updateFur(1, seconds)
    return { lib, files, freed, arrive, wait }
  }
  const shown = (view: Object3D) => expect.poll(() => view.children.length).toBe(1)

  it('the file goes three minutes after the last of them, and one who comes back has a body', async () => {
    const { lib, files, freed, wait } = library()
    const [one, other] = [lib.skinned.create('t:cat'), lib.skinned.create('t:cat')]
    await Promise.all([one, other].map(shown))
    disposeView(one)
    wait(999)
    expect(freed).toEqual([])
    disposeView(other)
    wait(179)
    expect(freed).toEqual([])
    wait(2)
    expect(freed).toEqual(['t:cat 1'])
    await shown(lib.skinned.create('t:cat'))
    expect(files).toEqual(['t:cat 1', 't:cat 2'])
  })

  it('one let go twice is still one: the other keeps the file', async () => {
    const { lib, freed, wait } = library()
    const [one, other] = [lib.skinned.create('t:cat'), lib.skinned.create('t:cat')]
    await shown(other)
    ;(one.userData.skinned as SkinnedAnim).dispose()
    disposeView(one)
    wait(999)
    expect(freed).toEqual([])
    disposeView(other)
    wait(999)
    expect(freed).toEqual(['t:cat 1'])
  })

  it('one let go before the file came gives it back once', async () => {
    const { lib, freed, arrive, wait } = library(true)
    const [gone, stays] = [lib.skinned.create('t:cat'), lib.skinned.create('t:cat')]
    disposeView(gone)
    arrive[0]!()
    await shown(stays)
    disposeView(gone)
    wait(999)
    expect(freed).toEqual([])
    expect(gone.children).toHaveLength(0)
  })

  it('the light file and the full one are counted apart', async () => {
    const { lib, freed, wait } = library()
    const full = lib.skinned.create('t:cat')
    await shown(full)
    lib.skinned.light = true
    const light = lib.skinned.create('t:cat')
    await shown(light)
    disposeView(full)
    wait(999)
    expect(freed).toEqual(['t:cat 1'])
    disposeView(light)
    wait(999)
    expect(freed).toEqual(['t:cat 1', 't:cat_light 2'])
  })

  it('views of before the content was read again give nothing back of the new file', async () => {
    const { lib, freed, wait } = library()
    const old = lib.skinned.create('t:cat')
    await shown(old)
    lib.clear()
    expect(freed).toEqual(['t:cat 1'])
    // (a portrait asks before the old views are taken down)
    const portrait = lib.skinned.create('t:cat')
    await shown(portrait)
    disposeView(old)
    wait(999)
    expect(freed).toEqual(['t:cat 1'])
    disposeView(portrait)
    wait(999)
    expect(freed).toEqual(['t:cat 1', 't:cat 2'])
  })

  it('one who waited through the content being read again uses the new file, once', async () => {
    const { lib, files, freed, arrive, wait } = library(true)
    const view = lib.skinned.create('t:cat')
    lib.clear()
    arrive[0]!()
    await expect.poll(() => files.length).toBe(2)
    arrive[1]!()
    await shown(view)
    wait(999)
    expect(freed).toEqual(['t:cat 1'])
    disposeView(view)
    wait(999)
    expect(freed).toEqual(['t:cat 1', 't:cat 2'])
  })

  it('one whose file could not be read stands there once it can be, when it is asked for again', async () => {
    const { lib, wait } = library()
    const skinned = lib.skinned as unknown as { load(id: string, light: boolean): Promise<unknown> }
    const { load } = skinned
    const broken = vi.fn(() => Promise.resolve(null))
    skinned.load = broken
    const [one, other, gone] = [1, 2, 3].map(() => lib.skinned.create('t:cat')) as [Object3D, Object3D, Object3D]
    await settle()
    disposeView(gone)
    wait(999)
    await settle()
    expect(broken).toHaveBeenCalledTimes(1)
    lib.skinned.askAgain()
    await settle()
    expect(broken).toHaveBeenCalledTimes(2)
    expect(one.children).toHaveLength(0)
    const again = vi.fn(load)
    skinned.load = again
    lib.skinned.askAgain()
    await Promise.all([one, other].map(shown))
    // (one file for both, and nobody asks any more)
    lib.skinned.askAgain()
    await settle()
    expect(again).toHaveBeenCalledTimes(1)
    expect(gone.children).toHaveLength(0)
  })

  it('a file of clips that could not be read is not read again by everyone who borrows them, but the next time it is asked for', async () => {
    const { lib } = library()
    const { motions } = lib.skinned as unknown as { motions: { of(id: string): Promise<unknown>; load: unknown } }
    const later = () => lib.skinned.askAgain()
    const read = vi.fn((): Promise<unknown> => Promise.resolve(null))
    motions.load = read
    for (let i = 0; i < 3; i++) expect(await motions.of('t:cat')).toBeNull()
    expect(read).toHaveBeenCalledTimes(1)
    later()
    read.mockImplementation(() => Promise.reject(new Error('no')))
    for (let i = 0; i < 2; i++) await expect(motions.of('t:cat')).rejects.toThrow('no')
    expect(read).toHaveBeenCalledTimes(2)
    later()
    read.mockImplementation(() => Promise.resolve({}))
    for (let i = 0; i < 2; i++) expect(await motions.of('t:cat')).toEqual({})
    later()
    await motions.of('t:cat')
    expect(read).toHaveBeenCalledTimes(3)
  })

  it('how long is a setting', async () => {
    const { lib, freed, wait } = library()
    const render = (picturesKept?: number) => EngineConfigSchema.parse({ render: { picturesKept } }).render
    expect(render().picturesKept).toBe(180)
    const look = (keep: number) => applyCharacterLook(lib.uniforms, lib, { batches: {}, worn: {}, feet: {} } as never, render(keep))
    const view = lib.skinned.create('t:cat')
    await shown(view)
    disposeView(view)
    const was = look(0)
    wait(1e6)
    expect(freed).toEqual([])
    // (and changing it builds nobody anew)
    expect(look(10)).toBe(was)
    wait(11)
    expect(freed).toEqual(['t:cat 1'])
  })
})

it('a real character whose file was read again stands and walks as before: its clips, kept meanwhile, are not worked over twice', async () => {
  try {
    const [first] = await cast(['events:bruno'])
    const { lib } = first!
    // (everyone stands in a moment of their own by chance: here in the same one. While a file loads chance is
    // chance: the clips get their ids by it)
    const chance = Math.random
    let same = false
    vi.stubGlobal('Math', Object.create(Math, { random: { value: () => (same ? 0.5 : chance()) } }))
    const walk = async () => {
      same = true
      const view = lib.create('events:bruno')
      same = false
      await vi.waitFor(() => expect(view.children.length).toBe(1), 20_000)
      same = true
      const anim = view.userData.skinned as SkinnedAnim
      anim.gait(1, 1)
      for (let i = 0; i < 90; i++) anim.update(1 / 60)
      view.updateMatrixWorld(true)
      const pose = ['footL', 'footR', 'handR'].flatMap((bone) => view.getObjectByName(bone)!.matrixWorld.toArray())
      disposeView(view)
      same = false
      return { names: [...anim.names], pose: pose.map((x) => +x.toFixed(4)) }
    }
    const before = await walk()
    const freed = vi.fn()
    first!.skin.geometry.addEventListener('dispose', freed)
    disposeView(first!.view)
    lib.tidy(181)
    expect(freed).toHaveBeenCalledTimes(1)
    expect(await walk()).toEqual(before)
  } finally {
    vi.unstubAllGlobals()
  }
})
