/** Made-up pictures for the comparison pages. */
import { Data3DTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from 'three'

/** A picture with soft blots, the same every time. */
export function blots(size: number, paint: (n: number, x: number, y: number) => [number, number, number]): DataTexture {
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const n = 0.5 + 0.25 * Math.sin(x * 0.5 + Math.sin(y * 0.3) * 2) + 0.25 * Math.sin(y * 0.7 + x * 0.2)
      data.set([...paint(n, x / size, y / size), 255], (y * size + x) * 4)
    }
  const t = new DataTexture(data, size, size, RGBAFormat)
  t.wrapS = t.wrapT = RepeatWrapping
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

/** What a baked volume of light may hold, the `n`th of several; how much of the sky is seen, from … and up to so much more. */
export function air(n: number, least = 120, more = 130): Data3DTexture {
  const size = 8
  const light = new Uint8Array(size ** 3 * 4)
  for (let i = 0; i < size ** 3; i++)
    light.set([90 + ((i * 7) % 60) - n * 40, 80 + ((i * 11) % 50) + n * 30, 40 + n * 60, least + ((i * (5 + n)) % more)], i * 4)
  const volume = new Data3DTexture(light, size, size, size)
  volume.minFilter = volume.magFilter = LinearFilter
  volume.needsUpdate = true
  return volume
}
