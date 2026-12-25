/** The room's picture and the blurred copies three.js makes of it: new with each picture, all gone when the room is left. */
import { HemisphereLight, MeshPhysicalMaterial, Scene, type RenderTarget, type Texture, type WebGLRenderer } from 'three'
import { WebGLEnvironments } from 'three/src/renderers/webgl/WebGLEnvironments.js'
import { expect, it } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { createProbeUniforms, reflectsRoom, RoomReflections, type ReflectionSettings } from '../../../src/engine/render/RoomReflections'

const settings: ReflectionSettings = EngineConfigSchema.parse({}).fx.reflections
const box = { x0: 0, y0: 0, z0: 0, x1: 8, y1: 4, z1: 8 }

/** Rooms on a renderer that only asks for what a shiny thing mirrors, with three.js's own keeper of the copies; `copies`: those on the card now. */
function rooms() {
  let target: RenderTarget | null = null
  const copies = new Set<RenderTarget>()
  let blurred = 0
  const renderer = {
    isWebGLRenderer: true,
    coordinateSystem: 2000,
    xr: { enabled: false },
    autoClear: true,
    state: { buffers: { depth: { getReversed: () => false } } },
    getRenderTarget: () => target,
    getActiveCubeFace: () => 0,
    getActiveMipmapLevel: () => 0,
    setRenderTarget: (t: RenderTarget | null) => {
      target = t
      if ((t as { isWebGLCubeRenderTarget?: boolean } | null)?.isWebGLCubeRenderTarget) t!.addEventListener('dispose', () => gone.add(t!.texture))
      if (!(t?.texture as { isPMREMTexture?: boolean } | undefined)?.isPMREMTexture) return
      blurred++
      if (copies.has(t!)) return
      copies.add(t!)
      t!.addEventListener('dispose', () => copies.delete(t!))
    },
    // (drawing the room for its picture too, by what the thing mirrors at that moment)
    render: () => {
      if (inPicture && material.envMap) mirrored(material.envMap)
    },
    compile: () => {},
  } as unknown as WebGLRenderer
  // (three.js's own part: a plain function, whatever its types say)
  const environments = (WebGLEnvironments as unknown as (r: WebGLRenderer) => { get(texture: Texture, pmrem: boolean): Texture | null })(renderer)
  const probe = createProbeUniforms()
  const material = new MeshPhysicalMaterial()
  reflectsRoom(probe, material)
  let inPicture = false
  const gone = new Set<Texture>()
  /** As WebGLRenderer asks for a material's envMap. */
  const mirrored = (picture: Texture) => {
    expect(gone.has(picture), 'mirrors a picture already freed').toBe(false)
    // (blurring draws as well: not the room)
    const before = inPicture
    inPicture = false
    expect((environments.get(picture, true) as { isPMREMTexture?: boolean }).isPMREMTexture).toBe(true)
    inPicture = before
  }
  const reflections = new RoomReflections(renderer, new Scene(), probe)
  const light = new HemisphereLight()
  return {
    reflections,
    copies,
    blurred: () => blurred,
    /** So many seconds in the room; `shiny`: something in the picture mirrors it. */
    stay(seconds: number, shiny = true, s = settings) {
      for (let t = 0; t < seconds; t += 0.1) {
        inPicture = shiny
        reflections.update(0.1, s, light)
        inPicture = false
        if (material.envMap && shiny) mirrored(material.envMap)
      }
    },
  }
}

it('nothing of a room is left on the card after it, however often one goes in and out', () => {
  const r = rooms()
  for (let visit = 0; visit < 3; visit++) {
    const leave = r.reflections.room(box)
    r.stay(5)
    expect(r.copies.size).toBe(1)
    leave()
    expect(r.copies.size).toBe(0)
  }
})

it('…nor when the shiny thing came into the picture late, the room was left early, or the size was changed in it', () => {
  const r = rooms()
  let leave = r.reflections.room(box)
  r.stay(4, false)
  r.stay(1)
  leave()
  expect(r.copies.size).toBe(0)
  leave = r.reflections.room(box)
  r.stay(1)
  leave()
  expect(r.copies.size).toBe(0)
  r.reflections.room(box)
  r.stay(4)
  r.stay(1, true, { ...settings, size: 64 })
  expect(r.copies.size).toBe(1)
  r.stay(1, true, { ...settings, enabled: false })
  expect(r.copies.size).toBe(0)
})

it('a later picture of the same room is blurred anew', () => {
  const r = rooms()
  r.reflections.room(box)
  r.stay(1)
  const once = r.blurred()
  expect(once).toBeGreaterThan(0)
  r.stay(4)
  expect(r.blurred()).toBeGreaterThan(once)
  expect(r.copies.size).toBe(1)
})

it('a room pictured in another size is drawn by the old picture until the new one is there, and only the new one stays', () => {
  const r = rooms()
  const leave = r.reflections.room(box)
  r.stay(5)
  for (const size of [64, 128, 32]) {
    r.stay(1, true, { ...settings, size })
    expect(r.copies.size).toBe(1)
  }
  leave()
  expect(r.copies.size).toBe(0)
})
