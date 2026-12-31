/** The parts of n8ao (screen-space ambient occlusion) the renderer uses: the package ships no types. */
declare module 'n8ao' {
  import type { Camera, Color, Scene, ShaderMaterial, Texture, Vector4, WebGLRenderer, WebGLRenderTarget } from 'three'
  import type { Pass } from 'postprocessing'

  interface Quad<M = ShaderMaterial> {
    material: M
    render(renderer: WebGLRenderer): void
    dispose(): void
  }

  export class N8AOPostPass extends Pass {
    constructor(scene: Scene, camera: Camera, width?: number, height?: number)
    configuration: {
      aoSamples: number
      aoRadius: number
      denoiseSamples: number
      denoiseRadius: number
      distanceFalloff: number
      intensity: number
      color: Color
      halfRes: boolean
      gammaCorrection: boolean
      screenSpaceRadius: boolean
      transparencyAware: boolean
    }
    autoDetectTransparency: boolean
    setQualityMode(mode: 'Performance' | 'Low' | 'Medium' | 'High' | 'Ultra'): void
    setSize(width: number, height: number): void
    render(renderer: WebGLRenderer, input: WebGLRenderTarget, output: WebGLRenderTarget): void
    /** Its own things, which `CornerShadePass` puts others in place of. */
    protected depthMipsSupported: boolean
    protected depthMipAtlas: {
      target: { texture: Texture | null } | null
      levels: Vector4[]
      update(renderer: WebGLRenderer, depth: Texture, width: number, height: number): void
      dispose(): void
    }
    protected outputTargetInternal: WebGLRenderTarget
    protected effectShaderQuad: Quad
    protected effectCompositerQuad: Quad
    protected copyQuad: Quad<{ uniforms: { tDiffuse: { value: Texture | null } } }>
  }
}
