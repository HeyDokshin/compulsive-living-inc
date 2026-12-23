import { Data3DTexture, LinearFilter, RGBAFormat, UnsignedByteType } from 'three'
import type { BlockTable } from '../../world/mesher/mesher'
import type { VoxelWorld } from '../../world/VoxelWorld'
import type { GiBox, GiVolume, GiWorld } from './irradiance'

/** A world as the baker needs it: blocks in one array, what is solid, colours, boxes (given in world blocks). */
export function giSnapshot(w: VoxelWorld, t: BlockTable, around: GiBox[], boxColor: [number, number, number]): GiWorld {
  const sx = w.sizeX
  const sz = w.sizeZ
  const sy = w.height
  const vol = new Uint16Array(sx * sy * sz)
  for (const c of w.chunks) {
    const ox = c.cx * 16
    const oz = c.cz * 16
    for (let y = 0; y < sy; y++)
      for (let z = 0; z < 16; z++) {
        const row = ox + (oz + z) * sx + y * sx * sz
        const src = z * 16 + y * 256
        vol.set(c.data.subarray(src, src + 16), row)
      }
  }
  const n = t.kind.length
  const solid = new Uint8Array(n)
  for (let b = 1; b < n; b++) solid[b] = t.kind[b] !== 0 && !(t.liquid && t.liquid[b] === 1) ? 1 : 0
  const boxes = around.map((b) => ({ ...b, x0: b.x0 - w.originX, x1: b.x1 - w.originX, z0: b.z0 - w.originZ, z1: b.z1 - w.originZ }))
  return {
    vol,
    sx,
    sy,
    sz,
    solid,
    topColor: t.topColor?.slice() ?? new Float32Array(n * 3).fill(0.5),
    sideColor: t.sideColor?.slice() ?? new Float32Array(n * 3).fill(0.5),
    boxes,
    boxColor,
  }
}

export function volumeTexture(v: GiVolume, data: Uint8Array): Data3DTexture {
  const t = new Data3DTexture(data, v.nx, v.ny, v.nz)
  t.format = RGBAFormat
  t.type = UnsignedByteType
  t.minFilter = LinearFilter
  t.magFilter = LinearFilter
  t.unpackAlignment = 1
  t.needsUpdate = true
  return t
}
