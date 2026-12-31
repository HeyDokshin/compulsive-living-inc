/** A room's windows: the sky behind them, rain on the glass, curtains, light falling in and dust in the light. */
import { hash01 } from '@sdk'
import { aimAirDots, sizeAirDots } from '@shared/airDots'
import { beamSheets } from './beam'
import { MeshBuilder } from './geometry'
import { across, alongX } from './onWall'
import { facesCamera, type Side, type WallRun } from './shell'
import type { DrawnRoom, Material, Now, Obj, Three } from './types'
import { buildWindowSun, directLight, poolLeft } from './windowSun'

/** The curtains hang this far out from the wall: clear of the sill. */
const HANG = 0.2
/** A speck of dust in the light: so much of half the picture's height, a block from the lens. */
const SPECK = 0.07

export interface Opening {
  run: WallRun
  a: number
  b: number
}

export interface Windows {
  /** The walls towards the camera are low: their windows are gone. */
  turn(yaw: number): void
  /** `low`: the walls drawn low now, `lowVersion` goes up when they change. */
  update(now: Now, dt: number, low: ReadonlySet<Side>, lowVersion: number): void
  setCurtains(closed: boolean): void
}

export function drawWindows(room: DrawnRoom, windows: readonly Opening[], trimMat: Material, curtainMat: Material | null): Windows {
  const { api, cfg, T, tex, spec, root, make } = room
  const { box, floorY: Y } = spec
  const sill = spec.sill ?? cfg.sill
  const tiles = cfg.tiles
  const skyMat = new T.MeshBasicMaterial({ map: tex.sky, color: '#ffffff', fog: false })
  const starMat = new T.MeshBasicMaterial({
    map: tex.stars,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    opacity: 0,
  })
  const rainMat = new T.MeshBasicMaterial({ map: tex.rain, transparent: true, depthWrite: false, opacity: 0 })
  const poolMat = new T.MeshBasicMaterial({
    map: tex.pool,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    opacity: 0,
    color: '#ffffff',
  })
  const beamMat = new T.MeshBasicMaterial({
    map: tex.beam,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    opacity: 0,
    color: '#ffffff',
    vertexColors: true,
    side: T.DoubleSide,
  })
  for (const m of [skyMat, starMat, rainMat, poolMat, beamMat]) make.own(api.render.stylize(m))
  const windowViews: Array<{ run: WallRun; glass: Obj[]; light: Obj[] }> = []
  // one curtain panel, a block wide (scaled to how far it is drawn), hanging from the rod
  const curtains: Array<{ obj: Obj; sign: number; open: number; closed: number }> = []
  let clothGeo: InstanceType<Three['Mesh']>['geometry'] | null = null
  if (curtainMat) {
    const c = new MeshBuilder(tiles)
    c.cloth(true, 0, 1, 0, Y + cfg.windowTop + 0.2, Y + Math.max(0.15, sill - 0.3), 3, 0.04, 1)
    clothGeo = make.geometry(c)
  }
  const motes: number[] = []
  const moteHome: number[] = []
  for (const wnd of windows) {
    const { run } = wnd
    const ax = alongX(run)
    const mid = (wnd.a + wnd.b) / 2
    const width = wnd.b - wnd.a
    const h = cfg.windowTop - sill
    const [gp] = across(run, cfg.thick * 0.6, cfg.thick * 0.6)
    const inward: [number, number] = [-run.out[0], -run.out[1]]
    const plane = (geo: InstanceType<Three['PlaneGeometry']>, mat: InstanceType<Three['Material']>, order: number) => {
      make.own(geo)
      const m = new T.Mesh(geo, mat)
      m.position.set(ax ? mid : gp, Y + sill + h / 2, ax ? gp : mid)
      // face into the room
      m.rotation.y = Math.atan2(inward[0], inward[1])
      m.renderOrder = order
      return m
    }
    const glass = [
      plane(new T.PlaneGeometry(width, h), skyMat, 0),
      plane(new T.PlaneGeometry(width, h), starMat, 1),
      plane(new T.PlaneGeometry(width, h), rainMat, 2),
    ]
    glass[1]!.position.addScaledVector(new T.Vector3(inward[0], 0, inward[1]), 0.002)
    glass[2]!.position.addScaledVector(new T.Vector3(inward[0], 0, inward[1]), 0.004)
    // the pool of light on the floor and the light in the air that falls to it
    const depth = 2.3
    // (in pieces a block long: it bends with the world as the floor under it does)
    const poolGeo = new T.PlaneGeometry(width + 0.5, depth, Math.ceil(width * 2), Math.ceil(depth * 2)).rotateX(-Math.PI / 2)
    make.own(poolGeo)
    const pool = new T.Mesh(poolGeo, poolMat)
    pool.position.set((ax ? mid : run.plane) + inward[0] * (depth / 2 + 0.25), Y + 0.006, (ax ? run.plane : mid) + inward[1] * (depth / 2 + 0.25))
    pool.rotation.y = Math.atan2(inward[0], inward[1])
    pool.renderOrder = 3
    const sheets = beamSheets({ width: width + 0.2, from: sill, to: cfg.windowTop, depth, sheets: cfg.beamSheets })
    const beamGeo = new T.BufferGeometry()
    beamGeo.setAttribute('position', new T.BufferAttribute(sheets.position, 3))
    beamGeo.setAttribute('uv', new T.BufferAttribute(sheets.uv, 2))
    beamGeo.setAttribute('color', new T.BufferAttribute(sheets.color, 3))
    beamGeo.setIndex(sheets.index)
    make.own(beamGeo)
    const beam = new T.Mesh(beamGeo, beamMat)
    beam.position.set(ax ? mid : run.plane, Y, ax ? run.plane : mid)
    beam.rotation.y = Math.atan2(inward[0], inward[1])
    beam.renderOrder = 4
    const holder = new T.Group()
    holder.add(...glass)
    if (curtainMat && clothGeo) {
      // two curtains on a rod above the window, gathered at the sides; drawn, they meet in the middle
      const rod = new MeshBuilder(tiles)
      const top = Y + cfg.windowTop + 0.2
      const [r0, r1] = across(run, -HANG - 0.03, 0.03 - HANG)
      if (ax) rod.box([wnd.a - 0.55, top, r0], [wnd.b + 0.55, top + 0.05, r1])
      else rod.box([r0, top, wnd.a - 0.55], [r1, top + 0.05, wnd.b + 0.55])
      make.mesh(rod, trimMat, holder)
      const [cp] = across(run, -HANG, -HANG)
      // local +x of a panel runs along the wall, +z into the room
      const turn = Math.atan2(inward[0], inward[1])
      const localX: [number, number] = [Math.cos(turn), -Math.sin(turn)]
      const alongSign = ax ? localX[0] : localX[1]
      for (const [anchor, dir] of [
        [wnd.a - 0.42, 1],
        [wnd.b + 0.42, -1],
      ] as const) {
        const g = new T.Group()
        g.position.set(ax ? anchor : cp, 0, ax ? cp : anchor)
        g.rotation.y = turn
        const m = new T.Mesh(clothGeo, curtainMat)
        g.add(m)
        holder.add(g)
        curtains.push({ obj: g, sign: dir * alongSign, open: 0.5, closed: width / 2 + 0.47 })
      }
    }
    const lightHolder = new T.Group()
    // (over an opening in the floor there is nothing for the light to lie on)
    const x = Math.floor((ax ? mid : run.plane) + inward[0] * 0.5)
    const z = Math.floor((ax ? run.plane : mid) + inward[1] * 0.5)
    if (spec.wells?.some((w) => w.cells.some((c) => c.x === x && c.z === z))) lightHolder.add(beam)
    else lightHolder.add(pool, beam)
    root.add(holder, lightHolder)
    windowViews.push({ run, glass: [holder], light: [lightHolder] })
    // dust: somewhere in the beam
    const own = motes.length
    for (let i = 0; i < cfg.motes; i++) {
      const t = hash01(own, i, 'mote', 0)
      const side = (hash01(own, i, 'mote', 1) - 0.5) * width
      const yy = Y + 0.2 + (1 - t) * (sill + h * 0.6) + (hash01(own, i, 'mote', 2) - 0.5) * 0.4
      const x = (ax ? mid + side : run.plane) + inward[0] * (0.2 + t * depth)
      const z = (ax ? run.plane : mid + side) + inward[1] * (0.2 + t * depth)
      moteHome.push(x, yy, z, hash01(own, i, 'mote', 3) * Math.PI * 2)
      motes.push(x, yy, z)
    }
  }
  const sun = windows.length ? buildWindowSun(api, windows, box, Y, sill, cfg.windowTop, spec.blinds ?? 0) : null
  if (sun) {
    root.add(sun.mesh)
    make.own(sun)
  }
  let dust: InstanceType<Three['Points']> | null = null
  const motePos = new Float32Array(motes)
  const dots = { uAirDot: { value: new T.Vector4() } }
  if (motes.length) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(motePos, 3))
    const speck = new T.PointsMaterial({
      map: tex.mote,
      sizeAttenuation: false,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      opacity: 0,
      color: '#fff6dc',
    })
    // (three sizes points by the canvas: the picture may be drawn with fewer pixels than that has)
    speck.onBeforeCompile = (shader) => void sizeAirDots(shader, dots, false)
    speck.customProgramCacheKey = () => 'rooms:dust'
    const mat = api.render.stylize(speck)
    make.own(geo)
    make.own(mat)
    dust = new T.Points(geo, mat)
    dust.renderOrder = 5
    dust.frustumCulled = false
    root.add(dust)
  }

  const glint = new T.Color('#ffffff')
  let drawn = 0
  let drawTo = 0
  return {
    turn(yaw) {
      for (const w of windowViews) {
        const near = facesCamera(w.run.out, yaw)
        for (const o of w.glass) o.visible = !near
      }
    },
    update({ time, sky, light, grey, night, rain, sun: sunAt }, dt, low, lowVersion) {
      const c = cfg
      // curtains glide (ease out) to where they were asked to be
      if (Math.abs(drawTo - drawn) > 1e-4) drawn += (drawTo - drawn) * Math.min(1, dt * 3.2)
      for (const cu of curtains) cu.obj.scale.x = cu.sign * (cu.open + (cu.closed - cu.open) * drawn)
      const shut = 1 - 0.85 * drawn
      skyMat.color.copy(sky).multiplyScalar(grey)
      starMat.opacity = night * (1 - rain)
      rainMat.opacity = rain * 0.85
      rainMat.color.copy(skyMat.color).lerp(glint, 0.3) // (they shine with the sky's own light: not white at night)
      const strength = (light.r + light.g + light.b) / 3
      poolMat.color.copy(light)
      const direct = sun ? directLight(c.sun, strength, sunAt.high, grey, rain) * shut : 0
      poolMat.opacity = c.lightPool * Math.min(1, strength * 1.4) * (1 - rain * 0.6) * grey * shut * poolLeft(c.sun, direct)
      beamMat.color.copy(light)
      beamMat.opacity = c.beam * Math.min(1, strength * 1.4) * (1 - rain * 0.7) * grey * shut
      for (const w of windowViews) for (const o of w.light) o.visible = poolMat.opacity > 0.005
      sun?.update(sunAt.dir, light, direct, time, low, lowVersion, c.sun)
      if (!dust) return
      const m = dust.material as InstanceType<Three['PointsMaterial']>
      m.opacity = Math.min(1, beamMat.opacity * 1.8)
      if (m.opacity <= 0.01) return
      aimAirDots(dots, api.render, SPECK / api.render.camera.camera.projectionMatrix.elements[5]!, 1)
      for (let i = 0, o = 0; o < motePos.length; i++, o += 3) {
        const ph = moteHome[i * 4 + 3]!
        motePos[o] = moteHome[i * 4]! + Math.sin(time * 0.21 + ph) * 0.18
        motePos[o + 1] = moteHome[i * 4 + 1]! + Math.sin(time * 0.13 + ph * 1.7) * 0.25
        motePos[o + 2] = moteHome[i * 4 + 2]! + Math.cos(time * 0.17 + ph) * 0.18
      }
      dust.geometry.getAttribute('position').needsUpdate = true
    },
    setCurtains(closed) {
      drawTo = closed ? 1 : 0
    },
  }
}
