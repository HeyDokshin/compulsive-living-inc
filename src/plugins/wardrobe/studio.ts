/**
 * The atelier's studio: a room of its own where a new character is made — a round podium on a soft
 * floor before a curved backdrop that fades from blush pink to cream, a few hanging lanterns. The
 * floor is invisible blocks (to stand on), the rest is drawn here. The camera looks from `YAW`.
 */
import type { PluginApi } from '@sdk'

export const STUDIO = 'wardrobe:studio'
/** The direction the camera looks at the podium from (degrees, like the camera's yaw). */
export const STUDIO_YAW = 30
const FLOOR = 8
const R = 3

export interface Studio {
  readonly inside: boolean
  /** It is night outside: no evening is to be seen by. */
  readonly dark: boolean
  /** Where one stands on the podium. */
  spot(): { x: number; y: number; z: number }
}

export interface StudioLook {
  backdropTop: string
  backdropBottom: string
  floor: string
  podium: string
  rim: string
  evening: string
  eveningLight: number
  lantern: string
  dusk: number
}

/** `evening`: the light of an evening is asked for. */
export function setupStudio(api: PluginApi, colors: StudioLook, evening: () => boolean): Studio {
  const T = api.render.three
  api.interiors.define(STUDIO, { name: 'Ателье', icon: '✂️', echo: 0.2 })
  const inside = () => api.interiors.current === STUDIO
  const center = () => {
    const a = api.interiors.area(STUDIO)
    return { x: a.x + Math.floor(a.w / 2), z: a.z + Math.floor(a.d / 2) }
  }

  const group = api.render.add(new T.Group(), { cull: true })
  group.name = 'studio'
  group.visible = false
  const lambert = (color: string, opts: { vertexColors?: boolean; side?: InstanceType<typeof T.MeshLambertMaterial>['side'] } = {}) =>
    api.render.stylize(new T.MeshLambertMaterial({ color, vertexColors: opts.vertexColors ?? false, side: opts.side ?? T.FrontSide }))

  // the backdrop: half a cylinder behind the podium (away from the camera), sweeping into the floor
  const yaw = (STUDIO_YAW * Math.PI) / 180
  const backGeo = new T.CylinderGeometry(7, 7, 7, 40, 8, true, 0, Math.PI * 1.3)
  const top = new T.Color(colors.backdropTop)
  const bottom = new T.Color(colors.backdropBottom)
  const pos = backGeo.getAttribute('position')
  const col = new Float32Array(pos.count * 3)
  const c = new T.Color()
  for (let i = 0; i < pos.count; i++) {
    // cream at the floor, blush already at head height (the close-up shows the lower few blocks)
    const t = Math.min(1, Math.max(0, (pos.getY(i) + 3.5) / 3.2))
    c.copy(bottom).lerp(top, t)
    col.set([c.r, c.g, c.b], i * 3)
  }
  backGeo.setAttribute('color', new T.BufferAttribute(col, 3))
  const backMat = api.render.stylize(new T.MeshBasicMaterial({ color: '#ffffff', vertexColors: true, side: T.BackSide }))
  const back = new T.Mesh(backGeo, backMat)
  back.position.y = 3.4
  // the open side of the arc faces the camera
  back.rotation.y = yaw + Math.PI - Math.PI * 0.65 // the arc's middle (0.65π) turned to straight behind
  group.add(back)

  // (in rings a block wide: it bends with the world as the backdrop's foot does, and no dark shows between them)
  const floor = new T.Mesh(new T.RingGeometry(0.01, 18, 48, 18).rotateX(-Math.PI / 2), lambert(colors.floor))
  floor.position.y = -0.01
  floor.receiveShadow = true
  group.add(floor)

  const podium = new T.Mesh(new T.CylinderGeometry(1.05, 1.12, 0.22, 40), lambert(colors.podium))
  podium.position.y = -0.11
  podium.receiveShadow = true
  podium.castShadow = true
  group.add(podium)
  const rim = new T.Mesh(new T.TorusGeometry(1.07, 0.045, 8, 48).rotateX(Math.PI / 2), lambert(colors.rim))
  rim.position.y = 0.0
  group.add(rim)

  // soft studio light from the front and above (only while the studio is shown)
  const sky = new T.HemisphereLight('#fff6ee', '#f2d9cc', 1.1)
  const key = new T.DirectionalLight('#fff2e0', 0.9)
  key.position.set(Math.sin(yaw) * 4 + Math.cos(yaw) * 2, 6, Math.cos(yaw) * 4 - Math.sin(yaw) * 2)
  group.add(sky, key, key.target)

  // paper lanterns on strings, up and to the sides
  const lanternMat = api.render.stylize(new T.MeshBasicMaterial({ color: '#fff1c8' }))
  const stringMat = api.render.stylize(new T.MeshBasicMaterial({ color: '#c9a88a' }))
  const lanterns: Array<InstanceType<typeof T.Group>> = []
  for (const [i, side] of [-2.6, -1.4, 1.5, 2.7].entries()) {
    const g = new T.Group()
    const l = new T.Mesh(new T.SphereGeometry(0.2, 16, 12), lanternMat)
    l.scale.y = 1.2
    const s = new T.Mesh(new T.CylinderGeometry(0.008, 0.008, 2, 4), stringMat)
    s.position.y = 1.15
    g.add(l, s)
    // across the backdrop (perpendicular to the view), a little behind the podium
    g.position.set(Math.cos(yaw) * side - Math.sin(yaw) * 1.6, 2.5 + (i % 2) * 0.35, -Math.sin(yaw) * side - Math.cos(yaw) * 1.6)
    group.add(g)
    lanterns.push(g)
  }
  // an evening: less light, all of it in one colour, and the lanterns lit
  const DAY = { sky: sky.intensity, key: key.intensity, lantern: lanternMat.color.clone() }
  const white = new T.Color('#ffffff')
  const dusk = new T.Color(colors.evening)
  const lit = new T.Color(colors.lantern)
  let late = 0
  let dark = false
  const light = (dt: number) => {
    const to = evening() ? 1 : 0
    if (late === to) return
    late += Math.max(-dt / colors.dusk, Math.min(dt / colors.dusk, to - late))
    const left = 1 + (colors.eveningLight - 1) * late
    sky.intensity = DAY.sky * left
    key.intensity = DAY.key * left
    backMat.color.copy(white).lerp(dusk, late)
    lanternMat.color.copy(DAY.lantern).lerp(lit, late)
  }
  // (after the light of a room is set: the engine's 1000, a room's own 1050)
  api.hooks.tap(
    'light:adjust',
    (st) => {
      const outside = !inside()
      dark = outside && st.isNight
      if (!late || dark) return st
      if (outside) st.background.lerp(dusk, late)
      const left = 1 + (colors.eveningLight - 1) * late
      st.sky.lerp(dusk, late)
      st.ground.lerp(dusk, late)
      st.ambient *= left
      st.sunIntensity *= left
      return st
    },
    { priority: 1100 },
  )
  let time = 0
  api.systems.add({
    id: 'studio',
    phase: 'render',
    run: ({ dt }) => {
      light(dt)
      if (!group.visible) return
      time += dt
      lanterns.forEach((g, i) => (g.rotation.z = Math.sin(time * 0.8 + i * 1.7) * 0.05))
    },
  })

  const build = () => {
    const o = center()
    for (let z = o.z - R; z <= o.z + R; z++) for (let x = o.x - R; x <= o.x + R; x++) api.world.setBlock(x, FLOOR, z, 'wardrobe:floor')
    group.position.set(o.x + 0.5, FLOOR + 1, o.z + 0.5)
    group.visible = true
  }
  api.events.on('interior:changed', ({ id }) => {
    if (id === STUDIO) build()
    else group.visible = false
  })
  api.events.on('session:started', () => {
    if (inside()) build()
    else group.visible = false
  })

  return {
    get inside() {
      return inside()
    },
    get dark() {
      return dark
    },
    spot: () => {
      const o = center()
      return { x: o.x + 0.5, y: FLOOR + 1, z: o.z + 0.5 }
    },
  }
}
