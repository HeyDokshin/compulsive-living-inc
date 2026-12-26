/**
 * Ladders: raised land is too high to step onto (`world.tier`), a ladder gets one up there and back.
 * - The portable one (`#ladder:portable`): in hand by a ledge, the action climbs it, up or down.
 * - The standing one (`#ladder:standing`): the action by a ledge sets it against it for good; then
 *   one climbs with whatever is in hand, and click-walks lead over it (`movement:link`).
 * Both are made at the workbench.
 */
import { definePlugin, registerStrings, t, z, type Entity } from '@sdk'
import { climbAt, type Ledge, type Pose } from './climb'

registerStrings('en', {
  'Приставить лестницу': 'Put up the ladder',
  'Забрать лестницу': 'Take the ladder',
})

declare module '@sdk' {
  interface Components {
    /** A ladder standing in a low cell; the ledge is the next cell in the direction (dx, dz). */
    ladder?: { dx: number; dz: number }
  }
}

const Config = z.object({
  /** The highest ledge a ladder reaches (blocks). */
  reach: z.number().int().min(2).max(4).default(2).meta({ label: 'ladder reach', step: 1 }),
  /** Seconds to climb one block. */
  pace: z.number().min(0.1).max(3).default(0.7).meta({ label: 'climb (s/block)', step: 0.05 }),
  /** Seconds between steps heard on the rungs. */
  stepEvery: z.number().min(0.1).max(2).default(0.35).meta({ step: 0.05 }),
  /** Where the ladder stands in its cell: this far from the middle towards the ledge. */
  stand: z.number().min(0).max(0.49).default(0.38).meta({ step: 0.01 }),
  standing: z.string().default('ladder:standing'),
  portable: z.string().default('ladder:portable'),
})

/** What one can do with a ledge: where it is, and which way one would go. */
interface Way {
  ledge: Ledge
  up: boolean
}

export default definePlugin({
  id: 'ladder',
  version: '0.1.0',
  description: 'Лестницы: переносная и приставная — подниматься на высокие уступы',
  dependsOn: ['player', 'items'],

  setup(api) {
    const cfg = api.config.define(Config)
    api.components.define('ladder', z.object({ dx: z.number(), dz: z.number() }))
    const blocks = api.registry('blocks')
    const inventory = () => api.services.get('items:inventory')
    const ladders = api.entities.query('ladder', 'transform')

    const wet = (x: number, y: number, z: number) => blocks.isTagged(api.world.getBlock(x, y, z), '#core:liquid')
    /** Where one stands in a cell, or null where there is no room to. */
    const stand = (x: number, z: number): number | null => {
      const y = api.world.surfaceY(x, z)
      if (y <= 0 || wet(x, y, z) || wet(x, y - 1, z)) return null
      if (api.hooks.run('movement:blocked', false, { x, y, z }) || api.hooks.run('movement:blocked', false, { x, y: y + 1, z })) return null
      return y
    }
    /** The ledge between two neighbouring cells, going from the first; null — there is none to climb. */
    const between = (ax: number, az: number, bx: number, bz: number): Way | null => {
      if (!api.interiors.outdoors || Math.abs(ax - bx) + Math.abs(az - bz) !== 1) return null
      const a = api.world.surfaceY(ax, az)
      const b = stand(bx, bz)
      if (b === null) return null
      const rise = Math.abs(b - a)
      if (rise < 2 || rise > cfg.reach) return null
      const up = b > a
      const [lx, lz, hx, hz] = up ? [ax, az, bx, bz] : [bx, bz, ax, az]
      return { up, ledge: { x: lx + 0.5, z: lz + 0.5, dx: hx - lx, dz: hz - lz, low: Math.min(a, b), high: Math.max(a, b) } }
    }
    /** The ladder standing at that ledge. */
    const ladderAt = (l: Ledge): Entity | null => {
      for (const e of ladders)
        if (Math.floor(e.transform.x) === Math.floor(l.x) && Math.floor(e.transform.z) === Math.floor(l.z) && e.ladder.dx === l.dx && e.ladder.dz === l.dz)
          return e
      return null
    }
    const wayOf = (ctx: { actor: Entity; x: number; z: number }): Way | null => {
      const t = ctx.actor.transform
      if (!t) return null
      const way = between(Math.floor(t.x), Math.floor(t.z), ctx.x, ctx.z)
      // on the ground (not on a bridge over it, not in the air)
      return way && Math.abs((way.up ? way.ledge.low : way.ledge.high) - t.y) < 0.6 ? way : null
    }

    // --- the climb -----------------------------------------------------------------------------
    let climb: {
      who: Entity
      way: Way
      from: Pose
      t: number
      seconds: number
      heard: number
      unlock: () => void
      prop: ReturnType<typeof api.render.models.voxel> | null
    } | null = null
    let portableProp: ReturnType<typeof api.render.models.voxel> | null = null
    const pose: Pose = { x: 0, y: 0, z: 0 }
    const end = () => {
      if (!climb) return
      climb.unlock()
      if (climb.prop) climb.prop.visible = false
      if (climb.who.biped?.action?.name === 'climb') climb.who.biped.action = null
      api.services.get('items:held').stow(climb.who, false)
      climb = null
    }
    const start = (who: Entity, way: Way, carried: boolean): boolean => {
      const t = who.transform
      if (climb || !t) return false
      const l = way.ledge
      let prop: ReturnType<typeof api.render.models.voxel> | null = null
      if (carried) {
        prop = portableProp ??= api.render.add(api.render.models.voxel(cfg.portable))
        prop.visible = true
        const lx = l.x + l.dx * cfg.stand
        const lz = l.z + l.dz * cfg.stand
        prop.position.set(lx, l.low + api.render.ground.lift(lx, lz), lz)
        prop.rotation.y = Math.atan2(l.dx, l.dz)
        api.audio.play('core:step_wood', { at: t })
      }
      // both hands are on the rungs, and the carried ladder is the one that stands there
      api.services.get('items:held').stow(who, true)
      climb = {
        who,
        way,
        from: { x: t.x, y: t.y, z: t.z },
        t: 0,
        seconds: cfg.pace * (l.high - l.low) + cfg.pace,
        heard: 0,
        unlock: api.control.hold('ladder:climb', { freeze: true, keepWalk: true }),
        prop,
      }
      return true
    }
    api.systems.add({
      id: 'climb',
      phase: 'update',
      run: ({ dt }) => {
        const c = climb
        const t = c?.who.transform
        if (!c) return
        if (!t) return end()
        c.t += dt
        climbAt(c.way.ledge, c.way.up, c.from, c.t / c.seconds, pose)
        t.x = pose.x
        t.y = pose.y
        t.z = pose.z
        t.rotY = Math.atan2(c.way.ledge.dx, c.way.ledge.dz) // face to the wall
        if (c.who.biped && c.who.biped.action?.name !== 'climb') c.who.biped.action = { name: 'climb', t: 0 }
        if ((c.heard += dt) >= cfg.stepEvery) {
          c.heard = 0
          api.audio.play('core:step_wood', { at: t, volume: 0.7 })
        }
        if (c.t >= c.seconds) end()
      },
    })
    api.onDispose(end)
    api.events.on('interior:changed', end)
    api.events.on('world:generated', end)

    // --- what one does with them ------------------------------------------------------------------
    const interactions = api.registry('interactions')
    const climbLabel = (ctx: { actor: Entity; x: number; z: number }) => (wayOf(ctx)?.up ? 'Подняться' : 'Спуститься')
    interactions.register({
      id: 'ladder:climb',
      priority: 70,
      anim: 'none',
      label: climbLabel,
      when: (ctx) => {
        const way = ctx.actor.player ? wayOf(ctx) : null
        return !!way && (!!ladderAt(way.ledge) || (!!ctx.held && api.registry('items').isTagged(ctx.held, '#ladder:portable')))
      },
      run: (ctx) => {
        const way = wayOf(ctx)
        return !!way && start(ctx.actor, way, !ladderAt(way.ledge))
      },
    })
    interactions.register({
      id: 'ladder:set',
      tool: '#ladder:standing',
      priority: 60,
      label: 'Приставить лестницу',
      sound: 'core:step_wood',
      particles: 'core:dust',
      when: (ctx) => {
        const way = wayOf(ctx)
        return !!way && !ladderAt(way.ledge)
      },
      run: (ctx) => {
        const l = wayOf(ctx)!.ledge
        const unit = inventory().takeHeld(ctx.actor, cfg.standing)
        if (!unit) return false
        api.entities.spawn({
          name: 'Лестница',
          transform: { x: l.x + l.dx * cfg.stand, y: l.low, z: l.z + l.dz * cfg.stand, rotY: Math.atan2(l.dx, l.dz) },
          model: { finish: unit.finish, shape: 'voxel', ref: cfg.standing, size: [1, 1, 1], color: '#8f5e3c', anchor: 'bottom' },
          ladder: { dx: l.dx, dz: l.dz },
        })
      },
    })
    interactions.register({
      id: 'ladder:take',
      button: 'secondary',
      entity: 'ladder',
      priority: 30,
      label: 'Забрать лестницу',
      anim: 'pickup',
      run: (ctx) => {
        if (inventory().add(ctx.actor, cfg.standing, 1, { finish: ctx.target?.model?.finish, moved: true }) > 0) {
          api.ui.toast(t('Карманы полны'))
          return false
        }
        api.entities.despawn(ctx.target!)
      },
    })

    // Click-walks go over the standing ones; with one in the hands, over any ledge would be too clever.
    api.hooks.tap('movement:link', (linked, { ax, az, bx, bz }) => {
      if (linked) return true
      const way = between(ax, az, bx, bz)
      return !!way && !!ladderAt(way.ledge)
    })
    api.events.on('player:link', ({ ax, az, bx, bz }) => {
      const way = between(ax, az, bx, bz)
      for (const e of api.entities.query('player', 'transform')) if (way) start(e, way, false)
    })
    // the ledge gone (dug away): so is the ladder, back into a parcel on the ground
    api.events.on('world:blockChanged', ({ x, z }) => {
      for (const e of [...ladders]) {
        const lx = Math.floor(e.transform.x)
        const lz = Math.floor(e.transform.z)
        const { dx, dz } = e.ladder
        if (!(lx === x && lz === z) && !(lx + dx === x && lz + dz === z)) continue
        if (api.interiors.current) continue
        const rise = api.world.surfaceY(lx + dx, lz + dz) - api.world.surfaceY(lx, lz)
        if (rise >= 2 && rise <= cfg.reach) continue
        const y = api.world.surfaceY(lx, lz)
        api.entities.despawn(e)
        inventory().spawnDrop(cfg.standing, 1, lx + 0.5, y, lz + 0.5, e.model?.finish)
      }
    })
  },
})
