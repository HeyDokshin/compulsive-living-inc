/** The light of the lighthouse. */
import type { PluginApi } from '@sdk'
import type { Cell } from './defs'

/** Of the plugin's settings: how fast the beams turn, how long and bright they are, how high the lamp is. */
interface Beam {
  beamSpeed: number
  beamLength: number
  beamOpacity: number
  lampHeight: number
}

/** Two beams turning over the sea from the lamp at night, and the lamp's glow; nothing until it's lit. */
export function lightBeam(api: PluginApi, cfg: Beam, where: () => Cell | null, night: () => boolean): void {
  const THREE = api.render.three
  let group: InstanceType<typeof THREE.Group> | null = null
  const mats: Array<InstanceType<typeof THREE.MeshBasicMaterial>> = []
  let fade = 0
  let angle = 0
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
          color: '#fff2c0',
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
  api.systems.add({
    id: 'light',
    phase: 'render',
    outdoors: true,
    run: ({ dt }) => {
      const c = where()
      const want = c && night() ? 1 : 0
      fade += (want - fade) * Math.min(1, dt * 1.5)
      if (!c || fade < 0.005) {
        if (group) group.visible = false
        return
      }
      if (!group) build()
      group!.visible = true
      group!.position.set(c.x + 0.5, c.y + cfg.lampHeight, c.z + 0.5)
      angle = (angle + dt * cfg.beamSpeed) % (Math.PI * 2)
      group!.rotation.y = angle
      for (let i = 0; i < mats.length; i++) mats[i]!.opacity = i === mats.length - 1 ? fade : fade * cfg.beamOpacity
    },
  })
}
