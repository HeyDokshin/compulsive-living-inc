/**
 * Pushing things: hold the action button (the key, the pad's, the mouse or a finger) beside a piece marked `push`
 * in its data, and it slides along the ground, a cell at a time, away from you; let go and it comes to rest in
 * the nearer cell. It never goes where it couldn't be put (decor's own rules: water, holes, ledges, walls, things, people).
 *
 * The begin is an ordinary entry of the interaction matrix (`button: 'hold'`). Where the piece is, is decor's:
 * it is always in a cell, so a save, a path or the next plugin never sees it in between; only its picture is.
 */
import { definePlugin, signal, t, ui, z, type Entity } from '@sdk'
import { leans, pushDir, slide, type Slide } from './slide'
import './strings'

const Config = z.object({
  /** Seconds to push a thing one block. */
  pace: z.number().min(0.1).max(3).default(0.75).meta({ label: 'push (s/block)', step: 0.05 }),
  /** Let go between two cells, it settles this many times faster. */
  settle: z.number().min(1).max(10).default(2.5).meta({ step: 0.1 }),
  /** …back into the cell it left, while less than this share of the way is done. */
  turn: z.number().min(0).max(0.35).default(0.3).meta({ step: 0.05 }),
  /** How far behind its middle one walks (blocks). */
  gap: z.number().min(0.6).max(1).default(0.86).meta({ step: 0.02 }),
  /** Seconds to step up to it. */
  reach: z.number().min(0.01).max(1).default(0.16).meta({ step: 0.02 }),
  /** Walking against it counts within this of straight on (a cosine). */
  cone: z.number().min(0).max(1).default(0.5).meta({ step: 0.05 }),
  /** Standing this much higher or lower than it, one can't push it (blocks). */
  level: z.number().min(0).max(1).default(0.5).meta({ step: 0.05 }),
  /** How briskly the legs go (`biped.speed`, 1 = walking). */
  legs: z.number().min(0).max(2).default(0.55).meta({ step: 0.05 }),
  /** The hint is looked at this often (s). */
  hintEvery: z.number().min(0.02).max(1).default(0.15).meta({ label: 'hint every (s)', step: 0.01 }),
})

interface Push {
  who: Entity
  thing: Entity
  /** It and what stands on it. */
  moved: Entity[]
  dx: number
  dz: number
  action: string
  slide: Slide
  /** Between two cells (else at rest in one). */
  moving: boolean
  /** It can't go on: said once. */
  stuck: boolean
  /** Where one stood, and for how long one has been stepping up. */
  from: { x: number; y: number; z: number }
  t: number
  unlock: () => void
}

export default definePlugin({
  id: 'push',
  version: '0.1.0',
  description: 'Толкать мебель: держать кнопку действия рядом с ней',
  dependsOn: ['player', 'decor'],

  setup(api) {
    const cfg = api.config.define(Config)
    const decor = api.services.get('decor:pieces')
    const players = api.entities.world.with('player', 'transform')
    const dir = new api.render.three.Vector3()
    let push: Push | null = null

    /** What `who` would push in that cell, and which way. */
    const target = (who: Entity, x: number, z: number): { thing: Entity; dx: number; dz: number } | null => {
      const at = who.transform
      if (!who.player || !at) return null
      const way = pushDir(Math.floor(at.x), Math.floor(at.z), x, z)
      const thing = way && decor.pushable(x, z)
      return thing && Math.abs(thing.transform!.y - at.y) <= cfg.level ? { thing, ...way } : null
    }

    const end = () => {
      const p = push
      if (!p) return
      push = null
      for (const e of p.moved) api.render.offset(e, null)
      if (p.who.biped) p.who.biped.speed = 0
      p.unlock()
    }

    api.registry('interactions').register({
      id: 'push:start',
      button: 'hold',
      priority: 10,
      label: () => t('push.label'),
      anim: 'none',
      when: (ctx) => !push && !!target(ctx.actor, ctx.x, ctx.z),
      run: (ctx) => {
        const to = target(ctx.actor, ctx.x, ctx.z)
        if (!to) return false
        const { x, y, z } = ctx.actor.transform!
        push = {
          who: ctx.actor,
          ...to,
          moved: [to.thing],
          action: ctx.via === 'click' ? 'player:click' : 'player:use',
          slide: { at: 0, back: false },
          moving: false,
          stuck: false,
          from: { x, y, z },
          t: 0,
          unlock: api.services.get('player:control').lock('push', { freeze: true }),
        }
      },
    })

    /** Walking keys or the stick, if any: against it, or away? */
    const onward = (p: Push): boolean => {
      const down = (name: string) => Number(api.input.isDown(`player:${name}`))
      const r = down('right') - down('left') + api.input.stick.x
      const u = down('up') - down('down') - api.input.stick.y
      if (Math.hypot(r, u) < 0.2) return true
      api.render.camera.screenToWorldDir(r, u, dir)
      return leans(dir.x, dir.z, p.dx, p.dz, cfg.cone)
    }

    api.systems.add({
      id: 'push',
      phase: 'update',
      run: ({ dt }) => {
        const p = push
        if (!p) return
        const at = p.who.transform
        const to = p.thing.transform
        if (!at || !to || !api.entities.world.has(p.thing)) return end()
        const held = api.input.isDown(p.action) && !api.ui.modalOpen.value
        p.t += dt
        const near = Math.min(1, p.t / cfg.reach)

        if (!p.moving) {
          if (!held) return end()
          if (near === 1 && onward(p)) {
            const moved = decor.shift(p.thing, Math.floor(to.x) + p.dx, Math.floor(to.z) + p.dz)
            if (moved) {
              p.moved = moved
              p.moving = true
              p.stuck = false
              p.slide.at = 0
              p.slide.back = false
              api.audio.play('core:step_wood', { at: to, volume: 0.5 })
              api.fx.burst('core:dust', { x: to.x - p.dx, y: to.y + 0.05, z: to.z - p.dz }, { amount: 0.5 })
            } else if (!p.stuck) {
              p.stuck = true
              api.audio.play('ui:close', { at: to })
            }
          }
        }
        if (p.moving) {
          // let go right away: back where it was, if that is still free
          if (!held && !p.slide.back && p.slide.at < cfg.turn && decor.shift(p.thing, Math.floor(to.x) - p.dx, Math.floor(to.z) - p.dz)) p.slide.back = true
          if (slide(p.slide, dt / cfg.pace, held, cfg.settle)) p.moving = false
        }
        // (gone back, its place is behind what is shown, not ahead of it)
        const k = p.moving ? (p.slide.back ? p.slide.at : p.slide.at - 1) : 0
        for (const e of p.moved) api.render.offset(e, k ? k * p.dx : null, 0, k * p.dz)

        // the one who pushes: right behind it
        const bx = to.x + (k - cfg.gap) * p.dx
        const bz = to.z + (k - cfg.gap) * p.dz
        at.x = p.from.x + (bx - p.from.x) * near
        at.y = p.from.y + (to.y - p.from.y) * near
        at.z = p.from.z + (bz - p.from.z) * near
        at.rotY = Math.atan2(p.dx, p.dz)
        if (p.who.biped) p.who.biped.speed = p.moving ? cfg.legs : 0
      },
    })
    api.onDispose(end)
    api.events.on('interior:changed', end)
    api.events.on('world:generated', end)

    // --- that one can: said while one stands by it ---------------------------------------------
    const hint = signal(false)
    let cell: { x: number; z: number } | null = null
    let lookIn = 0
    api.events.on('player:target', ({ x, z }) => {
      cell = { x, z }
      lookIn = 0
    })
    api.systems.add({
      id: 'hint',
      phase: 'render',
      run: ({ dt }) => {
        if ((lookIn -= dt) > 0) return
        lookIn = cfg.hintEvery
        const who = players.first
        const on = !!who && !!cell && !push && !api.ui.modalOpen.value && !api.ui.cinema.value && !!target(who, cell.x, cell.z)
        if (hint.value !== on) hint.value = on
      },
    })
    api.ui.slot('hud.bottomRight', () =>
      hint.value ? (
        <ui.Pill>{api.input.device.value === 'touch' ? t('push.hintTouch') : t('push.hint', { key: api.input.keyLabel('player:use') })}</ui.Pill>
      ) : null,
    )
  },
})
