/**
 * The see-through silhouette of someone hidden: a copy of each of their meshes drawn only where something stands
 * before them, and only for real cover. A tuft, a fern or a bush reaches the knees: through those the legs would show
 * as white stumps at every step, so what is lower than `cover` over the feet hides nobody.
 */
import {
  AlwaysStencilFunc,
  GreaterDepth,
  KeepStencilOp,
  Mesh,
  MeshBasicMaterial,
  NotEqualStencilFunc,
  ReplaceStencilOp,
  SkinnedMesh,
  type Material,
  type Object3D,
} from 'three'
import { isSkinned } from '../models/SkinnedLibrary'
import type { SceneUniforms } from './SceneUniforms'
import { stylize } from './style'

/** Display values are about linear light to this power. */
const GAMMA = 2.2

/**
 * Opacity for the see-through silhouette of someone hidden. It is given as it should look in display values;
 * blended in linear light (the HDR picture) the same share of white would glare, so less of it goes in.
 */
export function ghostOpacity(opacity: number, linear: boolean): number {
  return linear ? opacity ** GAMMA : opacity
}

/**
 * How far before a point at height `h` over the feet a thing must be to count as cover (blocks along the line to the
 * eye, which rises by `rise` a block): as far as that line is still lower than `cover`. The shader does the same.
 */
export function coverAhead(h: number, rise: number, cover: number): number {
  return Math.max(COVER_LEAST, (cover - h) / Math.max(COVER_RISE, rise))
}
const COVER_LEAST = 0.3
const COVER_RISE = 0.15

/**
 * Whoever has a silhouette is drawn after all that may stand before them (things are 0, the single leaves of the crowns
 * less): what is drawn later would find them there already, and there would be no silhouette on it. The land is later still.
 */
const AFTER_COVER = 0.5

/** The copy is moved towards the eye along the line of sight: in the picture it stays where it was, but only what is before it there hides it. */
const AHEAD = `{
  vec3 ghostAt = (modelMatrix * vec4(transformed, 1.0)).xyz;
  float ghostFar = length(mvPosition.xyz);
  float ghostRise = (cameraPosition.y - ghostAt.y) / max(0.01, ghostFar);
  float ghostAhead = max(${COVER_LEAST}, (uGhost.y - (ghostAt.y - uGhost.x)) / max(${COVER_RISE}, ghostRise));
  mvPosition.xyz *= 1.0 - min(0.9, ghostAhead / max(0.01, ghostFar));
  gl_Position = projectionMatrix * mvPosition;
}
#include <logdepthbuf_vertex>`

type Look = { color: string; opacity: number }
type GhostOf = { material: MeshBasicMaterial; uniform: { value: { x: number; y: number } }; nodes: number; parts: number; color: string; opacity: number }

export class Ghosts {
  /** Are they drawn (not while the camera films a scene)? */
  on = true
  /** Is the picture blended in linear light (see `ghostOpacity`)? */
  linear = false
  /** Blocks over the feet: what is lower is no cover. */
  cover = 1.2
  private readonly has = new WeakSet<Mesh>()
  /** Stencil-writing clones of entity materials, so silhouettes ignore the entity's own parts. */
  private readonly writers = new WeakMap<Material, Material>()
  private readonly writerList: Material[] = []

  constructor(private readonly uniforms: SceneUniforms) {}

  /** Every frame for a view that has one; `check` — see whether parts were attached (held items, clothes). */
  frame(view: Object3D, look: Look, feet: number, check: boolean): void {
    let g = view.userData.ghost as GhostOf | undefined
    if (!g) view.userData.ghost = g = this.make()
    // (a body that has just come is not drawn without the stencil first: that is another pipeline, and the frame waits for it)
    if (g.nodes === 0 || g.parts !== view.children.length || check) {
      g.parts = view.children.length
      const nodes = countNodes(view)
      if (g.nodes !== nodes) {
        this.attach(view, g.material)
        g.nodes = countNodes(view)
      }
    }
    if (g.color !== look.color) g.material.color.set((g.color = look.color))
    g.material.visible = this.on
    g.material.opacity = ghostOpacity(look.opacity, this.linear)
    g.uniform.value.x = feet
    g.uniform.value.y = this.cover
  }

  /** For this frame: are they drawn, into linear light, and what is cover (blocks over the feet). */
  aim(on: boolean, linear: boolean, cover: number): void {
    this.on = on
    this.linear = linear
    this.cover = cover
  }

  private make(): GhostOf {
    const uniform = { value: { x: 0, y: 0 } }
    const material = stylize(
      this.uniforms,
      new MeshBasicMaterial({
        transparent: true,
        depthFunc: GreaterDepth,
        depthWrite: false,
        // only where the entity itself was not drawn (stencil != 1)
        stencilWrite: true,
        stencilRef: 1,
        stencilFunc: NotEqualStencilFunc,
        stencilFail: KeepStencilOp,
        stencilZFail: KeepStencilOp,
        stencilZPass: KeepStencilOp,
      }),
    )
    const bend = material.onBeforeCompile
    material.onBeforeCompile = (shader, renderer) => {
      bend.call(material, shader, renderer)
      shader.uniforms.uGhost = uniform
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform vec2 uGhost;')
        .replace('#include <logdepthbuf_vertex>', AHEAD)
    }
    const key = material.customProgramCacheKey()
    material.customProgramCacheKey = () => key + '|ghost'
    return { material, uniform, nodes: 0, parts: 0, color: '', opacity: 0 }
  }

  /** A see-through copy of each mesh that has none yet, drawn only where the real one is hidden (depth test inverted). */
  private attach(view: Object3D, material: MeshBasicMaterial): void {
    const meshes: Mesh[] = []
    view.traverse((o) => {
      const m = o as Mesh
      if (m.isMesh && !m.userData.silhouette && !m.userData.furLayer && !this.has.has(m)) meshes.push(m)
    })
    for (const m of meshes) {
      this.has.add(m)
      m.material = this.writer(m.material as Material)
      if (!m.renderOrder && !m.material.transparent) m.renderOrder = AFTER_COVER
      // a skinned mesh's ghost bends with the same skeleton
      let ghost: Mesh
      if (isSkinned(m)) {
        const skinned = new SkinnedMesh(m.geometry, material)
        skinned.bind(m.skeleton, m.bindMatrix)
        ghost = skinned
      } else ghost = new Mesh(m.geometry, material)
      ghost.userData.silhouette = true
      ghost.renderOrder = 10
      m.add(ghost)
    }
  }

  private writer(base: Material): Material {
    // (nobody else is drawn with it: written on itself, no copy to keep and to free)
    if (base.userData.own) return writesStencil(base)
    let m = this.writers.get(base)
    if (!m) {
      m = base.clone()
      m.onBeforeCompile = base.onBeforeCompile
      m.customProgramCacheKey = base.customProgramCacheKey
      writesStencil(m)
      this.writers.set(base, m)
      this.writerList.push(m)
    }
    return m
  }

  dispose(): void {
    for (const m of this.writerList) m.dispose()
    this.writerList.length = 0
  }
}

/** Where this is drawn, the stencil is 1: no silhouette there. */
function writesStencil(m: Material): Material {
  m.stencilWrite = true
  m.stencilRef = 1
  m.stencilFunc = AlwaysStencilFunc
  m.stencilZPass = ReplaceStencilOp
  return m
}

/** Free a view's ghost with the view. */
export function disposeGhost(view: Object3D): void {
  ;(view.userData.ghost as GhostOf | undefined)?.material.dispose()
}

export function countNodes(o: Object3D): number {
  let n = 1
  const ch = o.children
  for (let i = 0; i < ch.length; i++) n += countNodes(ch[i]!)
  return n
}
