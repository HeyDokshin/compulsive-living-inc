/**
 * Rooms kit: the look of interiors, shared by every room (your house, the museum…). A room owner
 * still builds its voxels — invisible blocks to walk on and into — and asks the kit for the shell
 * drawn over them: papered walls with wainscot, baseboards and cornices, floors of real materials
 * that darken towards the walls, windows with the sky of the hour behind them (stars at night, rain
 * running down the glass), curtains, sills, light falling through the windows with dust drifting in
 * it, wall lamps that glow in the evening, a door with its frame and a mat. Walls between the room and
 * the camera stay low, like a dollhouse, and follow the camera round; clicks pass through what they
 * no longer show.
 */
import { definePlugin } from '@sdk'
import { Config } from './config'
import { DressingSchema, type DressingDef } from './dressing'
import { drawDressing, type Dressing } from './drawDressing'
import { maker } from './make'
import { canvasTextures } from './pictures'
import { dayBlend, facesCamera, OUT } from './shell'
import { drawTent } from './tent'
import { clothHeight, tentIn } from './tentShape'
import type { Drawn, DrawnRoom, Now, RoomsKit, ShellSpec } from './types'
import { drawWalls } from './walls'
import { lightDirection } from './windowLight'

export type { RoomBox } from './shell'
export type { DressingDef } from './dressing'
export type { BuiltIn, Flight, RoomDressing, RoomsKit, Shell, ShellLook, ShellSpec, StairLook, Surface, TentForm, Well } from './types'

declare module '@sdk' {
  interface Services {
    'rooms:kit': RoomsKit
  }
  interface Registries {
    'rooms:dressing': DressingDef
  }
}

/** How a piece of furniture is drawn, whichever it is. */
const FURNITURE = { shape: 'voxel', size: [1, 1, 1] as [number, number, number], color: '#ffffff', anchor: 'bottom', instanced: true } as const

/** A room drawn now. */
interface Live {
  spec: ShellSpec
  lights: boolean
  drawn: Drawn
  dressing: Dressing | null
}

export default definePlugin({
  id: 'rooms',
  version: '0.1.0',
  description: 'Интерьеры: стены, полы, окна, двери, свет и пыль в лучах — общий вид всех помещений',
  optionalDependsOn: ['weather'],

  setup(api) {
    const cfg = api.config.define(Config)
    const T = api.render.three
    const tex = canvasTextures(T)
    api.onDispose(() => Object.values(tex).forEach((t) => t.dispose()))
    const live = new Set<Live>()
    const tmpA = new T.Color()
    const tmpB = new T.Color()
    const tint = new T.Color()
    const now: Now = {
      time: 0,
      yaw: 0,
      sky: new T.Color(),
      light: new T.Color(),
      grey: 1,
      night: 0,
      rain: 0,
      wind: 0,
      sun: { dir: [0, 1, 0], high: 0 },
    }

    const dressing = api.createRegistry<DressingDef>('rooms:dressing', DressingSchema)
    const kit: RoomsKit = {
      rehearse: (spec, furniture) => {
        const root = new T.Group()
        const make = maker(api, cfg)
        const room: DrawnRoom = { api, cfg, T, tex, spec, root, make, add: (o) => (root.add(o), o), remove: (o) => void o.removeFromParent() }
        const drawn = spec.tent ? drawTent(room, spec.tent) : drawWalls(room)
        const things = drawDressing(room, dressing.all())
        drawn.update(now, 0, true)
        const models = furniture.map((f) => ({ ...FURNITURE, ...f }))
        void api.render.rehearse(root, models).then(() => (things?.dispose(), make.dispose()))
      },
      underCloth: (box, x0, x1) => {
        const { x } = tentIn(box)
        return clothHeight(cfg.tent, Math.max(Math.abs(x0 - x), Math.abs(x1 - x)))
      },
      build: (spec) => {
        const root = api.render.add(new T.Group(), { cull: true })
        root.name = 'room-shell'
        const room: DrawnRoom = {
          api,
          cfg,
          T,
          tex,
          spec,
          root,
          make: maker(api, cfg),
          add: (o) => api.render.add(o, { cull: true }),
          remove: (o) => api.render.remove(o),
        }
        const l: Live = { spec, lights: true, drawn: spec.tent ? drawTent(room, spec.tent) : drawWalls(room), dressing: drawDressing(room, dressing.all()) }
        live.add(l)
        return {
          setLights: (on) => void (l.lights = on),
          setCurtains: (closed) => l.drawn.setCurtains(closed),
          dress: (level) => l.dressing?.dress(level),
          low: (side) => facesCamera(OUT[side], now.yaw),
          dispose: () => {
            live.delete(l)
            l.dressing?.dispose()
            api.render.remove(root)
            root.clear()
            room.make.dispose()
          },
        }
      },
    }
    api.services.provide('rooms:kit', kit)

    // a room's own air, and warm evenings when its lights are on
    api.hooks.tap(
      'light:adjust',
      (st) => {
        if (!api.interiors.current) return st
        for (const l of live) {
          const { night, underground, mood = l.spec.tent && cfg.tent.air } = l.spec
          if (mood) {
            tint.set(mood.color)
            st.sky.lerp(tint, mood.tint)
            st.ground.lerp(tint, mood.tint)
            st.ambient *= mood.ambient ?? 1
            st.sunIntensity *= mood.sun ?? 1
          }
          if (underground) {
            st.sky.set(cfg.under.sky)
            st.ground.set(cfg.under.ground)
            st.ambient = cfg.under.ambient
            st.sunIntensity *= cfg.under.sun
            continue
          }
          if (!l.lights) continue
          tint.set(cfg.lamp)
          const warmth = (night?.warm ?? cfg.nightWarm) * now.night
          st.sky.lerp(tint, warmth)
          st.ground.lerp(tint, warmth * 0.6)
          st.ambient *= 1 + ((night?.ambient ?? cfg.nightAmbient) - 1) * now.night
        }
        return st
      },
      { priority: 1050 },
    )

    api.systems.add({
      id: 'interiors',
      phase: 'render',
      run: ({ dt }) => {
        if (!live.size) return
        now.time += dt
        // the hour of light outside (the sun rises and sets when the weather says): sky color, how much light comes in, night
        const keys = cfg.sky
        if (keys.length) {
          const { i, j, k } = dayBlend(keys, api.time.sunHour)
          const a = keys[i]!
          const b = keys[j]!
          now.sky.copy(tmpA.set(a.color)).lerp(tmpB.set(b.color), k)
          const amount = a.light + (b.light - a.light) * k
          now.night = Math.max(0, Math.min(1, (0.45 - amount) / 0.3))
          now.light.set(cfg.sunlight).lerp(tmpA.set(cfg.moonlight), now.night).multiplyScalar(amount)
        }
        const w = api.services.find('weather:forecast')?.current()
        const wet = w && w.precipitation === 'rain' ? Math.min(1, 0.5 + w.intensity * 0.5) : 0
        now.rain += (wet - now.rain) * Math.min(1, dt * 0.8)
        now.grey = w ? 1 - Math.min(0.6, (1 - w.light.sun) * 0.7) : 1
        now.wind = api.render.weather.gust(0, 0)
        tex.rain.offset.y = (tex.rain.offset.y + dt * 0.35) % 1
        // the walls towards the camera are low: in a close-up, towards where that looks from
        const cam = api.render.camera
        now.yaw = cam.shotWeight > 0 ? cam.viewYaw : cam.targetYaw
        now.sun.high = lightDirection(api.time.sunHour, cfg.sun.noon, cfg.sun.azimuth, now.sun.dir)
        for (const l of live) {
          l.drawn.update(now, Math.min(0.1, dt), l.lights)
          l.dressing?.update(now, l.lights)
        }
      },
    })
  },
})
