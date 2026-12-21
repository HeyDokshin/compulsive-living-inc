/** What the shovel is about to do with a cell, drawn over the land: the coming hole, the land put on or taken off; red where nothing can be done. */
import type { PluginApi } from '@sdk'

export interface PreviewLook {
  put: string
  take: string
  no: string
  opacity: number
  rim: number
}

export type PreviewShape = {
  x: number
  z: number
  /** The land's top, and how much of it is drawn from there up (a hole: 0). */ y: number
  h: number
  as: 'put' | 'take' | 'no'
}

/** A rounded square, like the player's marker. */
const HALF = 0.47
const ROUND = 0.2
/** Kept clear of the land it lies on (blocks). */
const LIFT = 0.04
/** Land about to be taken is drawn this much wider than its cell, and at its foot, where the bank spreads. */
const WIDE = 1.06
const WIDE_FOOT = 1.5

export function createPreview(api: PluginApi, look: PreviewLook) {
  const T = api.render.three
  const square = (r: number, c: number) => {
    const s = new T.Shape()
    s.moveTo(-r + c, -r)
    s.lineTo(r - c, -r).quadraticCurveTo(r, -r, r, -r + c)
    s.lineTo(r, r - c).quadraticCurveTo(r, r, r - c, r)
    s.lineTo(-r + c, r).quadraticCurveTo(-r, r, -r, r - c)
    s.lineTo(-r, -r + c).quadraticCurveTo(-r, -r, -r + c, -r)
    return s
  }
  const bodyGeo = new T.ExtrudeGeometry(square(HALF, ROUND), { depth: 1, bevelEnabled: false }).rotateX(-Math.PI / 2)
  // its sides lean out like the bank they cover
  const bankGeo = bodyGeo.clone()
  const at = bankGeo.getAttribute('position')
  for (let i = 0; i < at.count; i++) if (at.getY(i) < 0.5) at.setXYZ(i, at.getX(i) * WIDE_FOOT, 0, at.getZ(i) * WIDE_FOOT)
  const ring = square(HALF, ROUND)
  ring.holes.push(square(HALF - look.rim, ROUND - look.rim / 2))
  const rimGeo = new T.ShapeGeometry(ring).rotateX(-Math.PI / 2)
  const bodyMat = api.render.stylize(new T.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }))
  const rimMat = api.render.stylize(new T.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }))
  const group = api.render.add(new T.Group())
  const body = new T.Mesh(bodyGeo, bodyMat)
  const top = new T.Mesh(rimGeo, rimMat)
  const foot = new T.Mesh(rimGeo, rimMat)
  for (const m of [body, top, foot]) m.renderOrder = 4
  group.add(body, top, foot)
  group.visible = false
  return {
    hide(): void {
      group.visible = false
    },
    show({ x, z, y, h, as }: PreviewShape): void {
      const color = look[as]
      bodyMat.color.set(color)
      rimMat.color.set(color)
      bodyMat.opacity = look.opacity
      rimMat.opacity = Math.min(1, look.opacity * 3)
      // on the swells of the ground and the snow: the highest of the drawn ground in the cell
      const lift = api.render.ground.lift
      const up = Math.max(lift(x + 0.5, z + 0.5), lift(x + 0.1, z + 0.1), lift(x + 0.9, z + 0.1), lift(x + 0.1, z + 0.9), lift(x + 0.9, z + 0.9))
      const bank = as === 'take' && h > 0
      const wide = bank ? WIDE : 1
      body.geometry = bank ? bankGeo : bodyGeo
      group.position.set(x + 0.5, y + up + LIFT, z + 0.5)
      body.scale.set(wide, Math.max(h, 0.01), wide)
      top.scale.set(wide, 1, wide)
      top.position.y = h
      foot.scale.set(bank ? wide * WIDE_FOOT : 1, 1, bank ? wide * WIDE_FOOT : 1)
      foot.visible = h > 0
      group.visible = true
    },
    dispose(): void {
      group.removeFromParent()
      bodyGeo.dispose()
      bankGeo.dispose()
      rimGeo.dispose()
      bodyMat.dispose()
      rimMat.dispose()
    },
  }
}
