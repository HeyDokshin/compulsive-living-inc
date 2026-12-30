/** The light of the lighthouse. */
import type { PluginApi } from '@sdk'
import type { Cell } from './defs'

/** Of the plugin's settings: how fast the beams turn, how long and bright they are and of what light, how high the lamp is. */
interface Beam {
  beamSpeed: number
  beamLength: number
  beamOpacity: number
  beamColor: string
  beamWarm: string
  beamDip: number
  lampHeight: number
}

/** What a scene may ask of the light. */
export interface BeamLight {
  /** Out, whatever the hour; or (false) as the evening has it. */
  out(on: boolean): void
  /** Turned to a place on the water, dipped towards it and held there; `null`: going round again. */
  hold(at: { x: number; z: number } | null): void
}

/** How fast the light comes and goes, and how fast a beam that is to be held comes round (shares a second). */
const FADE = 1.5
const TURN = 1.6

/**
 * Two beams turning over the sea from the lamp at night, and the lamp's glow; nothing until it's lit. `warm`: of a
 * warmer light, as it is after the night of the lighthouse.
 */
export function lightBeam(api: PluginApi, cfg: Beam, where: () => Cell | null, night: () => boolean, warm: () => boolean): BeamLight {
  const THREE = api.render.three
  let group: InstanceType<typeof THREE.Group> | null = null
  const mats: Array<InstanceType<typeof THREE.MeshBasicMaterial>> = []
  let fade = 0
  let angle = 0
  let dip = 0
  let shown = ''
  let out = false
  let held: { x: number; z: number } | null = null
  const build = () => {
    group = new THREE.Group()
    group.name = 'lighthouse:light'
    const beam = (rot: number) => {
      const geo = new THREE.ConeGeometry(2.4, cfg.beamLength, 24, 1, true)
      geo.translate(0, -cfg.beamLength / 2, 0)
      geo.rotateZ(Math.PI / 2 + rot)
      // brightest at the lamp, gone at the far end (additive: darker is fainter)
      const pos = geo.getAttribute('position')
      const col = new Float32Array(pos.count * 3)
      for (let i = 0; i < pos.count; i++) {
        const k = (1 - Math.min(1, Math.hypot(pos.getX(i), pos.getY(i), pos.getZ(i)) / cfg.beamLength)) ** 1.6
        col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
      const mat = api.render.stylize(
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      )
      mats.push(mat)
      group!.add(new THREE.Mesh(geo, mat))
    }
    beam(0)
    beam(Math.PI)
    const lampMat = api.render.stylize(new THREE.MeshBasicMaterial({ color: '#fff6c8', transparent: true, opacity: 0 }))
    lampMat.toneMapped = false
    mats.push(lampMat)
    group.add(new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), lampMat))
    api.render.add(group)
  }
  /** Round it goes; or the nearer of the two beams comes to the place it is held over. */
  const turn = (c: Cell, dt: number) => {
    let want = 0
    if (held) {
      const to = Math.atan2(c.z + 0.5 - held.z, held.x - c.x - 0.5)
      const off = to - angle
      const left = off - Math.PI * Math.round(off / Math.PI)
      const k = Math.min(1, dt * TURN)
      angle += left * k
      want = Math.cos(off) < 0 ? cfg.beamDip : -cfg.beamDip
    } else angle += dt * cfg.beamSpeed
    angle %= Math.PI * 2
    dip += (want - dip) * Math.min(1, dt * TURN)
  }
  api.systems.add({
    id: 'light',
    phase: 'render',
    outdoors: true,
    run: ({ dt }) => {
      const c = where()
      const want = c && !out && night() ? 1 : 0
      fade += (want - fade) * Math.min(1, dt * FADE)
      if (!c || fade < 0.005) {
        if (group) group.visible = false
        return
      }
      if (!group) build()
      group!.visible = true
      group!.position.set(c.x + 0.5, c.y + cfg.lampHeight, c.z + 0.5)
      turn(c, dt)
      group!.rotation.y = angle
      group!.rotation.z = dip
      const lamp = mats.length - 1
      const color = warm() ? cfg.beamWarm : cfg.beamColor
      if (color !== shown) for (let i = 0; i < lamp; i++) mats[i]!.color.set(color)
      shown = color
      for (let i = 0; i < lamp; i++) mats[i]!.opacity = fade * cfg.beamOpacity
      mats[lamp]!.opacity = fade
    },
  })
  return { out: (on) => void (out = on), hold: (at) => void (held = at) }
}
