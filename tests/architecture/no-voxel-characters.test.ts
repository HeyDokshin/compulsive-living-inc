/** Nobody is made of voxels: every person of the content is drawn by a skinned model, and no code or content makes a person of a rig. */
import { existsSync, readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { facesOf, type Made } from '../../src/engine/models/made'
import { EFIM_LOOK } from '../../src/plugins/lighthouse/efim'
import { Config as Onboarding } from '../../src/plugins/onboarding/config'
import { Config as Shop } from '../../src/plugins/shop'
import { dressOf, modelIn } from '../../src/plugins/villagers/dress'
import type { VillagerDef } from '../../src/plugins/villagers/types'
import { Config as Visitors } from '../../src/plugins/visitors'
import { ROOT, walk } from './sources'

const texts = (dir: string, name: RegExp) => walk(resolve(ROOT, dir), name).map((path) => ({ path: relative(ROOT, path), text: readFileSync(path, 'utf8') }))
const content = texts('content', /\.json5$/)
const entries = <T>(name: string): T[] =>
  content
    .filter(({ path }) => path.endsWith(`/${name}.json5`))
    .flatMap(({ text }) => {
      const pack = JSON5.parse(text) as T[] | { entries: T[] }
      return Array.isArray(pack) ? pack : pack.entries
    })
interface Model {
  id: string
  skinned?: { light?: string }
  palette?: Record<string, string>
  sdf?: object
  layers?: object
  made?: { shapes: Made['shapes'] }
}
const models = entries<Model>('models')
const characters = new Map(models.flatMap((m) => (m.skinned ? [[m.id, m.skinned] as const] : [])))
/** The file a model of characters is read from: `villagers:zefirka` is content/villagers/models/zefirka.glb. */
const fileOf = (id: string) => resolve(ROOT, 'content', id.replace(':', '/models/') + '.glb')

interface Drawn {
  id: string
  skin?: string
}
interface Prefab {
  id: string
  components: { model?: { shape?: string; ref?: string }; biped?: object }
}

/** The object of the source that has what stands at `index` in it, from brace to brace. */
function around(text: string, index: number): string {
  let [from, to] = [index, index]
  for (let deep = 0; from > 0 && (text[from] !== '{' || deep-- > 0); from--) if (text[from] === '}') deep++
  for (let deep = 0; to < text.length && (text[to] !== '}' || deep-- > 0); to++) if (text[to] === '{') deep++
  return text.slice(from, to + 1)
}

describe('nobody is made of voxels', () => {
  const people: Array<[string, string | undefined]> = [
    ...['villagers.villagers', 'events.guests'].flatMap((name) => entries<Drawn>(name).map((e): [string, string | undefined] => [e.id, e.skin])),
    ...Object.entries({ ...Visitors.parse({}).people, ...Onboarding.parse({}).cast }).map(([id, p]): [string, string] => [id, p.skin]),
    ...entries<Drawn & { kind: string }>('wardrobe.options').flatMap((o): Array<[string, string | undefined]> => (o.kind === 'look' ? [[o.id, o.skin]] : [])),
    ...entries<{ id: string; mentor: string }>('workshops.trades').map((o): [string, string] => [o.id, o.mentor]),
    ['efim', EFIM_LOOK.ref],
    ['tosha', Shop.parse({}).keeperSkin],
  ]

  it.each(people)('%s is drawn by a character model, near and from afar', (_, model) => {
    const { light } = characters.get(model!)!
    expect(existsSync(fileOf(model!)), model).toBe(true)
    expect(light, model).toBeDefined()
    expect(existsSync(fileOf(light!)), light).toBe(true)
  })

  // (whoever has a body on two feet put together by code; a new one is asked here by itself)
  const makers = texts('src', /\.tsx?$/).filter(({ text }) => /\bbiped: \{ speed/.test(text))
  it('found those who bring people onto the island', () => {
    const plugins = makers.map(({ path }) => path.split('/')[2])
    expect(plugins).toEqual(expect.arrayContaining(['events', 'lighthouse', 'onboarding', 'villagers', 'visitors']))
  })
  /** The shape of each body in there: the model nearest before it, written out or a constant of the same file. */
  const bodies = (text: string) =>
    [...text.matchAll(/\bbiped: \{ speed/g)].map(({ index }) => {
      const model = text
        .slice(0, index)
        .split(/\bmodel: /)
        .at(-1)!
      const name = /^[A-Z_]+\b/.exec(model)?.[0]
      const made = name ? text.split(`const ${name} =`)[1] : model
      return /\bshape: '(\w+)'/.exec(made ?? '')?.[1]
    })
  it.each(makers.map(({ path, text }) => [path, text]))('%s brings nobody but characters', (_, text) => {
    // (neighbours and tourists are all made by one function, asked below)
    if (/\bmodelIn\(/.test(text)) {
      // (…and whoever is put together beside them, in one piece with two feet)
      const own = [...text.matchAll(/\bbiped: \{/g)].flatMap(({ index }) => [...around(text, index).matchAll(/\bshape: '(\w+)'/g)].map((m) => m[1]))
      expect(own.filter((shape) => shape !== 'skinned')).toEqual([])
      return expect([...text.matchAll(/\bmodel: (\w+)\([^\n]*\n\s*biped:/g)].map((m) => m[1])).toEqual([expect.stringMatching(/^model(In|Of)$/)])
    }
    // (what else they put on the island may be a thing, as Efim's suitcase is: asked is what stands on two feet)
    expect(bodies(text)).toEqual(bodies(text).map(() => 'skinned'))
    expect(text).not.toContain("shape: 'rig'")
  })
  it('every neighbour is one, whatever they wear, and Efim', () => {
    const wrap = { id: 'any', name: '', wrap: 'wardrobe:neck_scarf_cozy', colors: {} }
    const shapes = entries<VillagerDef>('villagers.villagers').flatMap((v) =>
      [undefined, 'any'].map(
        (on) =>
          modelIn(
            v,
            dressOf(v, () => wrap, on),
          ).shape,
      ),
    )
    expect(new Set([...shapes, EFIM_LOOK.shape])).toEqual(new Set(['skinned']))
  })

  it('no rig of the content is a person', () => {
    const rigs = entries<{ id: string; parts: Array<{ name: string }> }>('rigs')
    expect(rigs.map((r) => r.id)).toContain('collection:swallowtail')
    const limbs = /^(head|hat|facial|top|outer|(arm|leg|shoe)[LR])$/
    expect(rigs.filter((r) => r.parts.some((p) => limbs.test(p.name))).map((r) => r.id)).toEqual([])
  })

  it('no model of voxels is a piece of one: a head, hair, a garment, a painted face', () => {
    const piece = /^core:chibi|:(head|hair|body|arm|leg|feet|shoes|tail|quills|top|outer|facial)_|_(head|body)$/
    // (what lies in content/worn is put on over a character, a flower for the hair too)
    expect(models.filter((m) => (!m.id.startsWith('worn:') && piece.test(m.id) && !m.skinned) || 'face' in m || 'fur' in m).map((m) => m.id)).toEqual([])
  })

  it('nor one by another name: soft shapes in the colour of skin or fur (`s`, `S`), a face in layers with its eyes and nose', () => {
    // (what is not a character has no skin: things that are put on, held or lived in are coloured by other letters;
    //  a head in layers whose letters are others too is told by its name alone, in the test above)
    const flesh = ({ palette = {}, sdf, layers }: Model) =>
      sdf ? 's' in palette || 'S' in palette : !!layers && ['s', 'S', 'e', 'n'].every((k) => k in palette)
    expect(models.filter((m) => m.sdf).length).toBeGreaterThan(20)
    expect(models.filter((m) => !m.skinned && flesh(m)).map((m) => m.id)).toEqual([])
  })

  describe('a picture of somebody is taken of their model', () => {
    const drawings = new Map(entries<{ id: string; size: [number, number]; ink?: object[] }>('drawings').map((d) => [d.id, d]))
    // (the frame is `made`, and what is in it is a file tools/photos.mjs takes in the game: nobody is laid of cubes or drawn by hand)
    const photo = (model: string, drawing: string) => {
      const { made } = models.find((m) => m.id === model)!
      expect(made, model).toBeDefined()
      // (the neighbours' one frame has the picture of each put in the place of its own)
      expect([...facesOf({ shapes: made!.shapes, parts: {} })], model).toEqual([model])
      const { size, ink } = drawings.get(drawing)!
      expect(ink, drawing).toBeUndefined()
      const file = readFileSync(resolve(ROOT, 'content', `${drawing.replace(':', '/drawings/')}.webp`))
      expect(file.toString('latin1', 8, 16), drawing).toBe('WEBPVP8 ')
      // (a lossy picture: its width and height, fourteen bits each)
      expect([file.readUInt16LE(26) & 0x3fff, file.readUInt16LE(28) & 0x3fff], drawing).toEqual(size)
      return file.length
    }
    const given = entries<{ gift?: unknown }>('festivals.arcs').flatMap((a) =>
      [...JSON.stringify(a).matchAll(/"(festivals:\w+_photo)_default"/g)].map((m) => m[1]!),
    )

    it('the guests of the festivals give theirs', () => {
      expect(given.length).toBeGreaterThanOrEqual(4)
      for (const id of given) photo(id, id)
    })
    it('and so does every neighbour; all of them together are less than a tenth of a percent of the page', () => {
      const all = entries<VillagerDef>('villagers.villagers').map((v) => photo('villagers:photo', v.id.replace(':', ':photo_')))
      const bytes = [...all, ...given.map((id) => photo(id, id))].reduce((a, b) => a + b, 0)
      // (in the page they are text, a third longer)
      expect((bytes * 4) / 3).toBeLessThan(100_000)
    })
  })

  it('and so is whatever of the content walks', () => {
    const walkers = entries<Prefab>('prefabs').filter((p) => p.components.biped)
    expect(walkers.map((p) => p.id)).toContain('player:player')
    for (const { id, components } of walkers) {
      expect(components.model?.shape, id).toBe('skinned')
      expect([...characters.keys()], id).toContain(components.model?.ref)
    }
  })

  it('nothing names the rig they were put together on, but what reads old saves', () => {
    const sources = [...content, ...['src', 'mods', 'tools', 'config'].flatMap((dir) => texts(dir, /\.(tsx?|m?js|json5?|py)$/))]
    expect(sources.filter(({ text }) => /core:chibi|shop:keeper/.test(text)).map(({ path }) => path)).toEqual([
      'src/engine/save/heroBody.ts',
      'src/engine/save/skinnedBody.ts',
    ])
  })
})
