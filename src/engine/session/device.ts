/** What the player's device can do, read off its WebGL. */

/** What the device can do, for picking a level on 'auto'. */
export interface DeviceInfo {
  /** Half-float render targets (the HDR picture). */
  hdr: boolean
  /** A coarse pointer (a phone, a tablet). */
  touch: boolean
  /** A software renderer (no GPU). */
  software: boolean
  /** What the GPU calls itself; empty when the browser does not say. */
  name?: string
}

/** The device as a WebGL context sees it. */
export function deviceOf(gl: WebGLRenderingContext | WebGL2RenderingContext): DeviceInfo {
  let name = ''
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  } catch {
    // no name: assume a GPU
  }
  return {
    name,
    hdr: !!(gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float')),
    touch: typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches,
    software: /swiftshader|llvmpipe|softpipe|basic render/i.test(name),
  }
}
