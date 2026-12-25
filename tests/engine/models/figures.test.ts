import { readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { ModelDefSchema, type ModelDef } from '../../../src/engine/models/defs'
import { buildSdfGeometry, type SdfDef } from '../../../src/engine/models/sdfBody'
import { createCharacterMaterial, createFurMaterial } from '../../../src/engine/render/characterMaterial'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

const read = (file: string) => {
  const data = JSON5.parse<{ entries?: unknown[] } | unknown[]>(readFileSync(file, 'utf8'))
  return Array.isArray(data) ? data : data.entries!
}
const models = new Map(
  ['content/villagers/models.json5', 'content/events/models.json5'].flatMap(read).map((m) => {
    const def = ModelDefSchema.parse(m)
    return [def.id, def] as [string, ModelDef]
  }),
)

/** Pieces of a surface that hang together, and the edges that do not join exactly two triangles. */
function pieces(index: readonly number[], count: number) {
  const parent = Array.from({ length: count }, (_, i) => i)
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i]!)))
  const edges = new Map<string, number>()
  for (let t = 0; t < index.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const [a, b] = [index[t + e]!, index[t + ((e + 1) % 3)]!]
      parent[root(a)] = root(b)
      const key = a < b ? `${a},${b}` : `${b},${a}`
      edges.set(key, (edges.get(key) ?? 0) + 1)
    }
  return { parts: new Set(index.map(root)).size, open: [...edges.values()].filter((n) => n < 2).length }
}

describe('what residents and guests are made of', () => {
  it('a ring of wire is one whole ring', () => {
    const def: SdfDef = { res: 6, shapes: [{ kind: 'ring', key: 'g', at: [2, 2, 1], r: 1, wire: 0.12 }] }
    const g = buildSdfGeometry(def, { g: '#c0a060' }, [2, 2, 1])
    expect(pieces(g.index, g.position.length / 3)).toEqual({ parts: 1, open: 0 })
    // the hole is a hole
    for (let i = 0; i < g.position.length; i += 3) expect(Math.hypot(g.position[i]!, g.position[i + 1]!)).toBeGreaterThan(0.75)
  })

  it('round spectacles are drawn whole: no crumbs of a wire thinner than the grid they are cut on', () => {
    const def = models.get('villagers:glasses_round')!
    const g = buildSdfGeometry(def.sdf!, def.palette, [0, 0, 0])
    const { parts, open } = pieces(g.index, g.position.length / 3)
    expect(open).toBe(0)
    expect(parts).toBeLessThanOrEqual(def.sdf!.shapes.length)
  })

  it('two colours meet in a line that runs between the vertices', () => {
    const def: SdfDef = {
      res: 2,
      shapes: [
        { kind: 'ellipsoid', key: 'a', at: [3, 3, 3], r: [3, 3, 3] },
        { kind: 'ellipsoid', key: 'b', at: [3, 5, 3], r: [2.6, 2, 2.6] },
      ],
    }
    const g = buildSdfGeometry(def, { a: '#ffffff', b: '#000000' }, [3, 0, 3])
    const share = g.blend!.share
    expect(share.length).toBe(g.colorIndex.length)
    expect(Math.max(...share)).toBeLessThanOrEqual(0.5)
    expect(share.some((s) => s > 0.05)).toBe(true)
    // …and is a line, not a wash: most of it is one colour or the other
    expect(share.filter((s) => s < 0.01).length).toBeGreaterThan(share.length / 2)
  })

  it('every guest of the fair has a shaped head with a face, and parts that exist', () => {
    const guests = read('content/events/events.guests.json5') as { id: string; head: string; parts?: Record<string, string> }[]
    expect(guests.length).toBe(5)
    for (const guest of guests) {
      const head = models.get(guest.head)
      expect(head?.sdf, guest.id).toBeDefined()
      expect(head?.face, guest.id).toBeDefined()
      for (const id of Object.values(guest.parts ?? {})) expect(models.has(id), `${guest.id}: ${id}`).toBe(true)
      // nothing floats: horns, a hat and ears are on the head
      const g = buildSdfGeometry(head!.sdf!, head!.palette, [0, 0, 0])
      expect(pieces(g.index, g.position.length / 3).parts, guest.head).toBe(1)
    }
  })

  it('short fur is short, not cut to its dark roots; the skin under it takes the tone of the roots', () => {
    const shaderOf = (mat: { onBeforeCompile: (s: never, r: never) => void }) => {
      const s = {
        uniforms: {} as Record<string, unknown>,
        vertexShader: '#include <common>\n#include <color_vertex>\n#include <beginnormal_vertex>\n#include <begin_vertex>\n#include <project_vertex>',
        fragmentShader:
          '#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>\n#include <lights_fragment_begin>\n#include <lights_fragment_end>\n#include <opaque_fragment>\n#include <fog_fragment>',
      }
      mat.onBeforeCompile(s as never, {} as never)
      return s
    }
    const uniforms = createSceneUniforms()
    const fur = shaderOf(createFurMaterial(uniforms, { length: 1, density: 6, droop: 0.3, thickness: 0.4 }))
    expect(fur.fragmentShader).toContain('vShell > grown')
    expect(fur.fragmentShader).not.toContain('vShell > vFur')
    const figure = createCharacterMaterial(uniforms, undefined, undefined, undefined, true)
    const thing = createCharacterMaterial(uniforms)
    expect(shaderOf(figure).fragmentShader).toContain('vUnderFur')
    expect(shaderOf(thing).fragmentShader).not.toContain('vUnderFur')
    expect(figure.customProgramCacheKey()).not.toBe(thing.customProgramCacheKey())
  })
})
