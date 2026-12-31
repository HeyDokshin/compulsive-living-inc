/** Numbers about the drawing, for the debug panel and the `profile` command. */
import {
  ByteType,
  DepthFormat,
  DepthStencilFormat,
  FloatType,
  HalfFloatType,
  IntType,
  LinearFilter,
  NearestFilter,
  RedFormat,
  RGBAFormat,
  RGBFormat,
  RGFormat,
  ShortType,
  UnsignedByteType,
  UnsignedInt248Type,
  UnsignedIntType,
  UnsignedShortType,
  type BufferGeometry,
  type Mesh,
  type Object3D,
  type RenderTarget,
  type ShaderMaterial,
  type Texture,
  type WebGLRenderer,
} from 'three'
import { megabytes, surfaceBytes } from './gpuMemory'

/** Live WebGL memory counters from Three.js. */
export function memoryStats(renderer: WebGLRenderer): { geometries: number; textures: number; programs: number } {
  const info = renderer.info
  return { geometries: info.memory.geometries, textures: info.memory.textures, programs: info.programs?.length ?? 0 }
}

export interface CanvasSize {
  cssWidth: number
  cssHeight: number
  bufferWidth: number
  bufferHeight: number
  pixelRatio: number
  renderScale: number
}

/** The CSS viewport, the pixels the scene is `drawn` with (the canvas may have more: see `StretchPass`) and their ratio, and the dynamic render scale. */
export function canvasSize(renderer: WebGLRenderer, drawn: { width: number; height: number; ratio: number }, renderScale: number): CanvasSize {
  const el = renderer.domElement
  return {
    cssWidth: el.clientWidth,
    cssHeight: el.clientHeight,
    bufferWidth: drawn.width,
    bufferHeight: drawn.height,
    pixelRatio: drawn.ratio,
    renderScale,
  }
}

/** Unmasked WebGL renderer string when exposed by the browser, else RENDERER. */
export function gpuRendererInfo(renderer: WebGLRenderer): string {
  try {
    const gl = renderer.getContext()
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  } catch {
    return 'unknown'
  }
}

/** One thing the frame is drawn into. */
export interface BufferInfo {
  name: string
  width: number
  height: number
  /** e.g. `RGBA16F`; with `×2` for two colour attachments, `+D` for a depth buffer. */
  format: string
  /** Samples a pixel (0 if not multisampled). */
  samples: number
  /** Estimated megabytes (see `gpuMemory.ts`). */
  mb: number
}

const CHANNELS = new Map<number, [string, number]>([
  [RGBAFormat, ['RGBA', 4]],
  [RGBFormat, ['RGB', 3]],
  [RGFormat, ['RG', 2]],
  [RedFormat, ['R', 1]],
  [DepthFormat, ['D', 1]],
  [DepthStencilFormat, ['DS', 1]],
])
const CHANNEL_BYTES = new Map<number, [number, string]>([
  [UnsignedByteType, [1, '8']],
  [ByteType, [1, '8']],
  [HalfFloatType, [2, '16F']],
  [UnsignedShortType, [2, '16']],
  [ShortType, [2, '16']],
  [FloatType, [4, '32F']],
  [UnsignedIntType, [4, '32']],
  [IntType, [4, '32']],
])

/** A pixel's bytes and the format's short name (four bytes and `?` for formats not listed: compressed, packed). */
function pixelFormat(tex: Texture): { bytes: number; name: string } {
  if (tex.type === UnsignedInt248Type) return { bytes: 4, name: 'D24S8' }
  const channels = CHANNELS.get(tex.format as number)
  const size = CHANNEL_BYTES.get(tex.type)
  if (!channels || !size) return { bytes: 4, name: '?' }
  return { bytes: channels[1] * size[0], name: channels[0] + size[1] }
}

const usesMipmaps = (tex: Texture): boolean => tex.generateMipmaps && tex.minFilter !== NearestFilter && tex.minFilter !== LinearFilter

/** Give a render target a name for the list of what the frame is drawn into (`profile`). */
export function named<T extends RenderTarget>(target: T, name: string): T {
  target.texture.name = name
  return target
}

/** What a render target is and takes (`name` for one that could not be named when made, e.g. a shadow map). */
export function targetInfo(target: RenderTarget, name = target.texture.name || 'target'): BufferInfo {
  const tex = target.texture
  const f = pixelFormat(tex)
  const colors = target.textures.length
  const depthBytes = target.depthTexture ? pixelFormat(target.depthTexture).bytes : target.depthBuffer ? 4 : 0
  const bytes = surfaceBytes({
    width: target.width,
    height: target.height,
    depth: target.depth,
    pixelBytes: f.bytes,
    colors,
    samples: target.samples,
    mipmaps: usesMipmaps(tex),
    depthBytes,
  })
  return {
    name,
    width: target.width,
    height: target.height,
    format: f.name + (colors > 1 ? `×${colors}` : '') + (depthBytes ? '+D' : ''),
    samples: target.samples,
    mb: megabytes(bytes),
  }
}

/** The canvas itself: colour and depth, multisampled if the context is. */
export function canvasInfo(renderer: WebGLRenderer): BufferInfo {
  const gl = renderer.getContext()
  const samples = Number(gl.getParameter(gl.SAMPLES)) || 0
  const { width, height } = renderer.domElement
  return { name: 'canvas', width, height, format: 'RGBA8+D', samples, mb: megabytes(surfaceBytes({ width, height, pixelBytes: 4, depthBytes: 4, samples })) }
}

const seenSources = new Set<unknown>()
const seenArrays = new Set<unknown>()
const seenGeometries = new Set<unknown>()

function addTexture(value: unknown, out: { count: number; bytes: number }): void {
  const tex = value as Texture | null
  if (!tex?.isTexture || tex.isRenderTargetTexture || seenSources.has(tex.source)) return
  seenSources.add(tex.source)
  // (a model's picture is on the graphics card alone once it is drawn: models/pictures.ts)
  const image = (tex.image ?? tex.userData.size) as { width?: number; height?: number; depth?: number } | null
  if (!image?.width || !image.height) return
  out.count++
  out.bytes += surfaceBytes({ width: image.width, height: image.height, depth: image.depth, pixelBytes: pixelFormat(tex).bytes, mipmaps: usesMipmaps(tex) })
}

function addArray(
  attribute: { array?: ArrayLike<number>; count: number; itemSize: number; data?: { array: ArrayLike<number> } } | null,
  out: { bytes: number },
): void {
  // (the ground is on the graphics card alone: four bytes a number)
  if (attribute && !attribute.data && !attribute.array) return void (out.bytes += attribute.count * attribute.itemSize * 4)
  const array = (attribute?.data?.array ?? attribute?.array) as ArrayBufferView | undefined
  if (!array || seenArrays.has(array)) return
  seenArrays.add(array)
  out.bytes += array.byteLength
}

/**
 * The scene's textures and geometry, estimated: each picture once (by its source) at its size and format, each
 * vertex array once. Walks the whole scene — for the `profile` command, not for every frame. What the passes
 * draw into is counted apart (`targetInfo`).
 */
export function sceneMemory(scene: Object3D): { textures: number; textureBytes: number; geometries: number; geometryBytes: number } {
  const tex = { count: 0, bytes: 0 }
  const geo = { count: 0, bytes: 0 }
  scene.traverse((o) => {
    const mesh = o as Mesh
    const g = mesh.geometry as BufferGeometry | undefined
    if (g?.isBufferGeometry && !seenGeometries.has(g)) {
      seenGeometries.add(g)
      geo.count++
      for (const name in g.attributes) addArray(g.attributes[name]!, geo)
      addArray(g.index, geo)
    }
    const materials = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : []
    for (const m of materials) {
      for (const key in m) addTexture((m as unknown as Record<string, unknown>)[key], tex)
      const uniforms = (m as ShaderMaterial).uniforms as Record<string, { value: unknown }> | undefined
      for (const key in uniforms) addTexture(uniforms[key]!.value, tex)
    }
  })
  seenSources.clear()
  seenArrays.clear()
  seenGeometries.clear()
  return { textures: tex.count, textureBytes: tex.bytes, geometries: geo.count, geometryBytes: geo.bytes }
}
