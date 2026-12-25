/**
 * Draws a room's dressing (`dressing.ts`): the things of a wall are merged and go with it when it is cut low, lanterns
 * light the room, and after dark pools of lamplight lie on the floor and the tops.
 */
import type { PluginApi } from '@sdk'
import { dressingAt, dressingPlace, type DressingDef } from './dressing'
import { eveningAt, layPools, type Pool } from './pools'
import { facesCamera, type Side } from './shell'
import type { DrawnRoom, Now, Obj, Three } from './types'

export interface Dressing {
  /** Put up what the set has at this level (what was there goes as it is drawn). */
  dress(level: number): void
  /** `on`: the room's lights are. */
  update(now: Now, on: boolean): void
  dispose(): void
}

const OUT: Record<Side, [number, number]> = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] }

export function drawDressing({ api, cfg, T, tex, spec }: DrawnRoom, defs: readonly DressingDef[]): Dressing | null {
  const asked = spec.dressing
  if (!asked) return null
  const { box, floorY } = spec
  const light = { ...cfg.lanterns, ...asked.light }
  const dressed: Array<{ wall: Side | undefined; obj: Obj }> = []
  const lanterns: Array<{ wall: Side | undefined; x: number; y: number; z: number }> = []
  const color = new T.Color()
  const hidden = (wall: Side | undefined, yaw: number) => !!wall && facesCamera(OUT[wall], yaw)
  /** What the last level leaves: it goes when the new things are drawn. */
  const leaving: Obj[] = []
  const clearLeaving = () => {
    for (const obj of leaving) {
      api.render.remove(obj)
      // (what the engine already freed with the plugin has no way of its own left)
      ;(obj.userData.dispose as (() => void) | undefined)?.()
    }
    leaving.length = 0
  }

  // the light painted on the floor and the tops: it brightens what is under it, so the wood keeps its grain
  let painted: { mesh: InstanceType<Three['Mesh']>; geo: InstanceType<Three['BufferGeometry']>; mat: InstanceType<Three['MeshBasicMaterial']> } | null = null
  let paintedFor = -1
  const wipe = () => {
    if (!painted) return
    api.render.remove(painted.mesh)
    painted.geo.dispose()
    painted.mat.dispose()
    painted = null
  }
  const paint = () => {
    wipe()
    paintedFor = api.render.lights.max
    const [radius, bright] = light.pool
    const under: Pool[] = paintedFor > 0 ? [] : lanterns.map((l) => [l.x - box.x0, l.z - box.z0, radius, bright])
    const m = layPools([...(asked.pools ?? []), ...under], [[1, 1, box.w - 1, box.d - 1, 0], ...(asked.tops ?? [])])
    if (!m.index.length) return
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(m.position, 3))
    geo.setAttribute('uv', new T.BufferAttribute(m.uv, 2))
    geo.setAttribute('color', new T.BufferAttribute(m.color, 3))
    geo.setIndex(m.index)
    const mat = api.render.stylize(
      new T.MeshBasicMaterial({
        map: tex.round,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: T.CustomBlending,
        blendSrc: T.DstColorFactor,
        blendDst: T.OneFactor,
        blendSrcAlpha: T.ZeroFactor,
        blendDstAlpha: T.OneFactor,
      }),
    )
    const mesh = api.render.add(new T.Mesh(geo, mat), { cull: true })
    mesh.position.set(box.x0, floorY, box.z0)
    mesh.renderOrder = 3
    mesh.visible = false
    painted = { mesh, geo, mat }
  }

  const strip = () => {
    for (const d of dressed) leaving.push(d.obj)
    dressed.length = 0
    lanterns.length = 0
  }
  const dress = (level: number) => {
    strip()
    type Things = Parameters<PluginApi['render']['models']['still']>[0][number][]
    const by = new Map<Side | undefined, Things>()
    for (const def of dressingAt(defs, asked.set, level)) {
      const wall = def.stays ? undefined : def.wall
      const things = by.get(wall) ?? []
      by.set(wall, things)
      for (const spot of def.at) {
        const at = dressingPlace(box, def.wall, spot)
        const thing = { ...at, model: def.model, palette: def.palette, x: box.x0 + at.x, y: floorY + at.y, z: box.z0 + at.z }
        things.push(thing)
        if (def.lamp) lanterns.push({ wall, x: thing.x, y: thing.y + 0.2, z: thing.z })
      }
    }
    for (const [wall, things] of by) dressed.push({ wall, obj: api.render.add(api.render.models.still(things), { cull: true }) })
    paint()
  }
  dress(asked.level ?? 1)
  return {
    dress,
    update({ yaw }, on) {
      clearLeaving()
      for (const d of dressed) d.obj.visible = !hidden(d.wall, yaw)
      if (paintedFor !== api.render.lights.max) paint()
      if (painted) {
        const shine = on ? eveningAt(api.time.sunHour, light.from, light.full) * light.strength : 0
        painted.mesh.visible = shine > 0.005
        painted.mat.color.set(light.color).multiplyScalar(shine)
      }
      if (!on || !api.render.lights.max) return
      const dark = (1 + Math.cos((api.time.sunHour / 24) * Math.PI * 2)) / 2
      color.set(light.color)
      const bright = light.day + (light.night - light.day) * dark
      for (const l of lanterns) if (!hidden(l.wall, yaw)) api.render.lights.add(l.x, l.y, l.z, color, bright, light.reach)
    },
    dispose() {
      strip()
      clearLeaving()
      wipe()
    },
  }
}
