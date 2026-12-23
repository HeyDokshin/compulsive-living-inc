/**
 * How much GPU memory a picture takes — an estimate from its size and format. The driver's own numbers are not
 * given to a web page, and a driver may pad or compress, so this says how large things are next to each other,
 * not what the GPU reports. No three.js here.
 */
export interface Surface {
  width: number
  height: number
  /** Layers of a 3D picture (1 if flat). */
  depth?: number
  /** Bytes of one pixel of colour. */
  pixelBytes: number
  /** Colour attachments (several for a target drawn into at once). */
  colors?: number
  /** Samples a pixel, if multisampled: the samples are kept beside the picture they are resolved into. */
  samples?: number
  mipmaps?: boolean
  /** Bytes of one pixel of the depth buffer (0 without one). */
  depthBytes?: number
}

export function surfaceBytes(s: Surface): number {
  const pixels = Math.max(0, s.width) * Math.max(0, s.height) * Math.max(1, s.depth ?? 1)
  const samples = Math.max(0, s.samples ?? 0)
  const color = pixels * s.pixelBytes * (s.colors ?? 1)
  return color * (s.mipmaps ? 4 / 3 : 1) + color * samples + pixels * (s.depthBytes ?? 0) * Math.max(1, samples)
}

export function megabytes(bytes: number): number {
  return Math.round((bytes / (1024 * 1024)) * 100) / 100
}
