import { CanvasTexture, SRGBColorSpace } from 'three'

/** The soft round spot every shade on the ground is drawn with. */
export function makeBlobTexture(): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, 'rgba(38,46,76,1)')
  grad.addColorStop(0.48, 'rgba(38,46,76,0.68)')
  grad.addColorStop(0.8, 'rgba(38,46,76,0.18)')
  grad.addColorStop(1, 'rgba(38,46,76,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 64, 64)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}
