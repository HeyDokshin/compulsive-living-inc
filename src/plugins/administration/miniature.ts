/** What the office shows of the real island: its map on the wall and its land on the table. */
import { t, type PluginApi, type Services } from '@sdk'
import type { HallConfig } from './config'
import { paintChart, type ChartMark } from './chart'
import { carve, onModel, relief, type Bit, type Rgb } from './island'

type Three = PluginApi['render']['three']
type Obj = InstanceType<Three['Object3D']>
type Island = Services['minimap:island']

/** The map inside its frame (voxels; tools/models/administration.py, `map_frame`), and the sea round the island on the table (cells). */
const MAP = { w: 54, h: 30 }
const MARGIN = 3
/** A building this big (cells) is on the map: not a mailbox, not a stall's crate. */
const BIG = 9
const VOXEL = 1 / 16

export interface Miniature {
  /** Hangs where its middle's foot is put, facing +z; stands about its middle. */
  map: Obj
  model: Obj
  /** As the island is now. */
  refresh(): void
  clear(): void
}

export function makeMiniature(api: PluginApi, cfg: HallConfig): Miniature {
  const T = api.render.three
  const map = new T.Group()
  const model = new T.Group()
  const buildings = api.entities.query('blocker', 'transform')
  const trees = api.entities.query('tree', 'transform')
  let owned: Array<{ dispose(): void }> = []
  const own = <X extends { dispose(): void }>(x: X): X => (owned.push(x), x)
  const clear = () => {
    map.clear()
    model.clear()
    for (const o of owned) o.dispose()
    owned = []
  }
  const color = new T.Color()
  const rgb = (hex: string): Rgb => (color.set(hex), [color.r, color.g, color.b])
  const lambert = (opts: ConstructorParameters<Three['MeshLambertMaterial']>[0]) => own(api.render.stylize(new T.MeshLambertMaterial(opts)))
  const picture = (canvas: HTMLCanvasElement) => {
    const tex = own(new T.CanvasTexture(canvas))
    tex.colorSpace = T.SRGBColorSpace
    tex.anisotropy = 8
    return tex
  }
  const mesh = (geo: InstanceType<Three['Mesh']>['geometry'], mat: InstanceType<Three['Material']>, parent: Obj) => {
    const m = new T.Mesh(own(geo), mat)
    m.receiveShadow = true
    parent.add(m)
    return m
  }
  /** Every building of the island: where, how big, what roof the map gives it. */
  const marks = (): Array<ChartMark & { size: number }> =>
    [...buildings].flatMap((e) => {
      const [w, d] = [e.blocker.w ?? 1, e.blocker.d ?? 1]
      if (w * d < BIG || api.interiors.roomAt(e.transform.x, e.transform.z) !== null) return []
      const roof = e.office ? '#3f6fae' : e.villagerHome ? '#d98a4e' : e.shopStall ? '#5f9d6a' : '#b5674a'
      return [{ x: e.transform.x, z: e.transform.z, roof, flag: !!e.office, size: Math.max(w, d) }]
    })

  const hangMap = (island: Island, land: NonNullable<ReturnType<Island['land']>>) => {
    const canvas = document.createElement('canvas')
    canvas.width = MAP.w * cfg.mapDetail
    canvas.height = MAP.h * cfg.mapDetail
    paintChart(canvas, { picture: island.picture(), land, marks: marks(), name: api.session.name, title: t('ad.map.title'), north: t('ad.map.north') })
    const paper = picture(canvas)
    const lit = lambert({ map: paper, emissiveMap: paper, emissive: '#ffffff', emissiveIntensity: cfg.mapLight })
    const sheet = mesh(new T.PlaneGeometry(MAP.w * VOXEL, MAP.h * VOXEL), lit, map)
    sheet.position.y = (MAP.h * VOXEL) / 2
  }

  const setModel = (island: Island, land: NonNullable<ReturnType<Island['land']>>) => {
    const width = cfg.modelSize
    const r = relief(land, { width, step: cfg.modelStep, rise: cfg.modelRise, margin: MARGIN, water: (kind) => kind <= WATER })
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(r.position, 3))
    geo.setAttribute('uv', new T.BufferAttribute(r.uv, 2))
    geo.setIndex(r.index)
    geo.computeVertexNormals()
    const tex = picture(island.picture())
    // (the maps' picture has its first row on top)
    tex.flipY = false
    mesh(geo, lambert({ map: tex }), model)
    const bits: Bit[] = []
    const cell = width / (Math.max(land.land.w, land.land.d) + MARGIN * 2)
    const put = (x: number, z: number, size: number, wall: Rgb | null, roof: Rgb) => {
      const at = onModel(land, MARGIN, width, x, z)
      if (at) bits.push({ x: at.x, y: r.at(x, z), z: at.z, size: size * cell, wall, roof })
    }
    const white = rgb('#fff3dc')
    // (a little bigger than they are: they are what one looks for)
    for (const m of marks()) put(m.x, m.z, m.size * 1.25, white, rgb(m.flag ? '#3f6fae' : m.roof))
    const greens = [rgb('#4f9150'), rgb('#6aa855'), rgb('#3f8058')]
    let n = 0
    for (const e of trees) {
      if (n >= cfg.modelTrees) break
      if (api.interiors.roomAt(e.transform.x, e.transform.z) === null) put(e.transform.x, e.transform.z, 3.2, null, greens[n++ % greens.length]!)
    }
    if (!bits.length) return
    const cut = carve(bits)
    const small = new T.BufferGeometry()
    small.setAttribute('position', new T.BufferAttribute(cut.position, 3))
    small.setAttribute('color', new T.BufferAttribute(cut.color, 3))
    small.computeVertexNormals()
    const things = mesh(small, lambert({ vertexColors: true }), model)
    things.castShadow = true
  }

  return {
    map,
    model,
    clear,
    refresh() {
      clear()
      const island = api.services.find('minimap:island')
      const land = island?.land()
      if (!island || !land || typeof document === 'undefined') return
      hangMap(island, land)
      setModel(island, land)
    },
  }
}

/** Kinds of cell up to this one are water (`minimap/mapData.ts`: sea, river, pond). */
const WATER = 2
