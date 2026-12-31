/**
 * What is behind a closed room, where the picture shows past its walls: a soft gradient that follows the hour of light,
 * brighter round the middle of the picture. One quad drawn only where nothing stands in front. A room may bring its own.
 */
import { Color, Mesh, PlaneGeometry, ShaderMaterial, type Material, type Scene } from 'three'

/** The colours at an hour of light (the sun up at 6, down at 18). */
export interface BackdropKey {
  t: number
  top: string
  bottom: string
  /** The glow behind the room. */
  glow: string
}

export interface BackdropColors {
  top: Color
  bottom: Color
  glow: Color
}

/** The numbers of the picture, for both ways it is drawn: GLSL here, nodes in nodes/sky.ts. */
export const BACKDROP = {
  /** The glow: its middle on the picture, how it is stretched, how fast it falls. */
  middle: [0.5, 0.42],
  stretch: [1.5, 1.8],
  fall: 1.6,
  /** A grain finer than a step of the screen's colours: no bands. How strong, and the noise it is taken from. */
  grain: 0.012,
  noise: { along: [0.06711056, 0.00583715], by: 52.9829189 },
} as const

const next = new Color()

/** The colours at `hour` into `out`; the keys stand in the order of their hours and go round midnight. One key: the same all day. */
export function sampleBackdrop(keys: readonly BackdropKey[], hour: number, out: BackdropColors): void {
  let i = 0
  while (i < keys.length && keys[i]!.t <= hour) i++
  const a = keys[(i - 1 + keys.length) % keys.length]!
  const b = keys[i % keys.length]!
  const span = (b.t - a.t + 24) % 24 || 24
  const k = ((hour - a.t + 24) % 24) / span
  out.top.set(a.top).lerp(next.set(b.top), k)
  out.bottom.set(a.bottom).lerp(next.set(b.bottom), k)
  out.glow.set(a.glow).lerp(next.set(b.glow), k)
}

export type BackdropUniforms = Record<keyof BackdropColors, { value: Color }>

export class RoomBackdrop implements BackdropColors {
  readonly top = new Color()
  readonly bottom = new Color()
  readonly glow = new Color()
  private readonly uniforms = { top: { value: this.top }, bottom: { value: this.bottom }, glow: { value: this.glow } }
  private readonly quad: Mesh<PlaneGeometry, Material>
  private readonly glsl: ShaderMaterial

  constructor(scene: Scene) {
    this.glsl = new ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
varying vec2 vAt;
void main() {
  vAt = uv;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`,
      fragmentShader: `
varying vec2 vAt;
uniform vec3 top, bottom, glow;
void main() {
  vec3 c = mix(bottom, top, smoothstep(0.0, 1.0, vAt.y));
  vec2 d = (vAt - vec2(${BACKDROP.middle.join(', ')})) * vec2(${BACKDROP.stretch.join(', ')});
  c = mix(c, glow, exp(-dot(d, d) * ${BACKDROP.fall}));
  float grain = fract(${BACKDROP.noise.by} * fract(dot(gl_FragCoord.xy, vec2(${BACKDROP.noise.along.join(', ')})))) - 0.5;
  gl_FragColor = vec4(c * (1.0 + grain * ${BACKDROP.grain}), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      depthWrite: false,
    })
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.glsl)
    this.quad.name = 'room backdrop'
    this.quad.userData.everywhere = true
    this.quad.frustumCulled = false
    // after all that is solid
    this.quad.renderOrder = 10000
    this.quad.visible = false
    scene.add(this.quad)
  }

  get visible(): boolean {
    return this.quad.visible
  }
  set visible(on: boolean) {
    this.quad.visible = on
  }

  /** Drawn by what `make` makes of its uniforms from now on (nodes/sky.ts); null: by GLSL again. */
  drawBy(make: ((uniforms: BackdropUniforms) => Material) | null): void {
    if (this.quad.material !== this.glsl) this.quad.material.dispose()
    this.quad.material = make?.(this.uniforms) ?? this.glsl
  }

  dispose(): void {
    this.drawBy(null)
    this.quad.removeFromParent()
    this.quad.geometry.dispose()
    this.glsl.dispose()
  }
}
