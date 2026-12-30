/** The night's own pictures: a camera that goes from one to the next and follows what it is of. */
import type { CameraShot, PluginApi } from '@sdk'
import type { NightCfg, ShotName } from './nightConfig'

export interface Point {
  x: number
  y: number
  z: number
}

const RAD = 180 / Math.PI

export function setupFilm(api: PluginApi, cfg: Pick<NightCfg, 'shots' | 'plain' | 'low' | 'aspect'>) {
  let take: CameraShot | null = null
  let name: ShotName = 'crowd'
  /** Where it looks now (false: as before), and round what way the picture is turned (degrees; 0: from the south). */
  let subject: (out: Point) => boolean = () => false
  let round = 0
  let cut = false
  const at: Point = { x: 0, y: 0, z: 0 }
  const show = (what: ShotName, of: (out: Point) => boolean, turned: number, now: boolean) => {
    name = what
    subject = of
    round = turned
    cut = now || !take
    // it begins as the view is now (over a close-up, too: that one goes from under it)
    const before = take
    take = api.render.camera.shot(0.01, { clip: 14 })
    api.services.find('cutscene:talk')?.end()
    before?.end(0.01)
  }
  api.systems.add({
    id: 'film',
    phase: 'frame',
    run: ({ dt }) => {
      if (!take) return
      const { shots, plain, low, aspect } = cfg
      const s = shots[name]
      const bare = !api.render.weather.drawsMist
      const wide = typeof window === 'undefined' ? aspect : window.innerWidth / Math.max(1, window.innerHeight)
      const zoom = s.zoom * (bare ? plain.zoom : 1) * Math.min(1, wide / aspect)
      const flat = typeof window !== 'undefined' && window.innerHeight <= low.under
      if (subject(at)) at.y += s.up - (flat ? (api.engineConfig.camera.viewSize / 2 / zoom) * low.raise : 0)
      else if (cut) return
      const k = cut ? 1 : 1 - Math.exp(-s.ease * dt)
      cut = false
      take.target.x += (at.x - take.target.x) * k
      take.target.y += (at.y - take.target.y) * k
      take.target.z += (at.z - take.target.z) * k
      take.yaw += (((((s.yaw + round - take.yaw) % 360) + 540) % 360) - 180) * k
      take.pitch += (s.pitch + (bare ? plain.pitch : 0) - take.pitch) * k
      take.zoom *= Math.pow(zoom / take.zoom, k)
    },
  })
  return {
    /** A picture of something that stands still, or moves (`of` fills in where it is, every frame). `now`: a cut, no flight. */
    show: (what: ShotName, of: Point | ((out: Point) => boolean), { turned = 0, now = false } = {}) =>
      show(what, typeof of === 'function' ? of : (out) => !!Object.assign(out, of), turned, now),
    /** The camera is the player's again. */
    end: (seconds: number) => {
      take?.end(seconds)
      take = null
    },
  }
}

/** The way a boat goes, as a turn for its picture: from behind it. */
export const astern = (from: { x: number; z: number }, to: { x: number; z: number }) => Math.atan2(from.x - to.x, from.z - to.z) * RAD
