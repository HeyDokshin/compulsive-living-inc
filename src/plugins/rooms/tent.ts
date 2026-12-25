/**
 * A tent as a room: cloth hung over poles with the day shining through it, a lantern under the ridge, ropes to pegs in the
 * grass. The sides towards the camera are rolled up, as a wall is cut low. Its cells are those of any room of its size.
 */
import { MeshBuilder } from './geometry'
import { cutAway, facesCamera, surfaceBoxes, type Side } from './shell'
import { hangCloth, clothPicture, STRIPES, type Cloth } from './tentCloth'
import { flapAt, gableAt, slopeAt, tentIn, type Point, type Way } from './tentShape'
import type { Drawn, DrawnRoom, Material, Now, Obj, TentForm } from './types'

/** The cloth stands this far inside its poles; the ground sheet's hem is this wide (blocks). */
const INSET = 0.07
const HEM = 0.16
/** Cloth left hanging along the edge of a side that is rolled up. */
const VALANCE = 0.24
const OUT: Record<Side, readonly [number, number]> = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] }

interface SideView {
  side: Side
  full: Obj
  low: Obj
  cloths: Cloth[]
  mat: InstanceType<DrawnRoom['T']['MeshLambertMaterial']>
}

export function drawTent(room: DrawnRoom, form: TentForm): Drawn {
  const { api, cfg, T, spec, root, make, tex } = room
  const { box, floorY: Y } = spec
  const shape = cfg.tent
  const { x: X, back: Z, long } = tentIn(box)
  const { half, eave, ridge } = shape
  const colors = form.cloth
  const ground = form.ground ?? shape.ground
  const surfaces = surfaceBoxes(box, Y, spec.height)
  for (const w of surfaces.walls) make.own({ dispose: api.render.lights.reflect(w, new T.Color(colors[0])) })
  make.own({ dispose: api.render.lights.reflect(surfaces.floor, new T.Color(ground.color)) })
  make.own({ dispose: api.render.reflections.room(surfaces.inside) })
  const around = { x0: X - half - 0.4, x1: X + half + 0.4, z0: Z - 0.3, z1: Z + long + 0.5 }
  make.own({ dispose: api.render.camera.room({ ...around, y0: Y, y1: Y + ridge }) })

  // --- what it is made of ---------------------------------------------------------------------------
  const striped = make.own(clothPicture(T, colors, 4))
  const plain = make.own(clothPicture(T, [colors[1], colors[1]], 4))
  const wood = make.surface(shape.pole)
  const rope = make.surface(shape.rope)
  const clothMat = (map: typeof plain) =>
    make.own(api.render.stylize(new T.MeshLambertMaterial({ map, emissiveMap: map, emissive: '#000000', side: T.DoubleSide })))
  const at: Point = [X, Y, Z]
  const tube = (path: readonly Point[], r: number, mat: Material, parent: Obj, sides = 7) => {
    const curve = new T.CatmullRomCurve3(path.map(([x, y, z]) => new T.Vector3(X + x, Y + y, Z + z)))
    const m = new T.Mesh(make.own(new T.TubeGeometry(curve, path.length > 2 ? (path.length - 1) * 3 : 1, r, sides)), mat)
    m.receiveShadow = true
    parent.add(m)
    return m
  }

  /** A straight bar. */
  const bar = (a: Point, b: Point, r: number, mat: Material, parent: Obj, sides?: number) => tube([a, b], r, mat, parent, sides)

  // --- on the ground: grass round the hem, the sheet with its hem folded over ---------------------
  const lawn = new T.BufferGeometry()
  {
    const pos: number[] = []
    const uv: number[] = []
    const col: number[] = []
    const idx: number[] = []
    const rings = [0.5, 1, 1.14, 1.34]
    const seen = [1, 1, 0.7, 0]
    const N = 56
    rings.forEach((r, k) => {
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2
        const [c, s] = [Math.cos(a), Math.sin(a)]
        // a square with round corners, its edge uneven
        const q = (Math.abs(c) ** 4 + Math.abs(s) ** 4) ** (-1 / 4) * (r + (k > 1 ? 0.05 * Math.sin(a * 7 + k) + 0.03 * Math.sin(a * 17) : 0))
        const x = X + c * q * (half + 0.55)
        const z = Z + long / 2 + s * q * (long / 2 + 0.55)
        pos.push(x, Y - 0.05, z)
        uv.push(x * cfg.floorTiles, z * cfg.floorTiles)
        col.push(1, 1, 1, seen[k]!)
        const n = k * N + i
        const next = k * N + ((i + 1) % N)
        if (k) idx.push(n, n - N, next - N, n, next - N, next)
      }
    })
    lawn.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    lawn.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    lawn.setAttribute('color', new T.Float32BufferAttribute(col, 4))
    lawn.setIndex(idx)
    lawn.computeVertexNormals()
  }
  make.own(lawn)
  const lawnMat = make.surface(api.time.season === 'winter' ? shape.lawnInWinter : shape.lawn, { vertexColors: true, side: T.DoubleSide })
  lawnMat.transparent = true
  lawnMat.depthWrite = false
  const lawnColor = lawnMat.color.clone()
  const grass = new T.Mesh(lawn, lawnMat)
  grass.receiveShadow = true
  root.add(grass)
  const sheet = new MeshBuilder(cfg.floorTiles)
  const hem = new MeshBuilder(cfg.floorTiles)
  const [w, e, n, s] = [X - half - 0.06, X + half + 0.06, Z - 0.05, Z + long + 0.1]
  const cells = 10
  for (let i = 0; i < cells; i++)
    for (let j = 0; j < cells; j++) {
      const x = (k: number) => w + ((e - w) * k) / cells
      const z = (k: number) => n + ((s - n) * k) / cells
      // darker under the slopes
      const sh = (a: number, b: number) => 1 - 0.3 * Math.max(0, Math.abs(x(a) - X) / half - 0.55) - (b === 0 ? 0.1 : 0)
      sheet.quad(
        [
          [x(i), Y, z(j + 1)],
          [x(i + 1), Y, z(j + 1)],
          [x(i + 1), Y, z(j)],
          [x(i), Y, z(j)],
        ],
        [0, 1, 0],
        [sh(i, j + 1), sh(i + 1, j + 1), sh(i + 1, j), sh(i, j)],
      )
    }
  for (const [x0, x1, z0, z1] of [
    [w, w + HEM, n, s],
    [e - HEM, e, n, s],
    [w + HEM, e - HEM, n, n + HEM],
    [w + HEM, e - HEM, s - HEM, s],
  ] as const)
    hem.box([x0, Y - 0.04, z0], [x1, Y + 0.008, z1], ['bottom'])
  make.mesh(sheet, make.surface(ground, { vertexColors: true }), root)
  make.mesh(hem, make.surface(shape.hem), root)

  // --- poles, ropes, pegs ---------------------------------------------------------------------------
  const poles = new MeshBuilder(1)
  for (const z of [INSET, long - 0.02]) {
    for (const side of [-1, 1]) {
      const x = side * (half - INSET)
      bar([x, 0, z], [x, eave + 0.04, z], 0.05, wood, root)
      bar([x - 0.06, eave - 0.03, z], [x + 0.06, eave, z], 0.062, rope, root)
    }
    bar([-0.07, ridge - 0.03, z], [0.07, ridge + 0.01, z], 0.085, rope, root)
  }
  bar([0, ridge - 0.05, -0.2], [0, ridge - 0.05, long + 0.25], 0.05, wood, root)
  for (const side of [-1, 1])
    for (const u of [0.02, 1 / 3, 2 / 3, 0.98]) {
      const peg = side * (half + 0.62)
      const slack: Point = [side * (half + 0.33), eave * 0.46, u * long]
      tube([[side * half, eave, u * long], slack, [peg, 0.05, u * long]], 0.013, rope, root, 5)
      poles.box([X + peg - 0.03, Y - 0.05, Z + u * long - 0.03], [X + peg + 0.03, Y + 0.13, Z + u * long + 0.03], ['bottom'])
    }
  make.mesh(poles, wood, root)

  // --- the four sides: hung, and rolled up ------------------------------------------------------------
  const door = spec.doors[0]
  const middle = door ? door.x + 0.5 - X : 0
  const way: Way = { from: middle - 0.56, to: middle + 0.62, tied: 0.95 }
  const free = (u: number, v: number) => Math.sin(Math.PI * u) * Math.sin(Math.PI * v)
  const views: SideView[] = (['north', 'west', 'east', 'south'] as const).map((side) => {
    const mat = clothMat(side === 'north' || side === 'south' ? plain : striped)
    const full = new T.Group()
    const low = new T.Group()
    root.add(full, low)
    return { side, full, low, cloths: [], mat }
  })
  const lowTop = shape.rolled
  /** A roll of cloth lying along a low side, tied round here and there. */
  const roll = (from: Point, to: Point, v: SideView) => {
    const steps = 6
    const path = Array.from({ length: steps + 1 }, (_, i): Point => {
      const k = i / steps
      return [from[0] + (to[0] - from[0]) * k, from[1] + 0.014 * Math.sin(k * 9), from[2] + (to[2] - from[2]) * k]
    })
    const mesh = tube(path, 0.1, v.mat, v.low, 9)
    const far = Math.hypot(to[0] - from[0], to[2] - from[2])
    const uv = mesh.geometry.getAttribute('uv')
    // (stripes go on round it: along the roll as along the cloth)
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * far) / STRIPES, uv.getY(i) * 0.5)
    const ties = Math.max(2, Math.round(far / 0.9))
    for (let i = 0; i < ties; i++) {
      const k = (i + 0.5) / ties
      const on = (at: number): Point => [from[0] + (to[0] - from[0]) * at, from[1], from[2] + (to[2] - from[2]) * at]
      bar(on(k - 0.024 / far), on(k + 0.024 / far), 0.112, rope, v.low, 9)
    }
  }
  const scallop = (k: number) => VALANCE * (0.78 + 0.22 * Math.abs(Math.sin(k * Math.PI)))
  for (const v of views) {
    const hung = (cloth: Cloth) => (v.cloths.push(cloth), v.full.add(cloth.mesh))
    const laid = (cloth: Cloth) => v.low.add(cloth.mesh)
    if (v.side === 'west' || v.side === 'east') {
      const sign = v.side === 'west' ? -1 : 1
      hung(hangCloth(room, v.mat, at, (a, b, p) => slopeAt(shape, sign, long, a, b, p), [36, 16], 2, free))
      laid(hangCloth(room, v.mat, at, (a, b, p) => void ((p[0] = sign * half), (p[1] = b * lowTop), (p[2] = a * long)), [1, 1], 2))
      roll([sign * half, lowTop + 0.05, 0], [sign * half, lowTop + 0.05, long], v)
      // the edge that hangs over from the other slope
      laid(
        hangCloth(
          room,
          v.mat,
          at,
          (a, b, p) => {
            const down = (1 - b) * scallop(a * long * (2 / STRIPES) + 0.5)
            p[0] = sign * (0.03 + down * 0.5)
            p[1] = ridge - down
            p[2] = a * long
          },
          [48, 2],
          2,
        ),
      )
      continue
    }
    const z = v.side === 'north' ? 0 : long
    const plane: Point = [X, Y, Z + z]
    if (v.side === 'north') {
      hung(
        hangCloth(
          room,
          v.mat,
          plane,
          (a, b, p) => gableAt(shape, a, b, p),
          [30, 14],
          0,
          (a, b) => free(a, b) * 0.6,
        ),
      )
      laid(hangCloth(room, v.mat, plane, (a, b, p) => void ((p[0] = (a * 2 - 1) * half), (p[1] = b * lowTop), (p[2] = 0)), [1, 1], 0))
      roll([-half, lowTop + 0.05, 0], [half, lowTop + 0.05, 0], v)
    } else
      for (const sign of [-1, 1]) {
        hung(
          hangCloth(
            room,
            v.mat,
            plane,
            (a, b, p) => flapAt(shape, way, sign, a, b, p),
            [16, 18],
            0,
            (a, b) => (1 - a) * Math.sin(Math.PI * b),
          ),
        )
        const from = sign < 0 ? way.from : way.to
        const to = sign * half
        laid(hangCloth(room, v.mat, plane, (a, b, p) => void ((p[0] = from + (to - from) * a), (p[1] = b * lowTop), (p[2] = 0)), [1, 1], 0))
        roll([from, lowTop + 0.05, long], [to, lowTop + 0.05, long], v)
        bar([from + sign * 0.02, way.tied, long - 0.08], [sign * (half - 0.35), way.tied + 0.12, long - 0.06], 0.022, rope, v.full, 6)
      }
    // the rafters cross over the ridge; of a side rolled up only their ends are drawn: they would stand before the room
    const frame = v.side === 'north' ? INSET : long - 0.02
    for (const sign of [-1, 1]) {
      const [foot, top] = [sign * (half - INSET), -sign * 0.14]
      const on = (k: number): Point => [foot + (top - foot) * k, eave - 0.05 + (ridge + 0.21 - eave) * k, frame + sign * 0.03]
      bar(on(0), on(1), 0.045, wood, v.full)
      bar(on(0.86), on(1), 0.045, wood, v.low)
    }
  }

  // --- the lantern ------------------------------------------------------------------------------------
  const swing = new T.Group()
  swing.position.set(X, Y + ridge - 0.08, Z + long / 2)
  root.add(swing)
  const drop = shape.drop
  const lantern = api.render.models.voxel(shape.lamp, { shadow: false })
  lantern.position.y = -drop - 0.5
  const line = new T.Mesh(make.own(new T.CylinderGeometry(0.012, 0.012, drop, 5)), rope)
  line.position.y = -drop / 2
  const glowMat = make.own(
    new T.SpriteMaterial({ map: tex.glow, color: cfg.lamp, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0 }),
  )
  api.render.stylize(glowMat, { nearer: cfg.glowForward })
  const glow = new T.Sprite(glowMat)
  glow.scale.setScalar(1.9)
  glow.position.y = -drop - 0.27
  swing.add(lantern, line, glow)
  const lampColor = new T.Color(cfg.lamp)

  // rain drums on the cloth right overhead, over the duller sound of it that every room has
  let patter: ReturnType<typeof api.audio.loop> = null
  make.own({ dispose: () => patter?.stop() })
  let heardIn = 0

  let lastYaw = NaN
  const low = new Set<Side>()
  make.own({ dispose: api.world.pickThrough((x, y, z) => low.size > 0 && cutAway(box, Y, low, x, y, z)) })
  /** The day through the cloth: more where the sun stands behind it. */
  const shine = (v: SideView, { light, grey, night, sun }: Now) => {
    const [x, z] = OUT[v.side]
    const behind = Math.max(0, x * sun.dir[0] + z * sun.dir[2]) * sun.high
    v.mat.emissive.copy(light).multiplyScalar(grey * (1 - night * 0.85) * (shape.through + shape.behind * behind))
  }
  return {
    setCurtains: () => {},
    update(now, dt, on) {
      if ((heardIn -= dt) <= 0 && api.audio.ready) {
        heardIn = 0.25
        if (now.rain > 0.01) patter ??= api.audio.loop({ wave: 'noise', filter: { type: 'bandpass', freq: shape.patterPitch, q: 0.8 } })
        patter?.setGain(shape.patter * now.rain * (0.8 + 0.2 * Math.sin(now.time * 2.7) * Math.sin(now.time * 0.9)), 0.3)
      }
      if (now.yaw !== lastYaw) {
        lastYaw = now.yaw
        low.clear()
        for (const v of views) {
          const near = facesCamera(OUT[v.side], now.yaw)
          v.full.visible = !near
          v.low.visible = near
          if (near) low.add(v.side)
        }
      }
      const day = Math.min(1, ((now.light.r + now.light.g + now.light.b) / 3) * now.grey)
      lawnMat.color.copy(lawnColor).multiplyScalar(0.3 + 0.6 * day)
      const stir = shape.stir * now.wind
      for (const v of views) {
        shine(v, now)
        if (v.full.visible) for (const c of v.cloths) c.stir(now.time, stir)
      }
      swing.rotation.x = Math.sin(now.time * 1.7) * shape.swing * now.wind
      swing.rotation.z = Math.sin(now.time * 1.31 + 1) * shape.swing * 0.7 * now.wind
      const lit = on ? Math.max(now.night, 1 - Math.min(1, day * 1.6)) : 0
      glowMat.opacity = Math.min(1, lit * cfg.lampGlow) * (0.9 + 0.06 * Math.sin(now.time * 7.3) + 0.04 * Math.sin(now.time * 12.7))
      if (lit > 0.01 && api.render.lights.max > 0)
        api.render.lights.add(X + swing.rotation.z * drop, Y + ridge - drop - 0.45, Z + long / 2, lampColor, lit * shape.lantern, shape.reach)
    },
  }
}
