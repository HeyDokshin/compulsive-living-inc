/**
 * Bugs around the player: butterflies on flowers, dragonflies in the air, cicadas on trees, crickets in
 * the grass, pill bugs by rocks, pond skaters on water. Which species appear depends on the place,
 * season, hour and weather (collection plugin). How close one may come depends on the player's gait:
 * standing and sneaking don't scare them, walking does from `walkScareRadius` blocks and running from
 * `runScareRadius` (config): the last step up to a bug is taken sneaking. A missed swing scares the ones
 * around. Bugs are not saved — new ones keep arriving.
 *
 * What one does is in `life.ts`, how it holds itself in `posture.ts`, its legs in `@shared/insectBody`.
 */
import { definePlugin, registerStrings, type Entity, type PluginApi, type Services } from '@sdk'
import { haloSize, makeHalo, type Halo } from '@shared/halo'
import { InsectBody, type InsectObject } from '@shared/insectBody'
import { newInsectPose } from '@shared/insectPose'
import { insectPlan, type Footing, type Steps } from '@shared/insectLegs'
import { nightfall } from '@shared/nightfall'
import { bugFleeMode, bugGaitFor, bugScaleForSpecies, fadeOff, shouldScareBug } from './behavior'
import { Config } from './config'
import { bereft, FLED, frighten, live, newLife, type Around, type BugLife } from './life'
import { hold, type Hold } from './posture'
import { readyBugs } from './ready'
import { bugSpots, PLACES, type Place, type Spot } from './spots'

registerStrings('en', {
  'Поймать сачком': 'Catch with the net',
})

type SpeciesDef = NonNullable<ReturnType<Services['collection:catalog']['get']>>
type Three = PluginApi['render']['three']
type Obj = InstanceType<Three['Object3D']>

/** The light round a bug: one with a lantern of its own is a point of light in a soft glow, a pale moth only glimmers (its wings are to be seen). */
const LANTERN = { core: 1, point: 0.2, soft: 0.5, fall: 2.6 }
/** How far behind its middle a bug has it, and how far before that, towards the lens (blocks). */
const TAIL = 0.12
const BEFORE = 0.2
const PALE = { core: 0, point: 0.2, soft: 0.6, fall: 2.2 }

/** The shade under one that stands: so far apart, so wide (shares of half its length), so little over the ground (blocks). */
const SHADE = { apart: 0.34, wide: 0.72, over: 0.012 }
const SIDES = [1, -1] as const

interface Bug {
  species: SpeciesDef
  obj: Obj
  /** Its body on bones, once the model is there. */
  body: InsectBody | null
  life: BugLife
  hold: Hold
  steps: Steps
  halo: Halo | null
  sways: Spot['sways']
  /** Half as long as it is (blocks, grown). */
  long: number
  host: Entity | null
  grown: number
  scareCooldown: number
}

export default definePlugin({
  id: 'bugs',
  version: '0.2.0',
  description: 'Насекомые: появляются по месту, времени и погоде, ловятся сачком',
  dependsOn: ['items', 'collection'],
  optionalDependsOn: ['terrain', 'garden', 'nature'],

  setup(api) {
    const cfg = api.config.define(Config)
    const T = api.render.three
    const catalog = () => api.services.get('collection:catalog')
    const group = api.render.add(new T.Group(), { cull: true })
    // indoors only the room is drawn
    group.visible = !api.interiors.current
    api.events.on('interior:changed', ({ id }) => void (group.visible = !id))
    const bugs: Bug[] = []
    const player = () => api.entities.player()
    // (they come and go, nothing of them is saved: the island's own chance is not spent on them)
    const rand = () => Math.random()
    const spots = bugSpots(api, cfg, rand)
    const around: Around = {
      cfg,
      rand,
      land: spots.land,
      free: spots.free,
      side: spots.side,
      ring: (x, z) => api.render.water.impulse(x, z, cfg.ringWide, cfg.ringHigh),
    }

    // on a flower, bugs that crawl (#collection:crawlers) walk about it instead of hovering; over water only the winged fly
    const species = api.registry('collection:species')
    readyBugs(api)
    const flies = (s: SpeciesDef, place: Place, winged: boolean) =>
      place === 'air' || (place === 'flowers' && !species.isTagged(s.id, '#collection:crawlers')) || (place === 'water' && winged)

    const spawn = (px: number, pz: number) => {
      const first = Math.floor(rand() * PLACES.length)
      for (let i = 0; i < PLACES.length; i++) {
        const place = PLACES[(first + i) % PLACES.length]!
        const spot = spots.find(place, px, pz)
        if (!spot) continue
        const species = catalog().pick('bug', place, undefined, api.services.find('terrain:zones')?.zoneAt(spot.x, spot.z))
        if (!species) continue
        const rig = api.registry('rigs').get(species.model)
        const def = api.registry('models').get(species.model)?.insect
        const obj = rig ? api.render.models.rig(species.model) : api.render.models.voxel(species.model)
        group.add(obj)
        const wing = rig?.parts.find((p) => p.name === 'wingR')
        const winged = !!wing && !wing.hidden
        const gait = cfg.gaits[bugGaitFor(species.gait, species.flap, winged)]
        const flier = flies(species, place, winged)
        let halo: Bug['halo'] = null
        if (species.glow) {
          halo = makeHalo(api.render, species.glow.color, species.glow.pulse ? LANTERN : PALE)
          group.add(halo)
        }
        const size = bugScaleForSpecies(cfg.scale, species.size) * (rig?.scale ?? 1)
        const long = def ? (def.size[0] / 2) * size : 0
        const life = newLife(
          {
            place,
            gait,
            flier,
            cased: !!wing?.hidden,
            wide: (def ? insectPlan(def).wide : 0) * size,
            long,
            on: spot.on,
            trunk: spot.trunk,
            rock: spot.rock,
            around: spot.host ? { x: spot.host.transform!.x, z: spot.host.transform!.z } : { x: spot.x, z: spot.z },
            mode: bugFleeMode({
              winged: !!wing,
              curls: !!def?.bones.some((b) => b.name === 'shell' || (b.name === 'ring0' && !def.legs.some((l) => l.use === 'soft'))),
              hops: gait.hop > 0,
              rows: place === 'water' && !flier,
            }),
          },
          spot,
          around,
        )
        bugs.push({
          species,
          obj,
          body: null,
          life,
          // (they face every way: no two beat together)
          hold: { pose: newInsectPose(), beat: spot.heading * 3 },
          steps: gait.steps,
          halo,
          sways: spot.sways,
          long,
          host: spot.host,
          grown: 0,
          scareCooldown: cfg.scareCooldown,
        })
        if (spot.host) spots.taken.add(spot.host)
        return
      }
    }

    const leaveHost = (b: Bug) => {
      if (b.host) spots.taken.delete(b.host)
      b.host = null
    }
    const remove = (b: Bug) => {
      b.obj.removeFromParent()
      ;(b.obj.userData as { dispose?: () => void }).dispose?.()
      if (b.halo) {
        b.halo.removeFromParent()
        b.halo.material.dispose()
      }
      leaveHost(b)
      const i = bugs.indexOf(b)
      if (i >= 0) bugs.splice(i, 1)
    }
    const clear = () => {
      for (const b of [...bugs]) remove(b)
    }
    api.events.on('session:started', clear)
    api.events.on('world:generated', clear)
    api.events.on('entity:despawned', ({ entity }) => {
      for (const b of bugs) {
        if (b.host !== entity) continue
        const p = player()?.transform
        leaveHost(b)
        b.sways = null
        bereft(b.life, spots.ground, p?.x ?? b.life.x, p?.z ?? b.life.z)
      }
    })
    api.onDispose(clear)

    const flee = (b: Bug) => {
      if (b.life.fled > 0) return
      b.scareCooldown = cfg.scareCooldown
      const p = player()?.transform
      frighten(b.life, p?.x ?? b.life.x, p?.z ?? b.life.z)
      if (b.life.mode === 'curl') return
      leaveHost(b)
    }

    // --- net -------------------------------------------------------------------------------------
    const inReach = (ctx: { actor: Entity; x: number; z: number }) => {
      const t = ctx.actor.transform!
      // the net sweeps the arc in front of the actor and around the target cell (generous for fluttering butterflies)
      const fx = t.x + Math.sin(t.rotY) * 1.05
      const fz = t.z + Math.cos(t.rotY) * 1.05
      let best: Bug | null = null
      let bestD = cfg.netReach
      for (const b of bugs) {
        const { x, y, z, fled, mode } = b.life
        if (fled > 0.45 && mode !== 'curl') continue
        if (y - t.y > 3.4 || y - t.y < -1.4) continue
        const dSwing = Math.hypot(x - fx, z - fz)
        const dCell = Math.hypot(x - (ctx.x + 0.5), z - (ctx.z + 0.5))
        const dSelf = Math.hypot(x - t.x, z - t.z)
        const d = Math.min(dSwing, dCell, dSelf <= 1.35 ? dSelf : Infinity)
        if (d < bestD) ((best = b), (bestD = d))
      }
      return best
    }
    const interactions = api.registry('interactions')
    interactions.register({
      id: 'bugs:catch',
      tool: '#core:nets',
      priority: 40,
      label: 'Поймать сачком',
      sound: 'core:swing',
      when: (ctx) => !!inReach(ctx),
      run: (ctx) => {
        const b = inReach(ctx)
        if (!b) return false
        remove(b)
        catalog().celebrate(ctx.actor, b.species.id, { x: b.life.x, y: b.life.y - 1, z: b.life.z })
      },
    })
    // A miss scares bugs nearby.
    api.events.on('interaction:performed', ({ ctx, id }) => {
      // a net swung at nothing, whoever's net it is
      if (!interactions.isTagged(id, '#core:net_swings')) return
      const t = ctx.actor.transform
      if (!t) return
      for (const b of bugs) if (Math.hypot(b.life.x - t.x, b.life.z - t.z) < cfg.missScareRadius) flee(b)
    })

    // --- per frame -------------------------------------------------------------------------------
    let spawnIn = 0
    const scare = { runRadius: 0, walkRadius: 0 }
    api.systems.add({
      id: 'bugs',
      outdoors: true, // the island waits while you're in a room
      phase: 'render',
      run: ({ dt }) => {
        const p = player()
        if (!p || dt <= 0) return
        const { x, z } = p.transform
        if ((spawnIn -= dt) <= 0) {
          spawnIn = cfg.spawnEvery
          if (bugs.length < cfg.maxBugs) spawn(x, z)
        }
        // how far the player's steps carry: running scares from runScareRadius, walking from walkScareRadius, sneaking never
        scare.runRadius = cfg.runScareRadius
        scare.walkRadius = cfg.walkScareRadius
        for (let i = bugs.length - 1; i >= 0; i--) {
          const b = bugs[i]!
          const { life } = b
          if (b.scareCooldown > 0) b.scareCooldown = Math.max(0, b.scareCooldown - dt)
          const dist = Math.hypot(life.x - x, life.z - z)
          if (dist > cfg.radius * 1.5 || (life.life < 0 && dist > 8)) {
            remove(b)
            continue
          }
          if (!(life.fled > 0) && shouldScareBug(life.x, life.z, x, z, p.player?.gait, scare, b.scareCooldown)) flee(b)
          if (live(life, dt, around)) remove(b)
          else show(b, dt)
        }
      },
    })

    // (one in the air is held up by nothing: its height is its own)
    const air: Footing & { y: number } = { curve: 0, y: 0, height: () => air.y }
    const leans = { x: 0, z: 0 }
    const show = (b: Bug, dt: number) => {
      const { life, obj } = b
      b.grown = Math.min(1, b.grown + dt / cfg.growIn)
      const big =
        bugScaleForSpecies(cfg.scale, b.species.size) * b.grown * (2 - b.grown) * (life.fled > 0 && life.mode !== 'curl' ? fadeOff(life.fled, FLED) : 1)
      const def = api.registry('models').get(b.species.model)?.insect
      const rig = api.registry('rigs').get(b.species.model)
      const scale = big * (rig?.scale ?? 1)
      const pose = hold(b.hold, life, b.species.flap, scale, dt, cfg)
      if (!b.body && def && InsectBody.ready(obj as unknown as InsectObject, def)) b.body = new InsectBody(obj as unknown as InsectObject, def, rig)
      air.y = life.y
      if (b.body) b.body.show(pose, dt, life.flying ? air : life.on, b.steps, life.flying ? null : life.trunk)
      else {
        obj.position.set(life.x, life.y + pose.high, life.z)
        obj.rotation.set(0, life.heading - Math.PI / 2, 0)
        obj.scale.setScalar(scale)
      }
      if (b.sways && pose.spread < 1) {
        // the flower rocks in the wind with what sits on it
        const { x, y, z, rotY } = b.sways
        api.render.weather.lean(x, z, rotY, life.y - y, leans)
        obj.position.x += leans.x * (1 - pose.spread)
        obj.position.z += leans.z * (1 - pose.spread)
      }
      if (life.on === spots.ground && !life.flying) {
        // where it touches the ground: two spots of shade, before and behind
        const high = Math.max(0, 1 - pose.high * 3)
        const along = b.long * SHADE.apart
        const [dx, dz] = [Math.sin(life.heading) * along, Math.cos(life.heading) * along]
        for (const side of SIDES)
          api.render.ground.shade(
            life.x + dx * side,
            life.on.height(life.x, life.z) + SHADE.over,
            life.z + dz * side,
            b.long * SHADE.wide * b.grown,
            cfg.shade * high * b.grown,
          )
      }
      if (b.halo) glow(b, b.halo, big, life.y + pose.high)
    }

    const toLens = new T.Vector3()
    const glow = (b: Bug, halo: Halo, size: number, y: number) => {
      const g = b.species.glow!
      const { x, z, heading, t } = b.life
      const pulse = g.pulse ? 0.55 + 0.45 * Math.sin(t * 3.1) : 1
      // (a lantern is at the tail, and before it: inside the body it would not be seen; the rest glimmer all over)
      const back = g.pulse ? TAIL * (size / cfg.scale) : 0
      const at = halo.position
      at.set(x - Math.sin(heading) * back, y + (g.pulse ? 0.03 : 0.12), z - Math.cos(heading) * back)
      if (g.pulse) at.add(toLens.copy(api.render.camera.camera.position).sub(at).setLength(BEFORE))
      halo.material.opacity = Math.min(1, cfg.glow * nightfall(api.time.sunHour) * pulse * (size / cfg.scale))
      halo.scale.setScalar(haloSize(g.size * cfg.haloScale, cfg.haloMost, api.render.camera.halfHeight))
      halo.visible = halo.material.opacity > 0.01 && api.render.inView(x, y, z, 1)
    }

    api.commands.register({
      name: 'bugs',
      description: 'Насекомые рядом',
      run: () =>
        bugs
          .map(
            ({ species, life }) =>
              `${species.name} (${life.place}) @ ${life.x.toFixed(1)},${life.y.toFixed(1)},${life.z.toFixed(1)}${life.fled > 0 ? ' убегает' : ''}`,
          )
          .join('\n') || 'рядом никого',
    })
  },
})
