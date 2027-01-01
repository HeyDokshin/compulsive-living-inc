/**
 * Every plugin's `migrate` turns a save of its older version into one it loads, and nothing of the old data is
 * lost on the way (HEY-171). Each plugin is loaded as it is in the game; its saver is taken, given version-1
 * data, and what it saves afterwards is checked.
 */
import { readdirSync, readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it, vi } from 'vitest'
import administration from '../../src/plugins/administration'
import balloons from '../../src/plugins/balloons'
import bottles from '../../src/plugins/bottles'
import characters from '../../src/plugins/characters'
import crafting from '../../src/plugins/crafting'
import decor from '../../src/plugins/decor'
import expeditions from '../../src/plugins/expeditions'
import festivals from '../../src/plugins/festivals'
import garden from '../../src/plugins/garden'
import house from '../../src/plugins/house'
import items from '../../src/plugins/items'
import landscaping from '../../src/plugins/landscaping'
import lighthouse from '../../src/plugins/lighthouse'
import mail from '../../src/plugins/mail'
import museum from '../../src/plugins/museum'
import minimap from '../../src/plugins/minimap'
import nature from '../../src/plugins/nature'
import projects from '../../src/plugins/projects'
import shop from '../../src/plugins/shop'
import storage from '../../src/plugins/storage'
import terrain from '../../src/plugins/terrain'
import villagers from '../../src/plugins/villagers'
import { Entities } from '../../src/engine/ecs/Entities'
import { EventBus } from '../../src/engine/events/EventBus'
import { Hooks } from '../../src/engine/events/Hooks'
import { Registry } from '../../src/engine/registry/Registry'
import { componentVersions, restoreEntities } from '../../src/engine/save/codec'
import released from '../fixtures/heroes-0.99.0.json'
import { fakeGame, nothing } from '../helpers/fakeApi'
import { repoJson5 } from '../helpers/content'
import { upgrade, type Saver } from '../helpers/saves'
import { encodeRuns } from '../../src/shared/runs'
import type { Migrations } from '../../src/engine/save/versions'
import { ROOT, walk } from '../architecture/sources'

/** The characters there are: models with a skeleton. */
const CHARACTERS = walk(`${ROOT}/content`, /^models\.json5$/).flatMap((path) =>
  (JSON5.parse(readFileSync(path, 'utf8')) as Array<{ id: string; skinned?: object }>).flatMap((m) => (m.skinned ? [m.id] : [])),
)

/**
 * A plugin loaded, its saver (the first, or the one of a part of its save: `'research'`), and a round trip through it
 * from version 1. `config`: what the test's island has set of the plugin's config (the rest is as the plugin has it).
 */
function saverOf(plugin: { id: string; setup?(api: never): void }, part?: string, config: object = {}) {
  const g = fakeGame()
  const savers: Array<Saver & { part?: string }> = []
  Object.assign(g.api, {
    testing: false,
    save: { hasData: true, register: (s: Saver, part?: string) => void savers.push({ ...s, part }) },
    config: { define: (s: { parse(v: unknown): unknown }) => s.parse(config), onChange: () => {} },
    interiors: { current: null, roomAt: () => null, define: () => {} },
  })
  g.load(plugin as never)
  const saver = (part ? savers.find((s) => s.part === part) : savers[0])!
  expect(saver, `${plugin.id}: a saver${part ? ` of '${part}'` : ''}`).toBeDefined()
  return {
    g,
    saver,
    /** Version-1 data as an old island has it: migrated, loaded, saved again (as JSON, as on disk). */
    fromV1: (old: unknown) => {
      expect(saver.version).toBeGreaterThan(1)
      expect(saver.migrations).toBeTypeOf('object')
      saver.load(upgrade(saver, JSON.parse(JSON.stringify(old)), 1))
      return JSON.parse(JSON.stringify(saver.save()))
    },
  }
}

/**
 * Where each plugin whose save (or a saved component) has moved past its first version is tested from an older one:
 * here, unless another file is named. A plugin that raises its `version` has to be put in — with the test.
 */
const TESTED: Record<string, string> = {
  administration: 'tests/integration/save-migrations.test.ts',
  balloons: 'tests/integration/save-migrations.test.ts',
  bottles: 'tests/integration/save-migrations.test.ts',
  characters: 'tests/integration/save-migrations.test.ts',
  crafting: 'tests/integration/save-migrations.test.ts',
  decor: 'tests/integration/save-migrations.test.ts',
  expeditions: 'tests/integration/save-migrations.test.ts',
  garden: 'tests/integration/save-migrations.test.ts',
  house: 'tests/integration/save-migrations.test.ts',
  items: 'tests/integration/save-migrations.test.ts',
  landscaping: 'tests/integration/save-migrations.test.ts',
  lighthouse: 'tests/integration/save-migrations.test.ts',
  mail: 'tests/integration/save-migrations.test.ts',
  meadow: 'tests/plugins/meadow/meadow.test.ts',
  museum: 'tests/integration/save-migrations.test.ts',
  minimap: 'tests/integration/save-migrations.test.ts',
  nature: 'tests/integration/save-migrations.test.ts',
  projects: 'tests/integration/save-migrations.test.ts',
  shop: 'tests/integration/save-migrations.test.ts',
  storage: 'tests/integration/save-migrations.test.ts',
  terrain: 'tests/integration/save-migrations.test.ts',
  treasure: 'tests/integration/finds-plugins.test.ts',
  villagers: 'tests/integration/save-migrations.test.ts',
  wardrobe: 'tests/plugins/wardrobe/wardrobe-plugin.test.ts',
  workshops: 'tests/plugins/workshops/workshops.test.ts',
}

describe('every save that has an older version', () => {
  const plugins = readdirSync(`${ROOT}/src/plugins`, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
  /** Plugins that say `version: 2` or more anywhere in their code (a saver's, or a saved component's). */
  const moved = plugins.filter((id) =>
    (readdirSync(`${ROOT}/src/plugins/${id}`, { recursive: true }) as string[])
      .filter((f) => /\.tsx?$/.test(f))
      .some((f) => /\bversion: (?:[2-9]|\d\d)/.test(readFileSync(`${ROOT}/src/plugins/${id}/${f}`, 'utf8'))),
  )

  it('is loaded from one in a test', () => {
    expect(moved.length).toBeGreaterThan(10)
    expect(moved.filter((id) => !TESTED[id])).toEqual([])
    // and nothing is listed that has gone
    expect(Object.keys(TESTED).filter((id) => !moved.includes(id))).toEqual([])
  })

  it.each(Object.entries(TESTED))('%s: the file named brings its old data up (`upgrade`, `fromV1` or its `migrations`)', (id, file) => {
    const text = readFileSync(`${ROOT}/${file}`, 'utf8')
    expect(text).toMatch(new RegExp(`plugins/${id}\\b`))
    expect(text).toMatch(/upgrade[(<]|fromV1\(|migrations!?\[|migrate\w+\(/)
  })
})

describe('saves of older versions', () => {
  it('villagers: residents and their friendship stay; news and those who left start empty', () => {
    const { fromV1 } = saverOf(villagers)
    const after = fromV1({ residents: { 'villagers:rue': { points: 120, day: 3 } }, nextArrival: 12 })
    expect(after.nextArrival).toBe(12)
    expect(after.residents['villagers:rue']).toMatchObject({ points: 120, day: 3 })
    expect(after.residents['villagers:rue'].level).toBe(5) // known before letters, at all five hearts: no letter owed
    expect(after.tourists).toEqual({ queue: [], here: null, next: -1 }) // from before tourists: none yet
    expect(after.residents['villagers:rue'].tent).toBe(false) // from before tents: they have a house
    expect(after.news).toEqual([])
    expect(after.past).toEqual({})
  })

  it('villagers: those who left before houses were remembered come back to a tent', () => {
    const { saver } = saverOf(villagers)
    const v4 = { residents: {}, nextArrival: 3, news: [], past: { 'villagers:rue': { points: 40, met: true } }, tourists: { queue: [], here: null, next: -1 } }
    saver.load(upgrade(saver, JSON.parse(JSON.stringify(v4)), 4))
    expect(JSON.parse(JSON.stringify(saver.save())).past['villagers:rue']).toEqual({ points: 40, met: true, house: false })
  })

  it('model: the scarf of a skinned neighbour moves out of the rig’s parts to what they wear; everybody else stays', () => {
    const defs = new Entities(new Registry('prefabs') as never, new EventBus() as never, new Hooks() as never)
    const rig = { shape: 'rig', ref: 'core:chibi', size: [1, 1, 1], color: '#fff', anchor: 'bottom' }
    const saved = [
      { ...rig, skin: 'villagers:rue', palette: { k: '#b63750' }, parts: { wrap: 'wardrobe:neck_scarf_cozy' } },
      { ...rig, skin: 'villagers:zefirka', parts: { hat: 'wardrobe:hat_chef', wrap: 'none' } },
      { ...rig, parts: { hat: 'wardrobe:hat_chef' } },
    ]
    expect(restoreEntities(saved.map((model, i) => ({ components: { uid: i + 1, model } })) as never, defs)).toEqual([])
    const now = defs.world.entities.map((e) => e.model!)
    const body = { ...rig, shape: 'skinned' }
    expect(now[0]).toEqual({ ...body, ref: 'villagers:rue', palette: { k: '#b63750' }, wear: { wrap: 'wardrobe:neck_scarf_cozy' } })
    expect(now[1]).toEqual({ ...body, ref: 'villagers:zefirka' })
    expect(now[2]).toEqual({ ...body, ref: 'player:boy' })
    expect(componentVersions(defs).model).toBe(7)
  })

  describe('model: a character is its skinned model and nothing else', () => {
    const plain = { size: [1, 1, 1], color: '#fff', anchor: 'bottom' }
    const chibi = { ...plain, shape: 'rig', ref: 'core:chibi' }
    /** Somebody of a save, as they come back; every version that could write them says the same. */
    const back = (model: object, versions = [1, 2, 3]) => {
      const all = versions.map((version) => {
        const defs = new Entities(new Registry('prefabs') as never, new EventBus() as never, new Hooks() as never)
        expect(restoreEntities([{ components: { uid: 1, model } }] as never, defs, { model: version })).toEqual([])
        return defs.world.entities[0]!.model!
      })
      for (const one of all) expect(one).toEqual(all[0])
      return all[0]!
    }

    it('keeps their colours, cloths, scarf and lashes; the rig underneath is gone, and 1 is the model’s own height', () => {
      const look = {
        palette: { s: '#eef0f3' },
        clothing: { t: { quality: 'normal', color: '#2b3f66' } },
        wear: { wrap: 'wardrobe:neck_scarf_cozy' },
        face: { lashes: 0 },
      }
      const old = { ...chibi, ...look, skin: 'villagers:zefirka', scale: 1.06 / 12, parts: { head: 'villagers:head_rabbit' } }
      expect(back(old)).toEqual({ ...plain, ...look, shape: 'skinned', ref: 'villagers:zefirka', scale: 1.06 })
      expect(back({ ...chibi, skin: 'events:pip' })).toEqual({ ...plain, shape: 'skinned', ref: 'events:pip' })
    })

    it.each([
      ['villagers:head_fox', 'villagers:iriska'],
      ['villagers:head_sheep', 'villagers:pugovka'],
      ['events:head_badger', 'events:bruno'],
      ['onboarding:head_capybara', 'onboarding:kapa'],
      ['lighthouse:head_walrus', 'workshops:lukyan'],
      ['a_mod:head_of_its_own', 'player:boy'],
      [undefined, 'player:boy'],
    ])('put together of pieces (%s) and claimed by nobody: the model nearest to them, in the colours it was made in', (head, ref) => {
      const old = { ...chibi, palette: { s: '#c96a3a' }, scale: 0.9 / 12, face: { eyeSize: 0.6 }, ...(head ? { parts: { head } } : {}) }
      expect(back(old)).toEqual({ ...plain, shape: 'skinned', ref, scale: 0.9 })
    })

    it.each(
      'badger bear capybara cat deer duck fox frog goat hedgehog koala moose mouse otter owl penguin pig rabbit raccoon sheep squirrel walrus'.split(' '),
    )('…and the head called %s has such a character: an animal, not a boy', (animal) => {
      const { ref } = back({ ...chibi, parts: { head: `villagers:head_${animal}` } }, [3])
      expect(CHARACTERS).toContain(ref)
      expect(ref).not.toMatch(/^player:/)
    })

    it('leaves the rigs of what is no person alone, and everything else', () => {
      for (const model of [
        { ...plain, shape: 'rig', ref: 'nature:sapling', palette: { l: '#77aa55' }, instanced: true },
        { ...plain, shape: 'rig', ref: 'collection:moth', parts: { wingL: 'collection:wing' }, scale: 0.02 },
        { ...plain, shape: 'voxel', ref: 'core:chest', scale: 0.5 },
        { ...plain, shape: 'box' },
      ])
        expect(back(model)).toEqual(model)
    })
  })

  describe('model: the hero', () => {
    const rig = { shape: 'rig', ref: 'core:chibi', size: [1, 1, 1], color: '#fff', anchor: 'bottom' }
    const cloth = (color: string, more = {}) => ({ quality: 'normal', color, ...more })
    /** The hero of a save of that version, as he comes back. */
    const back = (model: object, version = 2) => {
      const defs = new Entities(new Registry('prefabs') as never, new EventBus() as never, new Hooks() as never)
      const saved = [{ components: { uid: 1, player: {}, model: { ...rig, ...model } } }]
      expect(restoreEntities(saved as never, defs, { model: version })).toEqual([])
      return defs.world.entities[0]!.model!
    }

    it('with a ready-made body looks as he did: no palette, cloth or part of the rig underneath comes out', () => {
      const palette = { h: '#523426', s: '#fad6be', t: '#ff0000', p: '#7f5435', a: '#c8ab86', c: '#f6efe4' }
      const old = { skin: 'player:professor', palette, clothing: { top: cloth('#00ff00') }, parts: { hat: 'wardrobe:hat_chef' }, face: { eyeColor: '#0000ff' } }
      for (const version of [1, 2]) expect(back(old, version)).toEqual({ ...rig, shape: 'skinned', ref: 'player:professor' })
    })

    it('put together from pieces gets the nearest body, with his colours, his cloths and what he wore', () => {
      const old = {
        skin: '',
        palette: { h: '#f2cf7e', s: '#c48c6a', e: '#3f6fa8', t: '#d4653b', u: '#6b7e52', p: '#5c606b', o: '#c8504a', a: '#b8322c', c: '#f6efe4' },
        parts: {
          head: 'core:chibi_head_spiky',
          hat: 'wardrobe:hat_postman',
          glasses: 'wardrobe:glasses_round',
          neck: 'wardrobe:neck_scarf_striped',
          bag: 'none',
          outer: 'none',
        },
        clothing: { top: cloth('#d4653b', { weave: 'rib' }), legL: cloth('#5c606b'), legR: cloth('#5c606b'), hat: cloth('#b8322c', { quality: 'mythical' }) },
        face: { eyeSize: 0.6 },
      }
      expect(back(old)).toEqual({
        ...rig,
        shape: 'skinned',
        ref: 'player:boy',
        // (the coat he had not on stays off)
        palette: { h: '#f2cf7e', s: '#c48c6a', e: '#3f6fa8', t: '#d4653b', p: '#5c606b', o: '#c8504a', H: '#b8322c' },
        clothing: { t: cloth('#d4653b', { weave: 'rib' }), p: cloth('#5c606b'), hat: cloth('#b8322c', { quality: 'mythical' }) },
        wear: { hat: 'worn:captain_cap', glasses: 'worn:round_glasses', wrap: 'wardrobe:neck_scarf_striped' },
      })
    })

    it.each([
      [{ head: 'core:chibi_head' }, 'player:boy'],
      [{ head: 'core:chibi_head_beret' }, 'player:boy'],
      [{ head: 'core:chibi_head_buns' }, 'player:curly'],
      [{ head: 'core:chibi_head_curly' }, 'player:curly'],
      [{ head: 'wardrobe:head_topbun' }, 'player:maggie'],
      [{ head: 'core:chibi_head_long' }, 'player:maggie'],
      [{ head: 'wardrobe:head_grandpa' }, 'player:professor'],
      [{ head: 'core:chibi_head_curly', facial: 'wardrobe:facial_beard' }, 'player:sailor'],
      [{ head: 'core:chibi_head', facial: 'wardrobe:facial_mustache' }, 'player:professor'],
      [{}, 'player:boy'],
    ])('%o has the hair of %s', (parts, body) => expect(back({ skin: '', parts }).ref).toBe(body))

    it('from before there were ready-made bodies is one put together from pieces, the backpack of the rig on', () => {
      const now = back({ palette: { h: '#2a2228', a: '#e58872' } }, 1)
      expect(now).toMatchObject({ ref: 'player:boy', palette: { h: '#2a2228', B: '#e58872' }, wear: { bag: 'worn:backpack' } })
    })

    it('in what the workshops gave: a kerchief of its colour, for a scarf there is no room under', () => {
      const parts = { top: 'workshops:cape', bag: 'none' }
      expect(back({ skin: '', palette: { t: '#629895' }, parts })).toMatchObject({ palette: { t: '#629895', N: '#629895' }, wear: { neck: 'worn:kerchief' } })
      expect(back({ skin: '', parts: { ...parts, neck: 'wardrobe:neck_scarf_cozy' } }).wear).toEqual({ wrap: 'wardrobe:neck_scarf_cozy' })
    })

    it('leaves what the body has no place for behind, with its colour and cloth', () => {
      const parts = { hat: 'wardrobe:hat_postman', glasses: 'wardrobe:glasses_round', neck: 'wardrobe:neck_scarf_cozy', bag: 'wardrobe:bag_satchel' }
      const all = { hat: 'worn:captain_cap', glasses: 'worn:round_glasses', wrap: 'wardrobe:neck_scarf_cozy', bag: 'worn:satchel' }
      const heads = {
        'player:boy': 'core:chibi_head',
        'player:maggie': 'wardrobe:head_topbun',
        'player:professor': 'wardrobe:head_grandpa',
        'player:curly': 'core:chibi_head_curly',
      }
      const sailor = { ...parts, head: 'core:chibi_head', facial: 'wardrobe:facial_beard' }
      const bodies = repoJson5<Array<{ id: string; skinned: { attachment: Array<{ slot: string }> } }>>('content/player/models.json5')
      const cases = [...Object.entries(heads).map(([skin, head]) => [skin, { ...parts, head }] as const), ['player:sailor', sailor] as const]
      for (const [skin, on] of cases) {
        const clothing = { hat: cloth('#b8322c', { quality: 'mythical' }), neck: cloth('#445566', { weave: 'rib' }) }
        const now = back({ skin: '', palette: { a: '#b8322c', k: '#445566' }, clothing, parts: on })
        const slots = bodies.find((m) => m.id === skin)!.skinned.attachment.map((a) => a.slot)
        expect([skin, now.wear]).toEqual([skin, Object.fromEntries(Object.entries(all).filter(([slot]) => slots.includes(slot)))])
        expect([skin, 'H' in now.palette!, 'hat' in now.clothing!]).toEqual([skin, slots.includes('hat'), slots.includes('hat')])
        expect([skin, 'wrap' in now.clothing! || 'neck' in now.clothing!]).toEqual([skin, slots.includes('wrap')])
      }
    })

    it('with buns: the overalls take the colour of the trousers, unless he had overalls on', () => {
      const palette = { u: '#111111', p: '#222222', a: '#333333' }
      const head = 'core:chibi_head_buns'
      expect(back({ skin: '', palette, parts: { head, bag: 'none' } }).palette).toEqual({ u: '#222222', p: '#222222' })
      const all = { head, bag: 'none', outer: 'wardrobe:outer_overalls', neck: 'wardrobe:neck_scarf_cozy' }
      expect(back({ skin: '', palette, parts: all }).palette).toMatchObject({ u: '#111111', a: '#333333' })
    })
  })

  it('model: whoever is from before heads could be changed has their own; another’s stays with the one who has it', () => {
    const defs = new Entities(new Registry('prefabs') as never, new EventBus() as never, new Hooks() as never)
    const rig = { shape: 'skinned', ref: 'player:boy', size: [1, 1, 1], color: '#fff', anchor: 'bottom' }
    const { model: version } = componentVersions(defs)
    const saved = [
      { components: { uid: 1, model: { ...rig, wear: { wrap: 'wardrobe:neck_scarf_cozy' } } }, versions: { model: 4 } },
      { components: { uid: 2, model: { ...rig, head: 'player:sailor' } }, versions: { model: version } },
    ]
    expect(restoreEntities(saved as never, defs)).toEqual([])
    const [old, mixed] = defs.world.entities.map((e) => e.model!)
    expect(old).toEqual({ ...rig, wear: { wrap: 'wardrobe:neck_scarf_cozy' } })
    expect(mixed!.head).toBe('player:sailor')
  })

  it('model: the hero and the neighbours of an island 0.99.0 has saved are as they were', () => {
    const defs = new Entities(new Registry('prefabs') as never, new EventBus() as never, new Hooks() as never)
    const { hero, people, components: versions } = released
    const saved = [hero, ...people].map((model, i) => ({ components: { uid: i + 1, model }, versions }))
    expect(versions.model).toBe(5)
    expect(restoreEntities(structuredClone(saved) as never, defs)).toEqual([])
    expect(JSON.parse(JSON.stringify(defs.world.entities.map((e) => e.model)))).toEqual([hero, ...people])
  })

  it('model: whoever is from before builds and marks is as their model is made; those of another stay, but for what is spoilt', () => {
    const defs = new Entities(new Registry('prefabs') as never, new EventBus() as never, new Hooks() as never)
    const rig = { shape: 'skinned', ref: 'player:boy', size: [1, 1, 1], color: '#fff', anchor: 'bottom' }
    const own = { build: { height: 1.05, girth: 0.9 }, marks: [{ id: 'core:heart', color: '#2080ff' }], face: { eyes: 1.1, browTilt: 0.5 } }
    const saved = [
      { components: { uid: 1, model: { ...rig, head: 'player:sailor' } }, versions: { model: 6 } },
      { components: { uid: 2, model: { ...rig, ...own } }, versions: { model: 7 } },
      { components: { uid: 3, model: { ...rig, build: { height: null, head: 1.05 }, marks: 'core:heart' } }, versions: { model: 7 } },
      { components: { uid: 4, model: { ...rig, face: { eyes: null, browTilt: 0.5 } } }, versions: { model: 7 } },
      { components: { uid: 5, model: { ...rig, scale: null, palette: null, wear: null, clothing: null, head: null } }, versions: { model: 7 } },
      {
        components: {
          uid: 6,
          model: {
            ...rig,
            palette: { t: null, p: '#203040' },
            wear: { hat: null, wrap: 'worn:scarf' },
            clothing: { t: null, p: { quality: 'normal', color: '#203040' }, u: { quality: 'none' } },
            marks: [{ id: null }, { id: 'core:heart' }],
          },
        },
        versions: { model: 7 },
      },
    ]
    expect(restoreEntities(saved as never, defs)).toEqual([])
    const [old, built, spoilt, blind, bare, half] = JSON.parse(JSON.stringify(defs.world.entities.map((e) => e.model!))) as object[]
    expect(old).toEqual({ ...rig, head: 'player:sailor' })
    expect(built).toEqual({ ...rig, ...own })
    expect(spoilt).toEqual({ ...rig, build: { head: 1.05 } })
    expect(blind).toEqual({ ...rig, face: { browTilt: 0.5 } })
    expect(bare).toEqual(rig)
    expect(half).toEqual({
      ...rig,
      palette: { p: '#203040' },
      wear: { wrap: 'worn:scarf' },
      clothing: { p: { quality: 'normal', color: '#203040' } },
      marks: [{ id: 'core:heart' }],
    })
  })

  it('model: the patterns of clothes from before they had a size are as they were; a size and a patch stay', () => {
    const defs = new Entities(new Registry('prefabs') as never, new EventBus() as never, new Hooks() as never)
    const dots = { quality: 'patterned', color: '#112233', pattern: 'dots' }
    const who = (uid: number, cloth: object, model: number) => ({
      components: { uid, model: { shape: 'skinned', ref: 'player:boy', clothing: cloth } },
      versions: { model },
    })
    const { model: version } = componentVersions(defs)
    expect(version).toBe(7)
    expect(restoreEntities([who(1, { t: dots }, 5), who(2, { t: { ...dots, size: 'large' }, backPatch: dots }, version!)] as never, defs)).toEqual([])
    expect(defs.world.entities.map((e) => e.model!.clothing)).toEqual([{ t: dots }, { t: { ...dots, size: 'large' }, backPatch: dots }])
  })

  it('terrain: the water stays what it was; an island from before zones has none', () => {
    const { fromV1 } = saverOf(terrain)
    // (three cells of sea, two of a river, one of a pond)
    const old = { kinds: encodeRuns(Uint8Array.of(0, 0, 0, 1, 1, 2)), cells: 6 }
    expect(fromV1(old)).toEqual({ ...old, zones: '', landmarks: [] })
  })

  it('projects: a trail stays built, told of, and all its planks lie; from now on each may be taken up', () => {
    const { g, saver } = saverOf(projects)
    g.registry('projects:projects').register(
      { id: 'projects:shore_trail', order: 1, title: 't', about: 'a', place: 'shore', length: 8, reward: { bells: 0, items: [] } } as never,
      'x',
    )
    g.registry('projects:stages').register(
      {
        id: 'projects:shore_deck',
        project: 'projects:shore_trail',
        order: 1,
        title: 't',
        build: 'deck',
        scene: 's',
        need: 5,
        accepts: [{ do: 'talk', per: 1, worth: 1 }],
      } as never,
      'x',
    )
    const plank = { x: 4, y: 3, z: 7, before: 'core:sand', after: 'projects:boardwalk' }
    const state = { started: true, stage: 1, shown: 1, given: 0, helpers: [], route: [{ x: 4, z: 7 }] }
    saver.load(upgrade(saver, { projects: { 'projects:shore_trail': { ...state, deck: [plank] }, 'projects:gone': state } }, 1))
    expect(JSON.parse(JSON.stringify(saver.save()))).toEqual({
      projects: { 'projects:shore_trail': { ...state, told: 1, deck: [{ ...plank, lifted: false }] } },
    })
  })

  it('administration: the level and what was brought stay; no orders yet, the big shovel and the home computer not yet sent', () => {
    const { fromV1 } = saverOf(administration)
    const after = fromV1({ level: 2, fund: { bells: 700, items: { 'core:wood': 3 } }, marker: 'villagers:rue' })
    expect(after).toEqual({ level: 2, fund: { bells: 700, items: { 'core:wood': 3 } }, marker: 'villagers:rue', orders: [], shovel: false, computer: false })
  })

  it('items: pockets from before the quick bar keep every thing; the owner’s get a bar with the tools on it', () => {
    // this island's pockets: so many cells, and so many of the quick bar before them
    const POCKETS = 20
    const BAR = 4
    const g = fakeGame()
    const defs: Record<string, { schema: { parse(v: unknown): unknown }; opts?: { version?: number; migrations?: Record<number, (d: unknown) => unknown> } }> =
      {}
    Object.assign(g.api, {
      testing: false,
      save: { hasData: true, register: () => {} },
      config: { define: (s: { parse(v: unknown): unknown }) => s.parse({ pocketSize: POCKETS, hotbarSize: BAR }), onChange: () => {} },
      components: { define: (name: string, schema: never, opts?: never) => void (defs[name] = { schema, opts }) },
    })
    g.items({ id: 'core:axe', stack: 1, tags: ['core:tools'] }, { id: 'core:apple' }, { id: 'core:fishing_rod', stack: 1, tags: ['core:tools'] })
    g.load(items as never)
    const def = defs.inventory!
    expect(def.opts?.version).toBe(3)
    const old = { slots: [{ id: 'core:apple', count: 3 }, { id: 'core:axe', count: 1 }, null, { id: 'core:fishing_rod', count: 1 }], equipped: 3 }
    const pockets = def.schema.parse(def.opts!.migrations![1]!(JSON.parse(JSON.stringify(old)))) as typeof old & { hotbar?: number }
    expect(pockets).toEqual(old) // nothing of it is touched by the step itself
    const me = g.player(0)
    me.inventory = pockets
    g.events.emit('session:started', { loaded: true } as never)
    expect(me.inventory!.hotbar).toBe(BAR)
    expect(me.inventory!.slots).toHaveLength(BAR + POCKETS)
    expect(me.inventory!.slots.slice(0, 2).map((x) => x?.id)).toEqual(['core:axe', 'core:fishing_rod'])
    expect(me.inventory!.slots[BAR]).toEqual({ id: 'core:apple', count: 3 })
    expect(me.inventory!.slots[me.inventory!.equipped!]!.id).toBe('core:fishing_rod')
  })

  it.each([
    ['item', items, { id: 'core:stool', count: 1 }],
    ['decor', decor, { piece: 'decor:stool', variant: 'natural' }],
    ['storage', storage, { slots: [null, { id: 'core:stool', count: 1 }] }],
  ] as const)('%s: comes through as it was, painted (paint was written before it had a version) or not', (name, plugin, old) => {
    // decor paints the glow of its lamps on a canvas when it is set up
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => nothing }) })
    const g = fakeGame()
    const defs = new Entities(new Registry('prefabs') as never, new EventBus() as never, new Hooks() as never)
    Object.assign(g.api, { components: { define: (n: string, schema: never, opts?: never) => void defs.define(n, 'test', schema, opts) } })
    g.load(plugin as never)
    const finish = { quality: 'normal', color: '#aa3322' }
    const painted = 'slots' in old ? { slots: old.slots.map((s) => s && { ...s, finish }) } : { ...old, finish }
    const saved = [old, painted].map((value, i) => ({ components: { uid: i + 1, [name]: value } }))
    expect(restoreEntities(saved, defs)).toEqual([]) // (no version said: the first)
    expect(defs.world.entities.map((e) => (e as unknown as Record<string, unknown>)[name])).toEqual([old, painted])
    // …and a game from before paint is told it does not know this one
    expect(componentVersions(defs)[name]).toBe(2)
  })

  it('characters: how one walks and what they were doing stay; where the steps of the rig were is gone', () => {
    const g = fakeGame()
    const defs = new Entities(new Registry('prefabs') as never, new EventBus() as never, new Hooks() as never)
    Object.assign(g.api, { components: { define: (n: string, schema: never, opts?: never) => void defs.define(n, 'test', schema, opts) } })
    g.load(characters as never)
    const now = { speed: 0.7, grip: 'pull', action: { name: 'wave', t: 0.2 } }
    const saved = [{ ...now, phase: 2.1, blend: 0.5 }, { speed: 0 }].map((biped, i) => ({ components: { uid: i + 1, biped } }))
    expect(restoreEntities(saved, defs)).toEqual([])
    expect(defs.world.entities.map((e) => e.biped)).toEqual([now, { speed: 0 }])
    expect(componentVersions(defs).biped).toBe(2)
  })

  it('shop: the day’s purchases stay, and the shop as it was is the first level', () => {
    // the shop room paints a light on a canvas when it is set up
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => nothing }) })
    const { fromV1 } = saverOf(shop)
    const after = fromV1({ day: 41, bought: { 'core:apple': 2 }, met: true })
    expect(after).toEqual({ day: 41, bought: { 'core:apple': 2 }, met: true, level: 1, newsDay: -1, liked: [] })
  })

  it('shop: version 2 had no favourites; those given a heart since are kept', () => {
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => nothing }) })
    const { saver } = saverOf(shop)
    const v2 = { day: 41, bought: {}, met: true, level: 3, newsDay: 41 }
    const v3 = upgrade(saver, v2, 2) as object
    expect(v3).toEqual({ ...v2, liked: [] })
    saver.load({ ...v3, liked: ['core:apple'] })
    expect(saver.save()).toEqual({ ...v2, liked: ['core:apple'] })
  })

  it('minimap: what was seen of the island stays seen; version 1 had no favourite places', () => {
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => nothing }) })
    const { saver, fromV1 } = saverOf(minimap)
    const fog = { island: { w: 2, h: 1, open: false, seen: 'AQ==' } }
    expect(fromV1({ fog })).toEqual({ fog, liked: [] })
    saver.load({ fog, liked: ['house:mark/Мой дом'] })
    expect(saver.save()).toEqual({ fog, liked: ['house:mark/Мой дом'] })
  })

  it('crafting: the known recipes stay, and the bench lesson counts as had', () => {
    const { fromV1 } = saverOf(crafting)
    const after = fromV1(['crafting:stool', 'crafting:lamp'])
    expect(after.known.sort()).toEqual(['crafting:lamp', 'crafting:stool'])
    expect(after.before).toBe(true)
  })

  it('landscaping: what lay under dug cells stays, the shovel raises, and no column is known to be reshaped', () => {
    const { saver, fromV1 } = saverOf(landscaping)
    const under = [
      ['10,12', 'core:grass'],
      ['11,12', 'core:sand'],
    ]
    expect(fromV1(under)).toEqual({ under, mode: 'raise', dyes: [], shaped: [] })
    saver.load(upgrade(saver, { under, mode: 'lower' }, 2))
    expect(saver.save()).toEqual({ under, mode: 'lower', dyes: [], shaped: [] })
    // (null: the save does not know them, unlike one with none)
    expect(upgrade(saver, { under, mode: 'lower', dyes: [] }, 3)).toEqual({ under, mode: 'lower', dyes: [], shaped: null })
    saver.load(upgrade(saver, { under, mode: 'lower', dyes: [] }, 3))
    expect(saver.save()).toEqual({ under, mode: 'lower', dyes: [], shaped: [] })
    const shaped = [['10,12', 8]]
    saver.load({ under, mode: 'lower', dyes: [], shaped })
    expect(saver.save()).toEqual({ under, mode: 'lower', dyes: [], shaped })
  })

  it('nature: an island that knew one wild kind is marked to have its trees mixed, once', () => {
    const { saver, fromV1 } = saverOf(nature)
    const migrated = upgrade(saver, { seeded: true }, 1) as { seeded: boolean; oneKind?: boolean }
    expect(migrated).toEqual({ seeded: true, oneKind: true })
    // the mixing happens at the session's start and is not saved again
    expect(fromV1({ seeded: true })).toEqual({ seeded: true })
  })

  it('balloons: every gift record stays; version 1 had no balloon still to come', () => {
    const { fromV1 } = saverOf(balloons)
    const records = {
      b1: { id: 'b1', day: 40, rewardId: 'balloons:r1', itemId: 'core:shell', count: 2, status: 'missed' },
      b2: { id: 'b2', day: 41, rewardId: 'balloons:r1', itemId: 'core:shell', count: 1, status: 'claimed', claimedDay: 41 },
    }
    expect(fromV1({ seq: 2, lastSpawnDay: 41, records })).toEqual({ seq: 2, lastSpawnDay: 41, records })
  })

  it('bottles: every bottle stays where it lay; version 1 had no bottle still to come', () => {
    const { fromV1 } = saverOf(bottles)
    const records = {
      'crafting:a': { recipeId: 'crafting:a', entryId: 'bottles:a', day: 40, x: 32, z: 123, status: 'shore' },
      'crafting:b': { recipeId: 'crafting:b', entryId: 'bottles:b', day: 39, x: 30, z: 120, status: 'missed' },
    }
    expect(fromV1({ lastSpawnDay: 40, records })).toEqual({ lastSpawnDay: 40, records })
  })

  it('house: a house from before the basement has none, dug or being dug, and keeps all it had', () => {
    // (what a basement is finished with when it is dug: this island's own choice)
    const cellar = { basementWall: 't:wall_cellar', basementFloor: 't:floor_cellar' }
    const { fromV1 } = saverOf(house, undefined, cellar)
    const v1 = {
      level: 3,
      debt: 1200,
      readyDay: -1,
      wall: 'house:wall_rose',
      floor: 'house:floor_oak',
      atticWall: 'house:wall_mint',
      atticFloor: 'house:floor_oak',
      lights: false,
      curtains: true,
      furnished: true,
    }
    const after = fromV1(v1)
    expect(after).toMatchObject({ ...v1, basement: false, digging: false, installed: {}, ...cellar })
    expect(after.wings).toEqual({}) // from before wings: no room has any
    expect(after.rooms).toEqual({}) // from before separate rooms: none is built
    expect(after.level).toBe(3) // a house that stood stays a house: no tent again
    // saved after the basement came while still marked v1: its own basement stays
    expect(fromV1({ ...v1, basement: true, basementWall: 'house:wall_rose' })).toMatchObject({ basement: true, basementWall: 'house:wall_rose' })
  })

  it('lighthouse: the story and where things lie stay; no chapter of the finale is open yet', () => {
    const { fromV1 } = saverOf(lighthouse)
    const v1 = {
      story: { started: true, done: ['lighthouse:q1'], finds: ['lighthouse:f_shell'], pages: [], progress: {}, talked: [], choices: {}, scenes: [] },
      sites: { lighthouse: { x: 10, y: 5, z: 12 }, finds: { 'lighthouse:f_shell': { x: 3, y: 4, z: 5 } } },
    }
    const after = fromV1(v1)
    expect(after).toMatchObject(v1)
    expect(after.finale).toEqual([])
    expect(after.begun).toEqual([])
    // a chapter that was open in v2, when there was nothing in it to play, is still to begin
    expect(fromV1({ ...v1, finale: ['lighthouse:f1'] })).toMatchObject({ begun: [] })
    // before v4 nobody had been called to the lighthouse
    expect(after.guests).toEqual({})
  })

  it('expeditions: notes, riddles, routes and visits stay; islet trees and fruit start none', () => {
    const v1 = {
      notes: ['expeditions:n1'],
      done: { 'expeditions:p1': [0, 2] },
      solved: ['expeditions:p2'],
      goals: ['expeditions:caves'],
      visits: { 'expeditions:caves': 3 },
    }
    const { fromV1 } = saverOf(expeditions)
    expect(fromV1(v1)).toEqual({ ...v1, grown: [], fruits: [] })
    // saved after trees came while still marked v1: they stay grown
    expect(fromV1({ ...v1, grown: ['expeditions:caves'] }).grown).toEqual(['expeditions:caves'])
  })

  it('museum research: completed steps, artifacts and rewards stay; the old event counts go', () => {
    const v1 = {
      progress: { 'museum:fish_2': 1 },
      completedSteps: { 'museum:fish_1': 40 },
      unlockedArtifacts: { 'museum:old_hook': 40 },
      claimedRewards: { 'museum:fish_1': 41 },
    }
    const { saver, fromV1 } = saverOf(museum, 'research')
    expect(fromV1(v1)).toEqual({ completedSteps: v1.completedSteps, unlockedArtifacts: v1.unlockedArtifacts, claimedRewards: v1.claimedRewards })
    expect(upgrade(saver, v1, 1)).not.toHaveProperty('progress')
  })

  it('festivals: the first version of the save round-trips, and an island without one starts fresh', () => {
    const { saver } = saverOf(festivals)
    expect(saver.version).toBe(1)
    const v1 = {
      arcs: {
        'festivals:winter_lights': {
          year: 2026,
          mode: 'live',
          done: ['festivals:wl_materials'],
          progress: { 'festivals:wl_neighbours': 2 },
          talked: ['villagers:rue', 'villagers:moss'],
          owed: ['2026:prep'],
          scenes: ['festivals:wl_prep_done'],
          finished: [2025],
        },
      },
    }
    saver.load(JSON.parse(JSON.stringify(v1)))
    expect(JSON.parse(JSON.stringify(saver.save()))).toEqual(v1)
    // an island saved before the plugin existed
    saver.load(undefined)
    expect(saver.save()).toEqual({ arcs: {} })
  })

  it('the rating’s presents that never were (3, 7 and 9 stars) are the real things, wherever they lie; the rest stays as it was', () => {
    type Def = { schema: { parse(v: unknown): unknown }; opts?: { version: number; migrations?: Migrations } }
    const g = fakeGame()
    const defs: Record<string, Def> = {}
    const savers: Record<string, Saver> = {}
    for (const plugin of [items, storage, mail]) {
      Object.assign(g.api, {
        testing: false,
        save: { hasData: true, register: (s: Saver) => void (savers[plugin.id] = s) },
        config: { define: (s: { parse(v: unknown): unknown }) => s.parse({}), onChange: () => {} },
        components: { define: (name: string, schema: Def['schema'], opts?: never) => void (defs[name] = { schema, opts }) },
      })
      g.load(plugin as never)
    }
    const component = (name: string, old: unknown, from: number) => defs[name]!.schema.parse(upgrade(defs[name]!.opts!, old, from))
    const lantern = { id: 'decor:stone_lantern_default', count: 1 }
    const lost = [
      { id: 'decor:planter_default', count: 1 },
      null,
      { id: 'decor:wind_chime_default', count: 2 },
      lantern,
      { id: 'decor:mushroom_lamp_default', count: 1 },
    ]
    const real = [
      { id: 'decor:planter_clay', count: 1 },
      null,
      { id: 'decor:wind_chime_mint', count: 2 },
      lantern,
      { id: 'decor:mushroom_lamp_cream', count: 1 },
    ]
    expect(component('inventory', { slots: lost, hotbar: 2, equipped: 3 }, 2)).toEqual({ slots: real, hotbar: 2, equipped: 3 })
    expect(component('storage', { slots: lost }, 1)).toEqual({ slots: real })
    expect(component('item', { ...lost[0], dropped: true }, 1)).toEqual({ ...real[0], dropped: true })
    expect(component('item', lantern, 1)).toEqual(lantern)

    const letter = { id: 1, from: 'Капа', text: '…', day: 40, read: false, taken: false }
    const letters = [
      { ...letter, id: 3, gift: { item: 'decor:planter_default', count: 1 } },
      { ...letter, id: 2, gift: { item: 'core:apple', count: 2 } },
      letter,
    ]
    savers.mail!.load(upgrade(savers.mail!, { letters, next: 4 }, 1))
    expect(savers.mail!.save()).toEqual({ letters: [{ ...letters[0], gift: { item: 'decor:planter_clay', count: 1 } }, letters[1], letter], next: 4 })
  })

  it('garden: an island from before wild flowers went under the snow has none waiting for spring', () => {
    const { saver, fromV1 } = saverOf(garden)
    expect(fromV1({ seeded: true })).toEqual({ over: [] })
    const over = [{ x: 4, z: 7, species: 'garden:tulip', color: 'red' }]
    saver.load(upgrade(saver, { over }, 2))
    expect(saver.save()).toEqual({ over })
  })

  it('garden: flowers from before wild ones were told apart stay, and count as planted', () => {
    const g = fakeGame()
    const defs: Record<string, { schema: { parse(v: unknown): unknown }; opts?: { version?: number; migrations?: Record<number, (d: unknown) => unknown> } }> =
      {}
    Object.assign(g.api, {
      testing: false,
      save: { hasData: true, register: () => {} },
      config: { define: (s: { parse(v: unknown): unknown }) => s.parse({}), onChange: () => {} },
      components: { define: (name: string, schema: never, opts?: never) => void (defs[name] = { schema, opts }) },
    })
    g.load(garden as never)
    const def = defs.flower!
    expect(def.opts?.version).toBe(3)
    const old = { species: 'garden:tulip', color: 'red', watered: 3, planted: 2 }
    const v2 = def.opts!.migrations![1]!(JSON.parse(JSON.stringify(old)))
    // 3: whose hand watered it was not kept, so it counts as the player's
    expect(def.schema.parse(def.opts!.migrations![2]!(v2))).toEqual({ ...old, tended: 3, wild: false })
  })

  it('nature: a tree from before there were old ones is the tree it was', () => {
    const g = fakeGame()
    const defs: Record<string, { schema: { parse(v: unknown): unknown }; opts?: { version?: number; migrations?: Record<number, (d: unknown) => unknown> } }> =
      {}
    Object.assign(g.api, {
      testing: false,
      save: { hasData: true, register: () => {} },
      config: { define: (s: { parse(v: unknown): unknown }) => s.parse({}), onChange: () => {} },
      components: { define: (name: string, schema: never, opts?: never) => void (defs[name] = { schema, opts }) },
    })
    g.load(nature as never)
    const def = defs.tree!
    expect(def.opts?.version).toBe(2)
    const old = { kind: 'nature:oak', stage: 2, fruit: 1, fruitDay: 3, growDay: 12, wood: 2, woodDay: 4, native: true }
    expect(def.schema.parse(def.opts!.migrations![1]!(JSON.parse(JSON.stringify(old))))).toEqual(old)
  })
})
