/** A thing that comes and goes as a whole: a wall before the player who is inside, a roof over them. */
import { Mesh, type Material, type Object3D } from 'three'
import { fadeNoise } from './ditherNoise'
import { LOD_SAMPLE } from './lodTransition'

interface Dissolved {
  share: { value: number }
  /** Its materials with holes in them, by the whole ones. */
  copies: Map<Material, Material>
}
const dissolved = new WeakMap<Object3D, Dissolved>()

/** The same look with as many holes as `share` (0…1) leaves: every light on it stays, and nothing is sorted. */
function withHoles(base: Material, share: { value: number }): Material {
  const m = base.clone()
  // (three does not copy them for every kind of material)
  if (base.defines) m.defines = { ...base.defines }
  m.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer)
    Object.assign(shader.uniforms, fadeNoise, { uShare: share })
    shader.fragmentShader =
      'uniform float uShare;\nuniform sampler2D uFadeNoise;\nuniform float uFadeNoiseSize;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', `${LOD_SAMPLE}\n  if (lodSample >= uShare) discard;\n#include <opaque_fragment>`)
  }
  m.customProgramCacheKey = () => `${base.customProgramCacheKey()}|dissolve`
  return m
}

/** Draw so much of a thing (1: all of it, 0: none), whatever stands in it by now; it throws its shade while anything is left. */
export function dissolve(thing: Object3D, share: number): void {
  thing.visible = share > 0
  let d = dissolved.get(thing)
  if (!d) {
    if (share >= 1) return
    dissolved.set(thing, (d = { share: { value: share }, copies: new Map() }))
  }
  d.share.value = share
  const { copies } = d
  thing.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const whole = (o.userData.whole as Material | undefined) ?? (o.material as Material)
    o.userData.whole = whole
    if (share >= 1) o.material = whole
    else {
      let copy = copies.get(whole)
      if (!copy) copies.set(whole, (copy = withHoles(whole, d.share)))
      o.material = copy
    }
  })
}

/**
 * Make ready what a thing will go with, so that the first frame of it does not wait: `compile` is given the thing as it
 * will look then, and says when that can be drawn.
 */
export function readyToDissolve(thing: Object3D, compile: (thing: Object3D) => Promise<void>): Promise<void> {
  dissolve(thing, JUST_SHORT)
  const ready = compile(thing)
  dissolve(thing, 1)
  return ready
}
/** All of it but for nothing one could see: the look with holes, without one. */
const JUST_SHORT = 0.999

/** Free what it was dissolved with. */
export function endDissolve(thing: Object3D): void {
  for (const m of dissolved.get(thing)?.copies.values() ?? []) m.dispose()
  dissolved.delete(thing)
}

/** Both of them for one who goes some day (`track`: what to do then): the copies go too. */
export function dissolver(track: (undo: () => void) => unknown, compile: (thing: Object3D) => Promise<void>) {
  const known = new WeakSet<Object3D>()
  const keep = (thing: Object3D) => {
    if (known.has(thing)) return
    known.add(thing)
    track(() => endDissolve(thing))
  }
  return {
    dissolve(thing: Object3D, share: number): void {
      dissolve(thing, share)
      keep(thing)
    },
    readyToDissolve(thing: Object3D): Promise<void> {
      keep(thing)
      return readyToDissolve(thing, compile)
    },
  }
}
