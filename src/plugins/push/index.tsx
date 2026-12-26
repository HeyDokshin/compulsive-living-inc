/**
 * Moving things: hold the action button (the key, the pad's, the mouse or a finger) beside a piece marked `push`
 * in its data and you take hold of it. Against it, it is pushed; away from it, it is pulled along; half a cell at a
 * time. Let go and it comes to rest. It never goes where it couldn't be put (decor's own rules: water, holes, ledges,
 * walls, things, people), nor does who pulls it back into anything.
 *
 * The begin is an ordinary entry of the interaction matrix (`button: 'hold'`). Where the piece is, is decor's:
 * it is always in its place, so a save, a path or the next plugin never sees it in between; only its picture is.
 */
import { definePlugin, signal, t, ui, z, type Entity } from '@sdk'
import { gripAt, leans, slide, type Grip, type Slide } from './slide'
import './strings'

const Config = z.object({
  /** Half a cell at a time. */
  step: z.number().min(0.25).max(1).default(0.5).meta({ label: 'step (blocks)', step: 0.25 }),
  /** Seconds to push or pull a thing one block. */
  pace: z.number().min(0.1).max(3).default(0.75).meta({ label: 'push (s/block)', step: 0.05 }),
  /** Let go between two cells, it settles this many times faster. */
  settle: z.number().min(1).max(10).default(2.5).meta({ step: 0.1 }),
  /** …back into the cell it left, while less than this share of the way is done. */
  turn: z.number().min(0).max(0.35).default(0.3).meta({ step: 0.05 }),
  /** How far from its edge one stands holding it (blocks). */
  gap: z.number().min(0.2).max(0.8).default(0.36).meta({ step: 0.02 }),
  /** One can take hold of it from this far (blocks). */
  arm: z.number().min(0.3).max(1.5).default(0.95).meta({ label: 'arm (blocks)', step: 0.05 }),
  /** One's shoulders stay this far inside its edge (blocks). */
  shoulder: z.number().min(0).max(0.5).default(0.3).meta({ step: 0.02 }),
  /** Who pulls needs this much room behind (blocks, half their width). */
  body: z.number().min(0.1).max(0.5).default(0.28).meta({ step: 0.01 }),
  /** Seconds to step up to it. */
  reach: z.number().min(0.01).max(1).default(0.16).meta({ step: 0.02 }),
  /** Walking against it (or away) counts within this of straight on (a cosine). */
  cone: z.number().min(0).max(1).default(0.5).meta({ step: 0.05 }),
  /** Standing this much higher or lower than it, one can't push it (blocks). */
  level: z.number().min(0).max(1).default(0.5).meta({ step: 0.05 }),
  /** How briskly the legs go (`biped.speed`, 1 = walking). */
  legs: z.number().min(0).max(2).default(0.55).meta({ step: 0.05 }),
  /** The hint is looked at this often (s). */
  hintEvery: z.number().min(0.02).max(1).default(0.15).meta({ label: 'hint every (s)', step: 0.01 }),
})

interface Push extends Grip {
  who: Entity
  thing: Entity
  /** It and what stands on it. */
  moved: Entity[]
  action: string
  /** The mouse or a finger: where it points says whether to push or to pull. */
  pointed: boolean
  slide: Slide
  /** Which way it goes now: 1 pushed, −1 pulled, 0 at rest. */
  way: 1 | -1 | 0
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
    const dir = new api.render.three.Vector3()
    let push: Push | null = null

    const walker = api.walk.walker({ radius: cfg.body, step: 0, drop: 0 })
    /** What `who` would take hold of in that cell, and where they would stand. */
    const target = (who: Entity, x: number, z: number): (Grip & { thing: Entity }) | null => {
      const at = who.transform
      if (!who.player || !at) return null
      const thing = decor.pushable(x, z)
      if (!thing || Math.abs(thing.transform!.y - at.y) > cfg.level) return null
      const grip = gripAt(at.x, at.z, decor.rect(thing), cfg.arm, cfg.gap, cfg.shoulder)
      return grip && { thing, ...grip }
    }

    const end = () => {
      const p = push
      if (!p) return
      push = null
      for (const e of p.moved) api.render.views.offset(e, null)
      if (p.who.biped) {
        p.who.biped.speed = 0
        p.who.biped.grip = null
      }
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
          pointed: ctx.via === 'click',
          slide: { at: 0, back: false, past: 0 },
          way: 0,
          stuck: false,
          from: { x, y, z },
          t: 0,
          unlock: api.control.hold('push:push', { freeze: true }),
        }
      },
    })

    /**
     * Push (1), pull (−1) or just hold it (0): the walking keys or the stick; with none of them, where the mouse
     * or the finger points — at the thing or past it, or behind one's back.
     */
    const wish = (p: Push, at: { x: number; z: number }): 1 | -1 | 0 => {
      const down = (name: string) => Number(api.input.isDown(`player:${name}`))
      const r = down('right') - down('left') + api.input.stick.x
      const u = down('up') - down('down') - api.input.stick.y
      if (Math.hypot(r, u) >= 0.2) {
        api.render.camera.screenToWorldDir(r, u, dir)
        return leans(dir.x, dir.z, p.dx, p.dz, cfg.cone)
      }
      const cell = p.pointed ? api.world.pick(api.input.pointer.x, api.input.pointer.y) : null
      if (!cell) return 0
      const ahead = (cell.x + 0.5 - at.x) * p.dx + (cell.z + 0.5 - at.z) * p.dz
      return ahead > 0 ? 1 : ahead < -cfg.body ? -1 : 0
    }

    /** Is there level room behind for who pulls? Their own thing is ahead of them. */
    const room = (x: number, y: number, z: number) => Math.abs(walker.floorAt(x, z) - y) < 0.1 && walker.inside(x, z) <= 0.02

    /** A step of it begins, if it can. */
    const start = (p: Push, way: 1 | -1, at: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): boolean => {
      const mx = way * p.dx * cfg.step
      const mz = way * p.dz * cfg.step
      if (way < 0 && !room(at.x + mx, to.y, at.z + mz)) return false
      const moved = decor.shift(p.thing, to.x + mx, to.z + mz, p.who)
      if (!moved) return false
      p.moved = moved
      p.way = way
      p.stuck = false
      p.slide.at = 0
      p.slide.back = false
      api.audio.play('core:step_wood', { at: to, volume: 0.5 })
      api.fx.burst('core:dust', { x: to.x - mx, y: to.y + 0.05, z: to.z - mz }, { amount: 0.4 })
      return true
    }

    api.systems.add({
      id: 'push',
      phase: 'update',
      run: ({ dt }) => {
        const p = push
        if (!p) return
        const at = p.who.transform
        const to = p.thing.transform
        if (!at || !to || !api.entities.has(p.thing)) return end()
        const held = api.input.isDown(p.action) && !api.ui.modalOpen.value
        p.t += dt
        const near = Math.min(1, p.t / cfg.reach)

        if (!p.way) {
          if (!held) return end()
          const way = near === 1 ? wish(p, at) : 0
          if (!way) p.stuck = false
          else if (!start(p, way, at, to) && !p.stuck) {
            p.stuck = true
            api.audio.play('ui:close', { at: to })
          }
        }
        let back = 0
        if (p.way) {
          const mx = p.way * p.dx * cfg.step
          const mz = p.way * p.dz * cfg.step
          // let go right away: back where it was, if that is still free
          if (!held && !p.slide.back && p.slide.at < cfg.turn && decor.shift(p.thing, to.x - mx, to.z - mz, p.who)) p.slide.back = true
          const way = p.way
          if (slide(p.slide, dt / (cfg.pace * cfg.step), held, cfg.settle)) {
            p.way = 0
            // straight on, without a stop between two steps
            if (held && !p.slide.back && wish(p, at) === way) {
              place(p, at, to, near, 0)
              const { past } = p.slide
              if (start(p, way, at, to)) {
                p.slide.at = past
                back = way * cfg.step * (past - 1)
              }
            }
          }
          // (gone back, its place is behind what is shown, not ahead of it)
          else back = way * cfg.step * (p.slide.back ? p.slide.at : p.slide.at - 1)
        }
        for (const e of p.moved) api.render.views.offset(e, back || p.way ? back * p.dx : null, 0, back * p.dz)
        place(p, at, to, near, back)
        if (p.who.biped) {
          p.who.biped.speed = p.way ? cfg.legs : 0
          p.who.biped.grip = p.way < 0 ? 'pull' : 'push'
        }
      },
    })
    /** Who holds it: at its edge, where it is shown (`back` along the hands from its place). */
    const place = (p: Push, at: { x: number; y: number; z: number; rotY: number }, to: { x: number; y: number; z: number }, near: number, back: number) => {
      const r = decor.rect(p.thing)
      const bx = p.dx ? (p.dx > 0 ? r.x0 : r.x1) + (back - cfg.gap) * p.dx : p.x
      const bz = p.dz ? (p.dz > 0 ? r.z0 : r.z1) + (back - cfg.gap) * p.dz : p.z
      at.x = p.from.x + (bx - p.from.x) * near
      at.y = p.from.y + (to.y - p.from.y) * near
      at.z = p.from.z + (bz - p.from.z) * near
      at.rotY = Math.atan2(p.dx, p.dz)
    }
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
      phase: 'frame',
      run: ({ dt }) => {
        if ((lookIn -= dt) > 0) return
        lookIn = cfg.hintEvery
        const who = api.entities.player()
        const on = !!who && !!cell && !push && !api.ui.modalOpen.value && !api.ui.cinema.value && !!target(who, cell.x, cell.z)
        if (hint.value !== on) hint.value = on
      },
    })
    api.ui.slot('hud.bottomRight', () =>
      hint.value ? (
        <ui.Pill>
          {api.input.device.value !== 'touch' && <ui.Key>{api.input.keyLabel('player:use')}</ui.Key>}
          {t(api.input.device.value === 'touch' ? 'push.hintTouch' : 'push.hint')}
        </ui.Pill>
      ) : null,
    )
  },
})
