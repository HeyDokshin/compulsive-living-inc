/** The lamps on a room's walls: brass arms with shades that glow in the evening and light the room. */
import { MeshBuilder } from './geometry'
import { alongX, boxesOn } from './onWall'
import { facesCamera, SCONCE, type WallRun } from './shell'
import type { DrawnRoom, Material, Now, Obj, Three } from './types'

export interface Sconce {
  x: number
  y: number
  z: number
  run: WallRun
}

export interface Sconces {
  turn(yaw: number): void
  /** `on`: the room's lights are. */
  update(now: Now, on: boolean): void
}

export function drawSconces(room: DrawnRoom, sconces: readonly Sconce[], trimMat: Material): Sconces {
  const { api, cfg, T, tex, spec, root, make } = room
  const Y = spec.floorY
  const boxOn = boxesOn(Y)
  const tiles = cfg.tiles
  const lampMat = api.render.stylize(new T.MeshLambertMaterial({ color: '#fff4dc', emissive: '#ffcf8a', emissiveIntensity: 0 }))
  const glowMat = new T.SpriteMaterial({
    map: tex.glow,
    color: '#ffc978',
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    opacity: 0,
  })
  make.own(lampMat)
  make.own(api.render.stylize(glowMat, { nearer: cfg.glowForward }))
  // where a wall lamp's light comes from: a little way out into the room, so it doesn't glare on the wall right by it
  const lightOut = 0.45
  const lamps: Array<{ run: WallRun; obj: Obj; at: InstanceType<Three['Vector3']> }> = []
  for (const s of sconces) {
    const g = new T.Group()
    const b = new MeshBuilder(tiles)
    const ax = alongX(s.run)
    const along = ax ? s.x : s.z
    // a little brass plate, an arm out from it with a candle, and a cream shade over that
    boxOn(b, s.run, along - 0.07, along + 0.07, s.y - Y - SCONCE.below, s.y - Y + SCONCE.above, -0.02, 0.001)
    boxOn(b, s.run, along - 0.018, along + 0.018, s.y - Y - 0.05, s.y - Y - 0.014, -0.278, -0.019)
    boxOn(b, s.run, along - 0.018, along + 0.018, s.y - Y - 0.014, s.y - Y + 0.1, -0.278, -0.242)
    make.mesh(b, trimMat, g)
    const shadeGeo = new T.CylinderGeometry(0.09, 0.14, 0.2, 10)
    make.own(shadeGeo)
    const shade = new T.Mesh(shadeGeo, lampMat)
    const inward = [-s.run.out[0], -s.run.out[1]]
    shade.position.set(s.x + inward[0]! * 0.14, s.y + 0.1, s.z + inward[1]! * 0.14)
    const glow = new T.Sprite(glowMat)
    glow.scale.setScalar(1.6)
    glow.position.copy(shade.position)
    g.add(shade, glow)
    root.add(g)
    lamps.push({ run: s.run, obj: g, at: new T.Vector3(s.x + inward[0]! * lightOut, s.y, s.z + inward[1]! * lightOut) })
  }

  return {
    turn(yaw) {
      for (const l of lamps) l.obj.visible = !facesCamera(l.run.out, yaw)
    },
    update({ time, light, night }, on) {
      const strength = (light.r + light.g + light.b) / 3
      // on in the evening and at night (if the room's lights are)
      const glow = on ? (spec.underground ? 1 : Math.max(night, 1 - Math.min(1, strength * 1.6))) * cfg.lampGlow : 0
      glowMat.opacity = Math.min(1, glow) * (0.85 + 0.15 * Math.sin(time * 2.1))
      glowMat.color.set(cfg.lamp)
      lampMat.emissiveIntensity = glow
      // the lamps on the far walls light the room (the near ones are hidden with their wall)
      if (glow > 0.01 && api.render.lights.max > 0)
        for (const l of lamps) if (l.obj.visible) api.render.lights.add(l.at.x, l.at.y, l.at.z, glowMat.color, glow * cfg.lampLight, cfg.lampReach)
    },
  }
}
