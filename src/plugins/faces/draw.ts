/**
 * Drawing a face: soft 2D cartoon eyes, brows, mouth and blush on a transparent canvas, laid over
 * the round head by the engine (the face is projected onto the front). Everything is measured in
 * voxels of the head model, so the same face is drawn crisp at any resolution.
 */
import type { Expression } from './mood'

export interface FaceLayout {
  center: [number, number]
  size: [number, number]
  style: Record<string, string | number | boolean>
}

export interface FacePose {
  expr: Expression
  /** How shut the eyes are for a blink (0…1). */
  blink: number
  /** Talking, the mouth is what is said: 0 shut … 1 open (continuous), a ring for an "o". */
  speaks: boolean
  mouth: number
  round: boolean
  /** The mouth stays shut whatever the expression (they listen, or have said it). */
  quiet: boolean
  /** They look someone in the eyes: glad, they keep them open. */
  meets: boolean
  /** How far the brows are up, 0…1. */
  brow: number
  /** Where the eyes look (-1…1 across, -1…1 up). */
  lookX: number
  lookY: number
}

const SIDES = [-1, 1] as const
/** Brows that say something: [height above the eye in eye heights, tilt (+ = inner end down)]. */
const BROWS: Partial<Record<Expression, readonly [number, number]>> = {
  angry: [1.05, 0.5],
  focus: [1.08, 0.42],
  sad: [1.2, -0.4],
  worried: [1.25, -0.35],
  surprised: [1.6, 0],
  thinking: [1.3, -0.15],
}

const num = (v: unknown, d: number) => (typeof v === 'number' ? v : d)
const str = (v: unknown, d: string) => (typeof v === 'string' ? v : d)

export function drawFace(g: CanvasRenderingContext2D, W: number, H: number, f: FaceLayout, p: FacePose): void {
  g.clearRect(0, 0, W, H)
  const s = f.style
  const [cx, cy] = f.center
  const [fw, fh] = f.size
  const u = W / fw // pixels per voxel
  const X = (vx: number) => ((vx - (cx - fw / 2)) / fw) * W
  const Y = (vy: number) => (1 - (vy - (cy - fh / 2)) / fh) * H
  const eyeColor = str(s.eyeColor, '#2b1d17')
  const gap = num(s.eyeGap, 1.55)
  const eyeY = num(s.eyeY, 2.8)
  const size = num(s.eyeSize, 0.72)
  const lids = num(s.lids, 0)
  const e = p.expr
  g.lineCap = 'round'
  g.lineJoin = 'round'

  // blush first (under everything): soft rosy oval cheeks right beneath outer eyes
  const blushAmount = e === 'shy' || e === 'love' ? 0.72 : e === 'joy' || e === 'happy' || e === 'wink' ? 0.48 : 0.32
  if (s.blush !== false) {
    g.fillStyle = str(s.blush, '#f795a4')
    g.globalAlpha = blushAmount
    for (const side of SIDES) {
      g.beginPath()
      g.ellipse(X(cx + side * (gap + 0.52)), Y(eyeY - 0.85), 0.64 * u, 0.34 * u, 0, 0, Math.PI * 2)
      g.fill()
    }
    g.globalAlpha = 1
  }

  // eyes: glossy round plush bead eyes
  const rx = 0.56 * size * u
  const ry = 0.64 * size * u
  const lx = p.lookX * 0.32 * u
  const ly = -p.lookY * 0.28 * u
  for (const side of SIDES) {
    const ex = X(cx + side * gap) + lx
    const ey = Y(eyeY) + ly
    let shape: 'open' | 'arc' | 'shut' | 'heart' = 'open'
    if (p.blink > 0.88) shape = 'shut'
    else if ((e === 'happy' && !p.meets) || e === 'joy') shape = 'arc'
    else if (e === 'wink' && side === 1) shape = 'arc'
    else if (e === 'love') shape = 'heart'
    g.strokeStyle = eyeColor
    g.fillStyle = eyeColor
    g.lineWidth = Math.max(1, 0.2 * u)
    if (shape === 'arc') {
      g.beginPath()
      g.moveTo(ex - rx * 1.05, ey + ry * 0.25)
      g.quadraticCurveTo(ex, ey - ry * 1.05, ex + rx * 1.05, ey + ry * 0.25)
      g.stroke()
      continue
    }
    if (shape === 'shut') {
      g.beginPath()
      g.moveTo(ex - rx, ey + ry * 0.1)
      g.quadraticCurveTo(ex, ey + ry * 0.55, ex + rx, ey + ry * 0.1)
      g.stroke()
      continue
    }
    if (shape === 'heart') {
      g.fillStyle = str(s.heart, '#ff5a7a')
      const r = rx * 1.1
      g.beginPath()
      g.moveTo(ex, ey + r * 1.1)
      g.bezierCurveTo(ex - r * 1.6, ey - r * 0.1, ex - r * 0.8, ey - r * 1.3, ex, ey - r * 0.45)
      g.bezierCurveTo(ex + r * 0.8, ey - r * 1.3, ex + r * 1.6, ey - r * 0.1, ex, ey + r * 1.1)
      g.fill()
      continue
    }
    // open eye, maybe partly under a lid
    const big = e === 'surprised' ? 1.22 : e === 'shy' ? 0.9 : 1
    let lid = Math.max(lids, p.blink * 0.95)
    if (e === 'sleepy') lid = Math.max(lid, 0.55)
    if (e === 'thinking' && side === 1) lid = Math.max(lid, 0.3)
    g.save()
    if (lid > 0 || e === 'angry' || e === 'sad' || e === 'worried') {
      // cut the top of the eye with a lid line (slanted for angry / sad)
      const tilt = e === 'angry' ? 0.45 : e === 'sad' || e === 'worried' ? -0.35 : 0
      const top = ey - ry * big + ry * big * 2 * Math.max(lid, e === 'angry' ? 0.3 : 0.18)
      g.beginPath()
      g.moveTo(ex - rx * 2, top - side * tilt * rx * 2)
      g.lineTo(ex + rx * 2, top + side * tilt * rx * 2)
      g.lineTo(ex + rx * 2, ey + ry * 3)
      g.lineTo(ex - rx * 2, ey + ry * 3)
      g.closePath()
      g.clip()
    }
    g.beginPath()
    g.ellipse(ex, ey, rx * big, ry * big, 0, 0, Math.PI * 2)
    g.fill()
    // glassy like a plush toy's bead eyes: deep dark iris, warm amber lower crescent, crisp dual catchlights
    g.fillStyle = '#090504'
    g.globalAlpha = 0.58
    g.beginPath()
    g.ellipse(ex, ey + ry * 0.04 * big, rx * 0.62 * big, ry * 0.66 * big, 0, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#e8b692'
    g.globalAlpha = 0.24
    g.beginPath()
    g.ellipse(ex, ey + ry * 0.58 * big, rx * 0.62 * big, ry * 0.28 * big, 0, 0, Math.PI * 2)
    g.fill()
    // crisp primary + secondary white catchlights
    g.fillStyle = '#ffffff'
    g.globalAlpha = 0.96
    g.beginPath()
    g.arc(ex - rx * 0.32 * big, ey - ry * 0.36 * big, rx * 0.36 * big, 0, Math.PI * 2)
    g.fill()
    g.globalAlpha = 0.72
    g.beginPath()
    g.arc(ex + rx * 0.32 * big, ey + ry * 0.34 * big, rx * 0.17 * big, 0, Math.PI * 2)
    g.fill()
    g.globalAlpha = 1
    g.restore()
    if (lid > 0.05 && e !== 'angry') {
      // the lid's edge
      const top = ey - ry * big + ry * big * 2 * lid
      g.beginPath()
      g.moveTo(ex - rx * 1.05, top)
      g.quadraticCurveTo(ex, top - ry * 0.12, ex + rx * 1.05, top)
      g.stroke()
    }
    if (e === 'sad' && side === 1) {
      // a small tear
      g.fillStyle = str(s.tear, '#8fd3ff')
      g.beginPath()
      g.ellipse(ex + rx * 0.9, ey + ry * 1.05, rx * 0.22, rx * 0.34, 0, 0, Math.PI * 2)
      g.fill()
    }
  }

  // brows: expressive tilted brows for moods, plus soft cute rounded bean-brows at rest (like concepts 07–09)
  if (s.brows !== false && p.blink < 0.88) {
    const b = BROWS[e]
    g.strokeStyle = str(s.browColor ?? s.brows, '#5c3c2e')
    g.globalAlpha = b ? 0.86 : 0.72
    g.lineWidth = Math.max(1.2, (b ? 0.19 : 0.22) * u)
    for (const side of SIDES) {
      const bx = X(cx + side * (gap + (b ? 0 : 0.06))) + lx * 0.45
      const by = Y(eyeY) - ry * (b ? b[0] : 1.38) - (e === 'thinking' && side === 1 ? ry * 0.35 : 0) - p.brow * ry * 0.3
      if (b) {
        const half = rx * 1.02
        g.beginPath()
        g.moveTo(bx - half, by + (side === 1 ? b[1] : -b[1]) * half * 0.6)
        g.lineTo(bx + half, by + (side === 1 ? -b[1] : b[1]) * half * 0.6)
        g.stroke()
      } else {
        // soft curved plush bean brow, its inner end a little up: a kind face (down, it frowned at everyone)
        const half = rx * 0.68
        g.beginPath()
        g.moveTo(bx - half, by - side * ry * 0.09)
        g.quadraticCurveTo(bx, by - ry * 0.22, bx + half, by + side * ry * 0.09)
        g.stroke()
      }
    }
    g.globalAlpha = 1
  }

  // mouth (a beak has none, but for a small one to speak with)
  const beak = s.mouth === 'none'
  if (beak && !(p.speaks && p.mouth > 0.08)) return
  const animalMouth = s.mouth === 'animal'
  const my = Y(num(s.mouthY, 1.8))
  const mx = X(cx)
  const wide = num(s.mouthWide, 1) * u * (beak ? 0.8 : 1)
  const dark = str(s.mouthColor, '#6b2f3a')
  const tongue = str(s.tongue, '#ff8fa3')
  g.strokeStyle = dark
  g.lineWidth = Math.max(1, 0.16 * u)
  const open = p.speaks ? (p.mouth > 0.08 ? p.mouth * 2 : 0) : p.quiet ? 0 : e === 'joy' ? 2 : e === 'surprised' ? 1 : 0
  if (open > 0) {
    if (p.speaks ? p.round : e === 'surprised') {
      g.fillStyle = dark
      g.beginPath()
      g.ellipse(mx, my, (0.16 + 0.08 * open) * wide, (0.12 + 0.18 * open) * wide, 0, 0, Math.PI * 2)
      g.fill()
      return
    }
    const w = (0.32 + 0.14 * open) * wide * (e === 'joy' || e === 'happy' ? 1.2 : 1)
    const h = (0.16 + 0.17 * open) * wide
    g.fillStyle = dark
    g.beginPath()
    if (e === 'sad' || e === 'worried' || e === 'angry') {
      g.ellipse(mx, my, w * 0.8, h * 0.8, 0, 0, Math.PI * 2)
    } else {
      // a "D" smile: flat top, round bottom
      g.moveTo(mx - w, my - h * 0.35)
      g.quadraticCurveTo(mx, my - h * 0.55, mx + w, my - h * 0.35)
      g.quadraticCurveTo(mx + w * 0.9, my + h * 1.1, mx, my + h * 1.05)
      g.quadraticCurveTo(mx - w * 0.9, my + h * 1.1, mx - w, my - h * 0.35)
    }
    g.fill()
    g.save()
    g.clip()
    g.fillStyle = tongue
    g.beginPath()
    g.ellipse(mx, my + h * 0.95, w * 0.6, h * 0.55, 0, 0, Math.PI * 2)
    g.fill()
    g.restore()
    return
  }
  g.beginPath()
  switch (e) {
    case 'sad':
    case 'worried':
      g.moveTo(mx - 0.32 * wide, my + 0.12 * wide)
      g.quadraticCurveTo(mx, my - 0.18 * wide, mx + 0.32 * wide, my + 0.12 * wide)
      break
    case 'angry':
      g.moveTo(mx - 0.3 * wide, my + 0.05 * wide)
      g.lineTo(mx - 0.1 * wide, my - 0.04 * wide)
      g.lineTo(mx + 0.1 * wide, my + 0.04 * wide)
      g.lineTo(mx + 0.3 * wide, my - 0.05 * wide)
      break
    case 'shy':
      g.moveTo(mx - 0.3 * wide, my)
      g.quadraticCurveTo(mx - 0.15 * wide, my - 0.12 * wide, mx, my)
      g.quadraticCurveTo(mx + 0.15 * wide, my + 0.12 * wide, mx + 0.3 * wide, my)
      break
    case 'focus':
      // tiny determined "3" / pursed mouth while aiming or fishing
      g.moveTo(mx - 0.14 * wide, my - 0.1 * wide)
      g.quadraticCurveTo(mx + 0.12 * wide, my - 0.04 * wide, mx - 0.04 * wide, my + 0.02 * wide)
      g.quadraticCurveTo(mx + 0.14 * wide, my + 0.08 * wide, mx - 0.14 * wide, my + 0.14 * wide)
      break
    case 'thinking':
    case 'sleepy':
      g.moveTo(mx - 0.12 * wide, my + 0.02 * wide)
      g.lineTo(mx + 0.22 * wide, my - 0.02 * wide)
      break
    case 'love':
    case 'happy':
    case 'wink':
      // a cat-like ω smile
      g.moveTo(mx - 0.42 * wide, my - 0.06 * wide)
      g.quadraticCurveTo(mx - 0.21 * wide, my + 0.3 * wide, mx, my)
      g.quadraticCurveTo(mx + 0.21 * wide, my + 0.3 * wide, mx + 0.42 * wide, my - 0.06 * wide)
      break
    default:
      if (animalMouth) {
        // split philtrum + warm curved plush snout smile (fox, badger, hedgehog, otter, cat, bunny)
        g.moveTo(mx, my - 0.26 * wide)
        g.lineTo(mx, my + 0.02 * wide)
        g.moveTo(mx - 0.38 * wide, my - 0.02 * wide)
        g.quadraticCurveTo(mx - 0.19 * wide, my + 0.22 * wide, mx, my + 0.02 * wide)
        g.quadraticCurveTo(mx + 0.19 * wide, my + 0.22 * wide, mx + 0.38 * wide, my - 0.02 * wide)
      } else {
        g.moveTo(mx - 0.3 * wide, my - 0.04 * wide)
        g.quadraticCurveTo(mx, my + 0.2 * wide, mx + 0.3 * wide, my - 0.04 * wide)
      }
  }
  g.stroke()
}
