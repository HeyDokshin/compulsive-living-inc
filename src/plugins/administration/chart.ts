/** The map on the office's wall: the island as it is now, inked on old paper by a careful paw. Painted anew each time one comes in. */
import { onChart, type Land } from './island'

/** A building to mark; `flag`: the one we are in. */
export interface ChartMark {
  x: number
  z: number
  roof: string
  flag: boolean
}

const INK = '#5a4330'

function house(g: CanvasRenderingContext2D, x: number, y: number, s: number, m: ChartMark): void {
  g.save()
  g.translate(x, y)
  g.scale(s, s)
  g.lineWidth = 0.14
  g.lineJoin = 'round'
  g.strokeStyle = INK
  g.fillStyle = '#fff6df'
  g.beginPath()
  g.rect(-0.75, -0.35, 1.5, 1)
  g.fill()
  g.stroke()
  g.fillStyle = m.roof
  g.beginPath()
  g.moveTo(-1.05, -0.3)
  g.lineTo(0, -1.25)
  g.lineTo(1.05, -0.3)
  g.closePath()
  g.fill()
  g.stroke()
  if (m.flag) {
    g.beginPath()
    g.moveTo(0, -1.2)
    g.lineTo(0, -2.7)
    g.stroke()
    g.fillStyle = '#d9574a'
    g.beginPath()
    g.moveTo(0, -2.7)
    g.lineTo(1.2, -2.3)
    g.lineTo(0, -1.9)
    g.closePath()
    g.fill()
    g.stroke()
  }
  g.restore()
}

/** Four long points and four short ones; the north one is red. */
function compass(g: CanvasRenderingContext2D, x: number, y: number, r: number, north: string): void {
  g.save()
  g.translate(x, y)
  g.lineWidth = r * 0.04
  g.strokeStyle = INK
  g.beginPath()
  g.arc(0, 0, r * 0.62, 0, Math.PI * 2)
  g.stroke()
  for (const [turns, long] of [
    [1, 0.6],
    [3, 0.6],
    [5, 0.6],
    [7, 0.6],
    [0, 1],
    [2, 1],
    [4, 1],
    [6, 1],
  ] as const) {
    // prettier-ignore
    g.save()
    g.rotate((turns * Math.PI) / 4)
    for (const side of [-1, 1]) {
      g.fillStyle = side < 0 ? '#fff3d6' : turns === 0 ? '#d9574a' : INK
      g.beginPath()
      g.moveTo(0, -r * long)
      g.lineTo(side * r * 0.15, -r * 0.15)
      g.lineTo(0, 0)
      g.closePath()
      g.fill()
      g.stroke()
    }
    g.restore()
  }
  g.fillStyle = INK
  g.font = `800 ${r * 0.42}px Nunito`
  g.textAlign = 'center'
  g.fillText(north, 0, -r * 1.12)
  g.restore()
}

function boat(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  g.save()
  g.translate(x, y)
  g.scale(s, s)
  g.lineWidth = 0.1
  g.strokeStyle = INK
  g.lineJoin = g.lineCap = 'round'
  g.fillStyle = '#b5713f'
  g.beginPath()
  g.moveTo(-1.2, 0)
  g.lineTo(1.3, 0)
  g.quadraticCurveTo(1, 0.7, 0.4, 0.7)
  g.lineTo(-0.7, 0.7)
  g.closePath()
  g.fill()
  g.stroke()
  g.fillStyle = '#fff6df'
  for (const [a, b] of [
    [0.1, 1.1],
    [-0.05, -0.9],
  ] as const) {
    // prettier-ignore
    g.beginPath()
    g.moveTo(a, -0.15)
    g.lineTo(a, b > 0 ? -1.9 : -1.6)
    g.lineTo(b, -0.15)
    g.closePath()
    g.fill()
    g.stroke()
  }
  g.beginPath()
  for (const [from, y0] of [
    [-1.8, 1],
    [-0.6, 1.3],
  ] as const) {
    // prettier-ignore
    g.moveTo(from, y0)
    g.quadraticCurveTo(from + 0.4, y0 - 0.3, from + 0.8, y0)
    g.quadraticCurveTo(from + 1.2, y0 + 0.3, from + 1.6, y0)
  }
  g.stroke()
  g.restore()
}

export function paintChart(
  canvas: HTMLCanvasElement,
  of: { picture: HTMLCanvasElement; land: Land; marks: readonly ChartMark[]; name: string; title: string; north: string },
): void {
  const g = canvas.getContext('2d')
  if (!g) return
  const { width: w, height: h } = canvas
  const { picture, land } = of
  g.save()
  // the open sea goes on to the edge of the sheet
  g.drawImage(picture, 0, 0, 1, 1, 0, 0, w, h)
  const at = onChart(land, w, h, h * 0.07)
  g.imageSmoothingQuality = 'high'
  g.drawImage(picture, at.x, at.y, land.w * at.k, land.d * at.k)
  // squares to find a place by
  g.strokeStyle = 'rgba(90,67,48,.2)'
  g.lineWidth = Math.max(1, h * 0.0022)
  g.beginPath()
  const step = h / 6
  for (let x = (w / 2) % step; x < w; x += step) (g.moveTo(x, 0), g.lineTo(x, h))
  for (let y = 0; y < h; y += step) (g.moveTo(0, y), g.lineTo(w, y))
  g.stroke()
  // old paper: warm all over, browner at the edges
  g.fillStyle = 'rgba(255,240,205,.24)'
  g.fillRect(0, 0, w, h)
  g.globalCompositeOperation = 'multiply'
  g.fillStyle = '#fff0cc'
  g.fillRect(0, 0, w, h)
  const age = g.createRadialGradient(w / 2, h / 2, h * 0.45, w / 2, h / 2, w * 0.62)
  age.addColorStop(0, 'rgba(255,255,255,1)')
  age.addColorStop(1, '#d9b981')
  g.fillStyle = age
  g.fillRect(0, 0, w, h)
  g.globalCompositeOperation = 'source-over'
  for (const m of of.marks) house(g, at.x + (m.x - land.x) * at.k, at.y + (m.z - land.z) * at.k, h * (m.flag ? 0.026 : 0.02), m)
  compass(g, h * 0.24, h * 0.76, h * 0.15, of.north)
  boat(g, w - h * 0.24, h * 0.7, h * 0.055)
  // the island's name on a ribbon
  g.font = `800 ${h * 0.062}px Nunito`
  const wide = Math.min(w * 0.42, Math.max(h * 0.42, g.measureText(of.name).width + h * 0.12))
  g.fillStyle = '#fff3d6'
  g.strokeStyle = INK
  g.lineWidth = h * 0.007
  g.beginPath()
  g.roundRect(h * 0.07, h * 0.07, wide, h * 0.17, h * 0.03)
  g.fill()
  g.stroke()
  g.fillStyle = INK
  g.textAlign = 'center'
  g.fillText(of.name, h * 0.07 + wide / 2, h * 0.147, wide - h * 0.05)
  g.font = `700 ${h * 0.036}px Nunito`
  g.fillStyle = '#a8503f'
  g.fillText(of.title, h * 0.07 + wide / 2, h * 0.206, wide - h * 0.05)
  g.strokeStyle = INK
  g.lineWidth = h * 0.012
  g.strokeRect(h * 0.02, h * 0.02, w - h * 0.04, h * 0.96)
  g.restore()
}
