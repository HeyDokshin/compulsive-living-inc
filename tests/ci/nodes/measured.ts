/**
 * A page that draws one scene over and over, and how long it takes: the card waited for after each frame, or once in some. For
 * three's new renderer by either way, and for the one the game has (tools/webgpu.mjs).
 */
import { type Camera, HalfFloatType, NearestFilter, type Scene, type Texture, WebGLRenderer, WebGLRenderTarget } from 'three'
import { RenderTarget, WebGPURenderer } from 'three/webgpu'

export interface Drawn {
  /** Of a frame, till the card was done with it; and till the script was. */
  ms: number[]
  cpu: number[]
  calls: number
  triangles: number
}
interface Backend {
  isWebGPUBackend?: boolean
  gl?: WebGL2RenderingContext
  device?: { queue: { onSubmittedWorkDone(): Promise<void> }; lost: Promise<unknown> }
}

/** A card that has only the part of WebGPU old phones have. */
async function lesser(): Promise<unknown> {
  const { gpu } = navigator as unknown as { gpu: { requestAdapter(o: object): Promise<{ requestDevice(): Promise<{ features: Set<string> }> } | null> } }
  const device = await (await gpu.requestAdapter({ featureLevel: 'compatibility' }))!.requestDevice()
  if (device.features.has('core-features-and-limits')) throw new Error('the card has all of WebGPU')
  return device
}

/** three's new renderer, by WebGPU or by WebGL2, and nothing in place of the one asked for. `less`: by the part of WebGPU old phones have. */
export async function newRenderer(canvas: HTMLCanvasElement, webgpu: boolean, less = false): Promise<WebGPURenderer> {
  const device = webgpu && less ? await lesser() : undefined
  const renderer = new WebGPURenderer({ canvas, forceWebGL: !webgpu, antialias: false, device } as ConstructorParameters<typeof WebGPURenderer>[0])
  await renderer.init()
  if (!!(renderer as unknown as { backend: Backend }).backend.isWebGPUBackend !== webgpu)
    throw new Error(`asked for ${webgpu ? 'WebGPU' : 'WebGL2'}, got the other`)
  return renderer
}

/** `move`: what changes from frame to frame, by the time (seconds); `after`: what is drawn over the scene, into pictures of its own. */
export async function measured(
  renderer: WebGPURenderer | WebGLRenderer,
  scene: Scene,
  camera: Camera,
  [width, height]: [number, number],
  move: (time: number) => void,
  after?: (seen: Texture) => void,
) {
  const old = renderer instanceof WebGLRenderer ? renderer : null
  const fresh = old ? null : (renderer as WebGPURenderer)
  const backend: Backend = fresh ? (fresh as unknown as { backend: Backend }).backend : { gl: old!.getContext() as WebGL2RenderingContext }
  const webgpu = !!backend.isWebGPUBackend
  const options = { type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter } as const
  const into = old ? new WebGLRenderTarget(width, height, options) : new RenderTarget(width, height, options)
  ;(renderer as WebGLRenderer).setRenderTarget(into as WebGLRenderTarget)
  // (all a frame draws is counted, not the last of its passes)
  renderer.info.autoReset = false
  move(3)
  await renderer.compileAsync(scene, camera)

  // (a card that gave up draws very fast)
  let lost = false
  void backend.device?.lost.then(() => (lost = true))
  const pixel = new Uint16Array(4)
  const done = async () => {
    if (backend.device) return backend.device.queue.onSubmittedWorkDone()
    const gl = backend.gl!
    const was = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null)
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.HALF_FLOAT, pixel)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, was)
  }
  const inside = fresh as unknown as { _nodes: { nodeFrame: { update(): void } }; _animation: { stop(): void } } | null
  // (three's own loop goes on in a page nobody draws in, and takes its share of the machine from the other one)
  inside?._animation.stop()
  let time = 0
  const frame = () => {
    // (three draws the shadows once for each frame of the browser, and a loop that never lets go of the page is all one frame to it)
    inside?._nodes.nodeFrame.update()
    move(3 + (time = (time + 1) % 60) * 0.02)
    renderer.render(scene, camera)
    if (after) {
      after(into.texture)
      ;(renderer as WebGLRenderer).setRenderTarget(into as WebGLRenderTarget)
    }
    // (WebGPU hands its work over as it goes; WebGL would hold it back till it is asked for something)
    backend.gl?.flush()
  }
  return {
    /** `count` times `every` frames, the card waited for after each `every`; `rest`: milliseconds with nothing to do before each, not counted. */
    async draw(count: number, every: number, rest = 0): Promise<Drawn> {
      const out: Drawn = { ms: [], cpu: [], calls: 0, triangles: 0 }
      for (let i = 0; i < count; i++) {
        if (rest) await new Promise((done) => setTimeout(done, rest))
        const from = performance.now()
        for (let k = 0; k < every; k++) {
          renderer.info.reset()
          frame()
        }
        const sent = performance.now()
        const { triangles } = renderer.info.render
        Object.assign(out, { calls: old ? old.info.render.calls : fresh!.info.render.drawCalls, triangles })
        await done()
        if (lost || backend.gl?.isContextLost()) throw new Error('the card was lost')
        out.ms.push((performance.now() - from) / every)
        out.cpu.push((sent - from) / every)
      }
      return out
    },
    /** What is drawn at one moment, 0…255, from the top row. */
    async picture(): Promise<string> {
      time = 0
      frame()
      const raw = old
        ? new Uint16Array(width * height * 4)
        : ((await fresh!.readRenderTargetPixelsAsync(into as RenderTarget, 0, 0, width, height)) as Uint16Array)
      if (old) old.readRenderTargetPixels(into as WebGLRenderTarget, 0, 0, width, height, raw)
      // (rows of a WebGPU copy are filled up to 256 bytes)
      const stride = Math.round(raw.length / 4 / height)
      const out = Object.assign(document.createElement('canvas'), { width, height })
      const [to, data] = [out.getContext('2d')!, new ImageData(width, height)]
      const half = (h: number) => {
        const [e, f] = [(h >> 10) & 31, h & 1023]
        return (h & 0x8000 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + f / 1024) : 2 ** -14 * (f / 1024))
      }
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          const [i, o] = [((webgpu ? y : height - 1 - y) * stride + x) * 4, (y * width + x) * 4]
          for (let k = 0; k < 3; k++) data.data[o + k] = Math.min(1, Math.max(0, half(raw[i + k]!))) ** (1 / 2.2) * 255
          data.data[o + 3] = 255
        }
      to.putImageData(data, 0, 0)
      return out.toDataURL()
    },
  }
}
