/** The marker: an arrow at the shop's door (and over Капа leading the way home), and one at the screen's edge when it is out of sight. */
import { signal, type Entity, type PluginApi, type ReadonlySignal, type Services } from '@sdk'
import type { OnboardingConfig } from './config'
import { edgeArrow, onScreen, overDoor, type EdgeArrow } from './edge'
import type { Stage } from './state'

interface Deps {
  stage: ReadonlySignal<Stage>
  scenes: () => Services['scenes:play']
  stall: () => Entity | undefined
  actor: (role: 'kapa' | 'osya') => Entity | undefined
  /** Капа walks ahead and the player follows. */
  leading: () => boolean
}

export function setupMarker(api: PluginApi, cfg: OnboardingConfig, { stage, scenes, stall, actor, leading }: Deps) {
  const T = api.render.three
  const cam = api.render.camera
  const marker = api.render.add(new T.Group())
  marker.name = 'onboarding:marker'
  marker.visible = false
  const markerMat = api.render.stylize(new T.MeshBasicMaterial({ color: cfg.markerColor }))
  const whiteMat = api.render.stylize(new T.MeshBasicMaterial({ color: '#ffffff' }))
  const arrowHead = new T.Mesh(new T.ConeGeometry(0.42, 0.6, 24).rotateX(Math.PI), markerMat)
  const arrowShaft = new T.Mesh(new T.CylinderGeometry(0.17, 0.17, 0.55, 16), markerMat)
  arrowShaft.position.y = 0.55
  const dot = new T.Mesh(new T.SphereGeometry(0.11, 12, 8), whiteMat)
  dot.position.set(0, 0.1, 0.3)
  marker.add(arrowHead, arrowShaft)
  arrowHead.add(dot)
  let markerTime = 0
  const ndc = new T.Vector3()
  const label = new T.Vector3()
  /** The arrow at the edge of the screen (moved by hand: no re-render per frame). */
  let edge: HTMLElement | null = null
  let shopLabel: HTMLElement | null = null
  const shopHint = signal(false)
  const arrow: EdgeArrow = { left: 0, top: 0, angle: 0 }

  api.systems.add({
    id: 'marker',
    phase: 'render',
    run: ({ dt }) => {
      // at the shop's door, or over Капа leading the way home
      const toShop = stage.value === 'shop' && !scenes().current.value && !api.interiors.changing && !cam.shotWeight
      const s = toShop ? stall() : leading() ? actor('kapa') : undefined
      const hinted = toShop && !!s && api.interiors.current === null
      if (shopHint.value !== hinted) shopHint.value = hinted
      const on = !!s && api.interiors.current === null
      marker.visible = on
      if (!on || !s?.transform) {
        if (edge) edge.style.opacity = '0'
        if (shopLabel) shopLabel.style.opacity = '0'
        return
      }
      markerTime += dt
      marker.scale.setScalar(toShop ? 1 : cfg.leadScale)
      const lift = api.render.ground.lift(s.transform.x, s.transform.z)
      if (toShop) overDoor(s, cfg.markerDoor, marker.position)
      else marker.position.set(s.transform.x, s.transform.y + cfg.leadHeight, s.transform.z)
      marker.position.y += lift + Math.sin(markerTime * 2.4) * cfg.markerBob
      marker.rotation.y = markerTime * 1.6
      // off screen: an arrow at the edge points the way
      if (!edge) return
      ndc.copy(marker.position).project(cam.camera)
      const inside = onScreen(ndc.x, ndc.y)
      edge.style.opacity = inside ? '0' : '1'
      if (shopLabel) {
        shopLabel.style.opacity = toShop ? '1' : '0'
        label.copy(marker.position)
        label.y += cfg.markerDoor.label
        label.project(cam.camera)
        shopLabel.style.left = `clamp(102px, ${(label.x * 0.5 + 0.5) * 100}%, calc(100% - 102px))`
        shopLabel.style.top = `clamp(130px, ${(-label.y * 0.5 + 0.5) * 100}%, calc(100% - 100px))`
      }
      if (inside) return
      edgeArrow(ndc.x, ndc.y, arrow)
      edge.style.left = `${arrow.left}%`
      edge.style.top = `${arrow.top}%`
      edge.style.transform = `translate(-50%, -50%) rotate(${arrow.angle}rad)`
    },
  })
  return {
    group: marker,
    ndc,
    shopHint,
    setEdge: (el: HTMLElement | null) => void (edge = el),
    setLabel: (el: HTMLElement | null) => void (shopLabel = el),
  }
}
