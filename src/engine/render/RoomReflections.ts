import { Color, CubeCamera, HalfFloatType, LinearFilter, ShaderChunk, Uniform, Vector3, WebGLCubeRenderTarget } from 'three'
import type { HemisphereLight, Material, Scene, Texture, WebGLRenderer } from 'three'
import { ProbeClock, probePlace, type ProbeBox, type ProbeMode } from './roomProbe'
import { named } from './renderStats'

/** What mirrors the room: a `MeshPhysicalMaterial`, or the one made of nodes. */
export type Shiny = Material & { envMap: Texture | null; envMapIntensity: number }

/**
 * What the shiny materials of one picture mirror: the uniforms their shaders read, the materials themselves
 * and the room's picture they are given. One per picture (in `SceneUniforms`), like every other uniform.
 */
export function createProbeUniforms() {
  return {
    uniforms: {
      /** 1 while there is a picture of the room to reflect. */
      uProbeOn: new Uniform(0),
      uProbeMin: new Uniform(new Vector3()),
      uProbeMax: new Uniform(new Vector3()),
      uProbePos: new Uniform(new Vector3()),
      /** How much of the room's picture lights a thing evenly, besides being mirrored in it (0: the scene's lights do that). */
      uProbeDiffuse: new Uniform(0),
    },
    /**
     * The picture is given to these one by one and not set as the scene's environment: three.js would hand
     * that to every matte material too, and the whole room would change colour.
     */
    materials: new Set<Shiny>(),
    /** The room's picture they are given now, and how strongly they mirror it. */
    shown: { picture: null as Texture | null, strength: 1 },
  }
}

export type ProbeUniforms = ReturnType<typeof createProbeUniforms>

const HEAD = /* glsl */ `
uniform float uProbeOn;
uniform vec3 uProbeMin;
uniform vec3 uProbeMax;
uniform vec3 uProbePos;
uniform float uProbeDiffuse;
varying vec3 vProbeWorld;
// The room's picture was taken from its middle: follow the reflected ray to the wall it hits and look the
// picture up towards that point (roomProbe.ts does the same in numbers).
vec3 probeProject(vec3 dir) {
  if (uProbeOn < 0.5) return dir;
  vec3 d = mix(vec3(-1.0), vec3(1.0), step(0.0, dir)) * max(abs(dir), vec3(1e-4));
  vec3 far = (mix(uProbeMin, uProbeMax, step(0.0, d)) - vProbeWorld) / d;
  float t = max(0.0, min(min(far.x, far.y), far.z));
  vec3 to = vProbeWorld + dir * t - uProbePos;
  return dot(to, to) > 1e-8 ? normalize(to) : dir;
}
`

const TO_WORLD = 'reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );'
const EVEN = 'return PI * envMapColor.rgb * envMapIntensity;'

/** three.js's reflection code with the ray corrected for the room, and the even light of the picture scaled. */
function patchedChunk(): string {
  const chunk = ShaderChunk.envmap_physical_pars_fragment
  if (!chunk.includes(TO_WORLD) || !chunk.includes(EVEN)) throw new Error('three.js changed its reflection shader: the room probe needs updating')
  return HEAD + chunk.replaceAll(TO_WORLD, TO_WORLD + '\n reflectVec = probeProject( reflectVec );').replace(EVEN, EVEN.replace(';', ' * uProbeDiffuse;'))
}

/** Make a physical material's shader reflect the room where it stands (call from `onBeforeCompile`). */
export function probeShader(probe: ProbeUniforms, shader: { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string }): void {
  Object.assign(shader.uniforms, probe.uniforms)
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vProbeWorld;').replace(
    '#include <worldpos_vertex>',
    `#include <worldpos_vertex>
    {
      vec4 probeAt = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        probeAt = instanceMatrix * probeAt;
      #endif
      vProbeWorld = (modelMatrix * probeAt).xyz;
    }`,
  )
  shader.fragmentShader = shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>', patchedChunk())
}

/** This material mirrors the room it is in (its shader must be patched with `probeShader`). */
export function reflectsRoom(probe: ProbeUniforms, material: Shiny): void {
  probe.materials.add(material)
  material.envMap = probe.shown.picture
  material.envMapIntensity = probe.shown.strength
  material.addEventListener('dispose', () => probe.materials.delete(material))
  // the engine makes copies of a material (out in the weather, fading in, an outline): they mirror the room too
  const clone = material.clone
  material.clone = function (this: Shiny) {
    const copy = clone.call(this)
    reflectsRoom(probe, copy)
    return copy
  } as typeof material.clone
}

/** Give the shiny materials the room's picture, or take it away (`null`). */
export function showRoom(probe: ProbeUniforms, picture: Texture | null, strength: number): void {
  if (picture === probe.shown.picture && strength === probe.shown.strength) return
  const other = !picture !== !probe.shown.picture
  probe.shown.picture = picture
  probe.shown.strength = strength
  for (const m of probe.materials) {
    m.envMap = picture
    m.envMapIntensity = strength
    // (with a picture and without are two shaders: `WebGLRenderer` sees that by itself, the new renderer has to be told)
    if (other) m.needsUpdate = true
  }
}

export interface ReflectionSettings {
  enabled: boolean
  mode: ProbeMode
  /** Seconds between pictures of an `updated` room. */
  every: number
  /** The side of a face of the picture (pixels). */
  size: number
  strength: number
  diffuse: number
  /** Blocks above the floor the room is pictured from. */
  eye: number
  /** How bright the missing ceiling is in the picture, in the room's ambient light. */
  ceiling: number
}

/**
 * The reflections of the room the camera is in: a cube map of it, taken from its middle and given to the
 * shiny materials — metal, glaze, glass (three.js blurs it by roughness). Taken
 * when the room is entered (`baked`) or every few seconds as well (`updated`), and freed when the room is left.
 */
export class RoomReflections {
  readonly clock = new ProbeClock()
  private box: ProbeBox | null = null
  private target: WebGLCubeRenderTarget | null = null
  private camera: CubeCamera | null = null
  private size = 0
  private ceiling = new Color()

  constructor(
    private renderer: WebGLRenderer,
    private scene: Scene,
    private probe: ProbeUniforms,
  ) {}

  /** The camera is in a room with this inside; returns how to say it has left it. */
  room(box: ProbeBox): () => void {
    this.box = box
    this.clock.enter()
    this.probe.uniforms.uProbeMin.value.set(box.x0, box.y0, box.z0)
    this.probe.uniforms.uProbeMax.value.set(box.x1, box.y1, box.z1)
    return () => {
      if (this.box === box) this.leave()
    }
  }

  update(dt: number, s: ReflectionSettings, ambient: HemisphereLight): void {
    if (!s.enabled || !this.box) {
      if (this.target) {
        this.free()
        // switched off inside a room: switched on again, the room is pictured as when entered
        if (this.box) this.clock.enter()
      }
      return
    }
    this.clock.mode = s.mode
    this.clock.every = s.every
    this.probe.uniforms.uProbeDiffuse.value = s.diffuse
    if (!this.clock.due(dt) && !(this.target && this.size !== s.size)) {
      if (this.target) showRoom(this.probe, this.target.texture, s.strength)
      return
    }
    // a picture of another size is freed only when the new one is taken and given out: the shiny things in the room
    // mirror it till then, and three.js would make blurred copies of a freed picture that nobody frees
    let replaced: WebGLCubeRenderTarget | null = null
    if (!this.target || this.size !== s.size) {
      replaced = this.target
      this.size = s.size
      this.target = named(
        new WebGLCubeRenderTarget(s.size, { type: HalfFloatType, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter }),
        'room.reflection',
      )
      this.camera = new CubeCamera(0.05, 80, this.target)
    }
    const [x, y, z] = probePlace(this.box, s.eye)
    this.camera!.position.set(x, y, z)
    this.probe.uniforms.uProbePos.value.set(x, y, z)
    const xr = this.renderer.xr.enabled
    this.renderer.xr.enabled = false
    // rooms have no ceiling and their near walls are cut low for the camera: past them is the dark outside,
    // which a shiny thing would mirror as black patches — picture a dim ceiling in the room's light there
    const outside = this.scene.background
    this.scene.background = this.ceiling.copy(ambient.color).multiplyScalar(ambient.intensity * s.ceiling)
    this.camera!.update(this.renderer, this.scene)
    this.scene.background = outside
    this.renderer.xr.enabled = xr
    // three.js makes the blurred copies (by roughness) from the picture when it is next used. Those of the last picture
    // go here. The camera asks for new ones by `needsPMREMUpdate`: copies made so are never freed by three.js, so the
    // texture is made to look like one never used
    this.target.texture.dispose()
    this.target.texture.pmremVersion = 0
    showRoom(this.probe, this.target.texture, s.strength)
    this.probe.uniforms.uProbeOn.value = 1
    this.freeTarget(replaced)
  }

  private leave(): void {
    this.box = null
    this.clock.leave()
    this.free()
  }

  /** A picture and its blurred copies go: three.js frees the copies with the picture's texture, not with its target. */
  private freeTarget(target: WebGLCubeRenderTarget | null): void {
    target?.texture.dispose()
    target?.dispose()
  }

  private free(): void {
    this.probe.uniforms.uProbeOn.value = 0
    showRoom(this.probe, null, this.probe.shown.strength)
    this.freeTarget(this.target)
    this.target = null
    this.camera = null
    this.size = 0
  }

  dispose(): void {
    this.leave()
  }
}
