/** The surface of skinned characters: its light, its grain, its eyes. */
import { MeshStandardMaterial, Texture, Vector2 } from 'three'
import { describe, expect, it } from 'vitest'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { skinDetailPixels } from '../../../src/engine/render/skinDetail'
import { createSkinFace, restingEyes } from '../../../src/engine/render/skinFace'
import { skinSurface } from '../../../src/engine/render/skinSurface'
import { ModelDefSchema } from '../../../src/engine/models/defs'
import { furLayers, type FurLayers } from '../../../src/engine/models/skinFur'

const skinned = (more: object) => ModelDefSchema.parse({ id: 'a:b', skinned: more }).skinned!
const EYES = { left: [0.1, 1.3], right: [-0.1, 1.3], size: [0.03, 0.04], lid: '#f0c0a0' }

describe("a skinned character's surface", () => {
  const compile = (src: MeshStandardMaterial, fur?: FurLayers) => {
    const uniforms = createSceneUniforms()
    const mat = skinSurface(uniforms, src, createSkinFace(skinned({ eyes: EYES })), fur)
    const shader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: '#include <common>\n#include <skinnormal_vertex>\n#include <begin_vertex>\n#include <skinning_vertex>\n#include <project_vertex>',
      fragmentShader:
        '#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>\n#include <lights_fragment_begin>\n#include <lights_fragment_end>\n#include <opaque_fragment>',
    }
    mat.onBeforeCompile(shader as never, {} as never)
    return { mat, shader, uniforms }
  }

  it('keeps which way the relief faces: the loader turns its y over, and lost, every fold is lit from the wrong side', () => {
    const src = new MeshStandardMaterial({ normalMap: new Texture(), normalScale: new Vector2(1, -1) })
    const { mat } = compile(src)
    expect(mat.normalScale.toArray()).toEqual([1, -1])
    mat.dispose()
  })

  it('shades by the sun with its shadow, with the depth every figure shares, before the colour is written out', () => {
    const { mat, shader, uniforms } = compile(new MeshStandardMaterial())
    expect(shader.uniforms.uShade).toBe(uniforms.plush.uShade)
    const at = (s: string) => shader.fragmentShader.indexOf(s)
    expect(at('sheenForm(dot(formN')).toBeGreaterThan(at('#include <lights_fragment_end>'))
    expect(at('sheenForm(dot(formN')).toBeLessThan(at('#include <opaque_fragment>'))
    // no bare ints where floats are meant (`loadless` GLSL compiles only on the card)
    expect(shader.fragmentShader).toContain('skinEye(vBindAt.xy, uEyeR')
    mat.dispose()
  })

  it('draws the eyes, the lids and the mouth by how much of the place is not metal: a lid does not close over glasses, those of a light character neither', () => {
    const { mat, shader } = compile(new MeshStandardMaterial())
    // (`kindB.z` is the weight of metal, below 0 where it does not shine; all of the face is drawn inside the one condition)
    const [, when = '', drawn = ''] = shader.fragmentShader.match(/if \((.*)\) \{([^}]*skinMouth\(vBindAt[^}]*)\}/) ?? []
    expect(when).toMatch(/abs\(vKindB\.z\) < 0\.\d/)
    expect(shader.vertexShader).toContain('if (bare < 0.0) vKindB.z = -1.0;')
    // …and nothing but that sees it
    expect(shader.fragmentShader).toContain('kindB = max(vKindB, 0.0);')
    expect(shader.fragmentShader.match(/vKindB\b/g)).toHaveLength(3)
    expect(drawn.match(/skinEye\(/g)).toHaveLength(2)
    const calls = (s: string) => s.match(/(?<!void )skin(Eye|Mouth)\(vBindAt/g)?.length
    expect(calls(shader.fragmentShader)).toBe(calls(drawn))
    mat.dispose()
  })

  it('lights its edge by the knobs every figure shares, held down to what the thing is in full light, and its face more than its feet', () => {
    const { mat, shader, uniforms } = compile(new MeshStandardMaterial())
    for (const knob of ['uRimSun', 'uRimLamp', 'uFillFeet', 'uFillDark'] as const) expect(shader.uniforms[knob]).toBe(uniforms.plush[knob])
    const light = shader.fragmentShader.slice(shader.fragmentShader.indexOf('#include <lights_fragment_end>'))
    expect(light).toContain('outgoingLight += rim * skinEdgeKept(')
    expect(light).toContain('skinFillAt(vBindAt.y, uFillFeet, uMouth.y)')
    // (nearly black things' own share of it, worked out once: for the light and for the most an edge may be)
    expect(light.match(/skinFillDark\(/g)).toHaveLength(1)
    expect(light).toContain('LUMA), full, uFillDark)')
    expect(light).toMatch(/float lit = skinFullLight\(.*, uFill, fillShare\)/)
    mat.dispose()
  })

  it.each([
    ['skin', undefined],
    ['fur', furLayers()],
  ])('lets the sun through its thin places, in its %s, before the edge is held down to what is there', (_, fur) => {
    const { mat, shader, uniforms } = compile(new MeshStandardMaterial(), fur)
    expect(shader.uniforms.uEarGlow).toBe(uniforms.plush.uEarGlow)
    expect(shader.vertexShader).toContain('vThin = thin;')
    const glow = shader.fragmentShader.indexOf('skinEarGlow(vThin, ndl, reached) * uEarGlow')
    expect(glow).toBeGreaterThan(shader.fragmentShader.indexOf('#include <lights_fragment_end>'))
    expect(glow).toBeLessThan(shader.fragmentShader.indexOf('outgoingLight += rim * skinEdgeKept('))
    mat.dispose()
  })

  it('combs its fur, and not its skin, by the gusts of the wind, turned back into the axes of the file with the bones', () => {
    const { mat, shader, uniforms } = compile(new MeshStandardMaterial(), furLayers())
    expect(shader.uniforms.uFurWind).toBe(uniforms.plush.uFurWind)
    const { vertexShader } = shader
    const blows = vertexShader.indexOf('if (uFurWind > 0.0)')
    expect(vertexShader.indexOf('windGust(modelMatrix[3].xz', blows)).toBeGreaterThan(blows)
    // (three works `skinMatrix` out for the normals, before the place)
    expect(blows).toBeGreaterThan(vertexShader.indexOf('#include <skinnormal_vertex>'))
    expect(blows).toBeLessThan(vertexShader.indexOf('#include <skinning_vertex>'))
    expect(compile(new MeshStandardMaterial()).shader.vertexShader).not.toContain('uFurWind')
    mat.dispose()
  })

  it("takes its edge from a room's lamps and from the island's", () => {
    const { mat, shader } = compile(new MeshStandardMaterial())
    const declared = shader.fragmentShader.indexOf('lampsEdge = vec3(0.0)')
    const [room, island] = ['getPointLightInfo( pointLights[ i ], geometryPosition, lampHere )', 'lampsEdge += uLampColor[i]'].map((s) =>
      shader.fragmentShader.indexOf(s),
    )
    expect(declared).toBeGreaterThan(0)
    expect(room).toBeGreaterThan(declared)
    expect(island).toBeGreaterThan(declared)
    expect(shader.fragmentShader.indexOf('skinEdge(ambient')).toBeGreaterThan(island!)
    // (how much of an edge the place is, is the same for all of them; and without the knob nothing is reckoned)
    expect(shader.fragmentShader).not.toContain('lampNdv')
    const adds = shader.fragmentShader.match(/lampsEdge \+=/g)!.length
    expect(shader.fragmentShader.match(/if \(uRimLamp > 0\.0\) lampsEdge \+=/g)).toHaveLength(adds)
    mat.dispose()
  })

  it('has a highlight from the lamps on what is glossy, by the same knob, from where most of their light comes', () => {
    const { mat, shader } = compile(new MeshStandardMaterial())
    const { fragmentShader } = shader
    const at = (s: string) => fragmentShader.indexOf(s)
    // (the ways to a room's lamps are as seen, those to the island's in the world: turned into the picture once, not lamp by lamp)
    expect(at('if (uRimLamp > 0.0) lampsWay += lampHere.direction')).toBeGreaterThan(at('lampsWay = vec3(0.0)'))
    expect(at('if (uRimLamp > 0.0) lampsOutdoors += lampL')).toBeGreaterThan(at('lampsOutdoors = vec3(0.0)'))
    const glossy = fragmentShader.slice(at('if (gloss > 0.03)'))
    expect(glossy).toContain('if (uRimLamp > 0.0 && lampsFull.g > 0.001)')
    expect(glossy).toContain('lampsWay + (viewMatrix * vec4(lampsOutdoors, 0.0)).xyz')
    expect(glossy).toMatch(/lampsFull \* \(PI \* uRimLamp .*sheenHighlight\(gloss, .*lampDir/)
    mat.dispose()
  })

  it('lays snow on what looks up in the world, in the colour of the snow on things, and leaves the eyes and the mouth clean', () => {
    const { mat, shader, uniforms } = compile(new MeshStandardMaterial())
    expect(shader.uniforms.uThingSnowColor).toBe(uniforms.weather.uThingSnowColor)
    const { fragmentShader } = shader
    const snow = fragmentShader.slice(fragmentShader.indexOf('if (uWorn.x > 0.0'), fragmentShader.indexOf('#include <lights_fragment_begin>'))
    expect(snow).toContain('snowed = wornLies(formN)')
    expect(fragmentShader).toContain('smoothstep(0.45, 0.8, inverseTransformDirection(form, viewMatrix).y)')
    for (const place of ['uEyeR', 'uEyeL', 'uMouth']) expect(snow).toContain(`vBindAt.xy - ${place}.xy`)
    // thinner on a slope by tearing, not by showing what is under it
    expect(snow).toContain('snowed = wornTorn(vBindAt, snowed)')
    expect(fragmentShader).toMatch(/smoothstep\(late - 0\.1, late \+ 0\.1, lies \* uWorn\.x\)/)
    // before the light, so that it is lit like everything else
    expect(snow).toContain('wornWhite(diffuseColor.rgb, snowed)')
    mat.dispose()
  })

  it('wet, its fur and clothes are darker, its skin and leather shine; the eyes and the mouth the game draws stay as they are', () => {
    const { mat, shader } = compile(new MeshStandardMaterial())
    expect(shader.fragmentShader).toContain('1.0 - 0.25 * uWorn.y * clamp(kindA.y + kindA.z + kindA.w + kindB.x, 0.0, 1.0) * (1.0 - laidFlat)')
    expect(shader.fragmentShader).toContain('gloss += 0.35 * uWorn.y * clamp(kindA.x + kindB.y, 0.0, 1.0)')
    mat.dispose()
  })

  it('presses the head into the collar on the bone it turns on, for the one seen from its own eyes', () => {
    const { mat, shader } = compile(new MeshStandardMaterial())
    expect((shader.uniforms.uNeck!.value as { w: number }).w).toBe(0) // (everyone else keeps it)
    expect(shader.vertexShader.indexOf('getBoneMatrix(uHeadBone)')).toBeGreaterThan(shader.vertexShader.indexOf('#include <skinning_vertex>'))
    expect(shader.fragmentShader).toContain('vBeheaded')
    mat.dispose()
  })
})

describe('the grain of materials', () => {
  it('is one tile without a seam, around a half', () => {
    const size = 64
    const px = skinDetailPixels(size)
    for (let k = 0; k < 4; k++) {
      let sum = 0
      let seam = 0
      let inside = 0
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) sum += px[(y * size + x) * 4 + k]!
        seam += Math.abs(px[y * size * 4 + k]! - px[(y * size + size - 1) * 4 + k]!)
        inside += Math.abs(px[(y * size + 31) * 4 + k]! - px[(y * size + 32) * 4 + k]!)
      }
      expect(sum / (size * size) / 255).toBeGreaterThan(0.38)
      expect(sum / (size * size) / 255).toBeLessThan(0.62)
      // the step over the edge is like any other
      expect(seam / size).toBeLessThan(inside / size + 40)
    }
  })
})

describe('the eyes', () => {
  it('without any in the model the face is nowhere, and nothing moves', () => {
    const face = createSkinFace(skinned({}))
    expect(face.uniforms.uEyeFront.value).toBeGreaterThan(100)
    face.pose({ ...restingEyes(), talk: 1 })
    expect(face.uniforms.uMouth.value.w).toBe(0)
  })

  it('take the pose as it is', () => {
    const face = createSkinFace(skinned({ eyes: EYES, mouth: { at: [0, 1.2], wide: 0.05 } }))
    face.pose({ shut: 0.5, smile: 1, wink: 0.2, slope: -0.3, wide: 0.1, lookX: 0.4, lookY: -0.6, brow: 0.8, talk: 0.7, round: 1, curve: -0.4 })
    expect(face.uniforms.uEyeLids.value.toArray()).toEqual([0.5, 1, 0.2, -0.3])
    expect(face.uniforms.uEyeLook.value.toArray()).toEqual([0.4, -0.6, 0.1, 0])
    expect(face.uniforms.uMouth.value.w).toBe(0.7)
    expect(face.uniforms.uMouthShape.value.toArray()).toEqual([-0.4, 1, 0, 0])
    expect(face.uniforms.uBrow.value.toArray()).toEqual([0.8, -0.3])
  })

  it('are plain beads with lids of a colour, or have an iris, lashes, and lids of what the picture has there', () => {
    const plain = createSkinFace(skinned({ eyes: EYES })).uniforms
    expect([plain.uEyeIris.value.w, plain.uEyeBare.value, plain.uEyeLashes.value]).toEqual([0, 0, 0])
    const { lid: _, ...bare } = EYES
    const own = createSkinFace(skinned({ eyes: { ...bare, drawn: true, iris: '#ff0000', pupil: 0.5, lashes: 3 } })).uniforms
    expect(own.uEyeIris.value.toArray()).toEqual([1, 0, 0, 0.5])
    expect([own.uEyeBare.value, own.uEyeLashes.value]).toEqual([1, 3])
  })

  it('have brows where the model says, and drawn ones where the picture has none', () => {
    const usual = createSkinFace(skinned({ eyes: EYES })).uniforms
    expect(usual.uBrowAt.value.toArray()).toEqual([0.095, 0.052])
    expect(usual.uBrowColor.value.w).toBe(0)
    const own = createSkinFace(skinned({ eyes: { ...EYES, brow: { over: 0.16, color: '#ffffff' } } })).uniforms
    expect(own.uBrowAt.value.toArray()).toEqual([0.16, 0.052])
    expect(own.uBrowColor.value.toArray()).toEqual([1, 1, 1, 1])
  })
})

describe('a mouth in the shape of the head (a beak)', () => {
  const face = createSkinFace(skinned({ eyes: EYES, mouth: { at: [0, 1.2], wide: 0.05, bends: { wide: 0.2, by: 0.04 } } }))
  const up = (curve?: number) => {
    face.pose({ ...restingEyes(), ...(curve === undefined ? {} : { curve }) })
    return face.uniforms.uMouthBend.value.y
  }

  it('is as the file has it while calm, goes up at its ends in a smile and down in sadness', () => {
    expect(up()).toBe(0)
    expect(up(1)).toBeGreaterThan(0.01)
    expect(up(-0.85)).toBeLessThan(-0.04)
    expect(face.uniforms.uMouthBend.value.x).toBe(0.2)
  })

  it('is as glad as it is sad: calm it smiles a little already, so the way up is made longer', () => {
    expect(up(-0.85)).toBeCloseTo(-0.056)
    expect(up(1)).toBeGreaterThan(0.05)
  })

  it('goes up less where the model says so, and down as far as ever', () => {
    const beak = createSkinFace(skinned({ eyes: EYES, mouth: { at: [0, 1.2], wide: 0.05, bends: { wide: 0.2, by: 0.04, glad: 1.5 } } }))
    const bent = (curve: number) => {
      beak.pose({ ...restingEyes(), curve })
      return beak.uniforms.uMouthBend.value.y
    }
    expect(bent(1)).toBeCloseTo(0.027)
    expect(bent(1)).toBeCloseTo(up(1) / 2)
    expect(bent(-0.85)).toBe(up(-0.85))
  })

  it('opens behind the teeth the file has', () => {
    const teeth = (more: object) => createSkinFace(skinned({ eyes: EYES, mouth: { at: [0, 1.2], wide: 0.09, ...more } })).uniforms.uMouthTeeth.value.toArray()
    const [wide, down] = teeth({ teeth: { wide: 0.04, to: 1.17 } })
    expect(wide).toBe(0.04)
    expect(down).toBeCloseTo(0.03)
    // (none: smaller than any pixel)
    expect(Math.max(...teeth({}))).toBeLessThan(1e-4)
  })

  it('no other mouth is bent', () => {
    const plain = createSkinFace(skinned({ eyes: EYES, mouth: { at: [0, 1.2], wide: 0.05 } }))
    plain.pose({ ...restingEyes(), curve: -1 })
    expect(plain.uniforms.uMouthBend.value.y).toBeCloseTo(0)
  })
})
