/**
 * Items in the world and in pockets:
 * - `inventory` component + the `items:inventory` service other plugins use (add, remove, equip, drop…)
 * - pockets window (I / Tab), the tools in the dock (a tap takes one, again puts it away), the held
 *   thing's pill (when it is not a tool), cycling tools (R), dropping (G)
 * - items on the ground (`item` component), picked up through the interaction matrix
 * - the held item appears in the character's hand
 * - shells washed up on beaches
 */
import {
  FinishSchema,
  type Finish,
  registerStrings,
  t as tr,
  definePlugin,
  signal,
  ui,
  z,
  type Entity,
  type EntityOf,
  type PluginApi,
  type ReadonlySignal,
  type RegistryEntry,
  type Signal,
  seededRandom,
} from '@sdk'
import { refinish, addItems, countItems, createInventory, heldItem, moveSlot, removeItems, takeFromSlot, type Inventory, type Stack } from './inventory'
import { heldPlace } from './held'
import grid from './assets/grid.svg'
import gridSmall from './assets/grid-24.svg'

registerStrings('en', {
  'Новое в карманах': 'New in your pockets',
  Подобрать: 'Pick up',
  Карманы: 'Pockets',
  'Нажмите на предмет, чтобы выбрать; на другую ячейку — чтобы переложить. Правый клик — взять в руки.':
    'Click an item to select it, then another slot to move it. Right-click to hold.',
  'Коснитесь предмета, чтобы выбрать; другой ячейки — чтобы переложить.': 'Tap an item to select it, then tap another slot to move it.',
  'B — выбрать, на другой ячейке — переложить. X — взять в руки.': 'Press B to select, then B on another slot to move. Press X to hold.',
  Выбросить: 'Drop',
  'Убрать из рук': 'Put away',
  'В руки': 'Hold',
  'Карманы полны': 'Your pockets are full',
  'Здесь ничего не положить': 'You can’t put anything here',
})

export type { Inventory, Stack } from './inventory'

/** Something more to do with an item in the pockets: a button beside "В руки". */
export interface ItemAction extends RegistryEntry {
  label(): string
  when(actor: Entity, id: string): boolean
  run(actor: Entity, id: string): void
}

declare module '@sdk' {
  interface Registries {
    'items:actions': ItemAction
  }
  interface Components {
    inventory?: Inventory
    /** An item stack lying on the ground. */
    item?: Stack & { dropped?: boolean }
  }
  interface Services {
    'items:inventory': InventoryService
    'items:held': HeldService
  }
  interface GameHooks {
    /** Something new comes into pockets (bought, made, given — `fresh`): return another id to give instead (a rare version). */
    'items:fresh': { value: string; ctx: { actor: Entity } }
  }
  interface GameEvents {
    'items:changed': { actor: Entity }
    /** Found or gathered (not bought, crafted into place or taken from a chest). */
    'items:picked': { actor: Entity; id: string; count: number }
  }
}

/** The thing in someone's hand, for the plugin whose tool it is (a rod bends, a line starts at its tip). */
export interface HeldService {
  /** Lean the held thing this much more (radians, forward is positive) until told otherwise; 0 — as it is carried. */
  lean(actor: Entity, radians: number): void
  /** Where the far end of the held thing is in the world, written into `out`; false when nothing is drawn in the hand. */
  tip(actor: Entity, out: { x: number; y: number; z: number }): boolean
}

export interface InventoryService {
  of(actor: Entity): Inventory | undefined
  /** Returns how many did NOT fit. Shows a toast unless `quiet`; `moved` = it was theirs already (not a find). */
  add(actor: Entity, id: string, count?: number, opts?: { quiet?: boolean; moved?: boolean; finish?: Finish; fresh?: boolean }): number
  /** As `add`, for what must not be lost: what doesn't fit is laid down beside them. */
  give(actor: Entity, id: string, count?: number, opts?: { quiet?: boolean; moved?: boolean; finish?: Finish; fresh?: boolean }): void
  /** Leave one stack at the actor's feet and put the new item directly in its slot. */
  exchange(actor: Entity, slot: number, id: string): boolean
  takeHeld(actor: Entity, id: string): Stack | null
  take(actor: Entity, index: number, count: number): Stack | null
  finish(actor: Entity, index: number, value: Finish | undefined, pay: () => boolean, store?: (s: Stack) => void): ReturnType<typeof refinish>
  remove(actor: Entity, id: string, count?: number): number
  count(actor: Entity, id: string): number
  held(actor: Entity): string | null
  equip(actor: Entity, slot: number | null): void
  cycleTools(actor: Entity, dir: 1 | -1): void
  /** The n-th tool in the pockets (0-based, as the dock shows them) into the hands; again — hands empty. */
  pickTool(actor: Entity, n: number): void
  /** Drop from a slot onto the cell in front of the actor. */
  drop(actor: Entity, slot: number, count?: number): Entity | null
  spawnDrop(id: string, count: number, x: number, y: number, z: number, finish?: Finish): Entity
  /** Bumps on every change — read it in UI components to re-render. */
  readonly version: ReadonlySignal<number>
}

/** What furniture not yet set out looks like (`ItemDef.ground.parcel`). */
const PARCEL = 'items:parcel'

const Kit = z.array(z.object({ id: z.string(), count: z.number().int().min(1) }))

const Config = z.object({
  pocketSize: z.number().int().min(1).max(60).default(20).meta({ label: 'pocket slots', step: 1 }),
  /** Entities spawned with this component get pockets and the starting kit. */
  giveTo: z.string().default('player'),
  startingKit: Kit.default([
    { id: 'core:shovel', count: 1 },
    { id: 'core:axe', count: 1 },
    { id: 'core:net', count: 1 },
    { id: 'core:fishing_rod', count: 1 },
    { id: 'core:watering_can', count: 1 },
    { id: 'landscaping:big_shovel', count: 1 },
    { id: 'balloons:slingshot', count: 1 },
    { id: 'core:apple', count: 3 },
  ]),
  /** What the starting kit was before islands kept track of it: islands from then get what has been added since. */
  legacyKit: z.array(z.string()).default(['core:shovel', 'core:axe', 'core:net', 'core:fishing_rod', 'core:watering_can', 'core:apple']),
  shells: z.number().int().min(0).max(100).default(12).meta({ label: 'shells on beaches', step: 1 }),
  pickupToasts: z.boolean().default(true).meta({ label: 'pickup toasts' }),
  heldScale: z.number().min(0.2).max(3).default(1.2).meta({ label: 'held item scale', step: 0.05 }),
  /** Things that aren't tools and don't say how big they are held, times `heldScale`. */
  smallScale: z.number().min(0.1).max(2).default(0.45).meta({ label: 'held small things', step: 0.05 }),
  /** A parcel in the hands, times `heldScale` (it is half a block wide at 1). */
  parcelScale: z.number().min(0.2).max(2).default(0.7).meta({ label: 'held parcel scale', step: 0.05 }),
  /** Seconds a thing in the hand takes to turn (to work with it, to be shown). */
  heldTurn: z.number().min(0.01).max(1).default(0.12).meta({ label: 'held turn (s)', step: 0.01 }),
  /** Tilt that stands a thing upright in a raised hand: on a skinned character, on a rig. */
  shownTilt: z.number().default(1.85).meta({ step: 0.05 }),
  shownTiltRig: z.number().default(2.9).meta({ step: 0.05 }),
  /** Seconds between glints on items lying nearby (0 = none). */
  glintEvery: z.number().min(0.2).max(30).default(1.4).meta({ label: 'glint every (s)', step: 0.1 }),
})
type Config = z.infer<typeof Config>

export default definePlugin({
  id: 'items',
  version: '0.1.1',
  description: 'Предметы: карманы, предметы на земле, подбор, в руках',
  optionalDependsOn: ['onboarding'],

  setup(api) {
    const cfg = api.config.define(Config)
    const items = api.registry('items')
    /** The model seen on the ground and in the hands: the item's own, or a parcel for things set out somewhere. */
    const shownModel = (id: string) => {
      const def = items.get(id)
      return def?.ground?.parcel ? PARCEL : def?.model
    }
    const version = signal(0)
    const changed = (actor: Entity) => {
      version.value++
      api.events.emit('items:changed', { actor })
    }
    // Pockets can also appear without going through the service (restored from a save, spawned):
    // refresh the UI then too.
    api.events.on('session:started', () => void version.value++)
    api.events.on('entity:spawned', ({ entity }) => entity.inventory && void version.value++)
    const maxStack = (id: string) => items.get(id)?.stack ?? 10
    const nameOf = (id: string) => tr(items.get(id)?.name ?? id)

    api.components.define(
      'inventory',
      z.object({
        slots: z.array(z.object({ finish: FinishSchema.optional(), id: z.string(), count: z.number().int().min(1) }).nullable()),
        equipped: z.number().int().nullable().default(null),
      }),
    )
    api.components.define(
      'item',
      z.object({ finish: FinishSchema.optional(), id: z.string(), count: z.number().int().min(1).default(1), dropped: z.boolean().optional() }),
    )

    // Pockets + starting kit for the configured component (the player).
    api.hooks.tap('entity:beforeSpawn', (comps) => {
      const c = comps as Record<string, unknown>
      if (c[cfg.giveTo] === undefined || c.inventory) return comps
      const inv = createInventory(cfg.pocketSize)
      for (const k of cfg.startingKit) addItems(inv, k.id, k.count, maxStack(k.id))
      return { ...comps, inventory: inv }
    })
    // Things added to the starting kit later reach islands made before (once each): kept with the island.
    let kitGiven = new Set<string>()
    api.save.register<{ kit: string[] }>({
      version: 1,
      save: () => ({ kit: [...kitGiven] }),
      load: (d) => void (kitGiven = new Set(d.kit)),
    })
    api.events.on('session:started', ({ loaded }) => {
      // a new island: its owner was just given the whole kit
      if (!loaded) return void (kitGiven = new Set(cfg.startingKit.map((k) => k.id)))
      if (!api.save.hasData) kitGiven = new Set(cfg.legacyKit)
      const owner = [...api.entities.query(cfg.giveTo as 'player', 'inventory')][0]
      if (!owner) return
      for (const k of cfg.startingKit) {
        if (kitGiven.has(k.id) || !items.has(k.id)) continue
        if (service.count(owner, k.id) === 0) {
          if (service.add(owner, k.id, k.count, { quiet: true }) === k.count) continue // no room: next time
          void api.ui.itemIcon(k.id).then((icon) => api.ui.toast(`${tr('Новое в карманах')}: ${nameOf(k.id)}`, { icon }))
        }
        kitGiven.add(k.id)
      }
    })
    api.hooks.tap('interaction:held', (held, { actor }) => (actor.inventory ? heldItem(actor.inventory) : held))

    const front = (actor: Entity) => {
      const t = actor.transform!
      return { x: Math.floor(t.x + Math.sin(t.rotY) * 0.9), z: Math.floor(t.z + Math.cos(t.rotY) * 0.9) }
    }

    const service: InventoryService = {
      version,
      of: (a) => a.inventory,
      add(actor, idAsked, count = 1, opts) {
        if (!actor.inventory) return count
        // something new to the island (bought, made, given): plugins may turn it into something rarer
        // (it needs a slot of its own then: without one nothing is rolled for)
        const id = opts?.fresh && actor.inventory.slots.includes(null) ? api.hooks.run('items:fresh', idAsked, { actor }) : idAsked
        if (!items.has(id)) api.log.warn(`unknown item "${id}"`)
        const left = addItems(actor.inventory, id, count, maxStack(id), opts?.finish)
        const got = count - left
        if (got > 0) {
          changed(actor)
          // quiet = moved around (a chest, a shop, a reward), not found or gathered
          if (!opts?.quiet && !opts?.moved) {
            api.events.emit('items:picked', { actor, id, count: got })
            api.deeds.did('pick', { actor, id, of: 'items', count: got })
          }
          if (!opts?.quiet && cfg.pickupToasts) {
            void api.ui.itemIcon(id).then((icon) => api.ui.toast(`${nameOf(id)}${got > 1 ? ` ×${got}` : ''}`, { icon }))
          }
        }
        return left
      },
      give(actor, id, count = 1, opts) {
        const left = service.add(actor, id, count, opts)
        const t = actor.transform
        if (left <= 0 || !t) return
        const e = service.spawnDrop(id, left, t.x, t.y, t.z, opts?.finish)
        if (opts?.quiet || opts?.moved) e.item!.dropped = true
      },
      exchange(actor, slot, id) {
        const inv = actor.inventory,
          t = actor.transform,
          old = inv?.slots[slot]
        if (!inv || !old || !t || !items.has(id)) return false
        const drop = service.spawnDrop(old.id, old.count, t.x, t.y, t.z, old.finish)
        drop.item!.dropped = true
        if (inv.equipped === slot) inv.equipped = null
        inv.slots[slot] = { id, count: 1 }
        changed(actor)
        return true
      },
      takeHeld(actor, id) {
        const i = actor.inventory?.equipped
        return i !== null && i !== undefined && actor.inventory?.slots[i]?.id === id ? service.take(actor, i, 1) : null
      },
      take(actor, index, count) {
        const s = actor.inventory && count > 0 ? takeFromSlot(actor.inventory, index, count) : null
        if (s) changed(actor)
        return s
      },
      finish(actor, index, value, pay, store) {
        const r = actor.inventory ? refinish(actor.inventory, index, value, pay, store) : 'unchanged'
        if (r === 'done') changed(actor)
        return r
      },
      remove(actor, id, count = 1) {
        if (!actor.inventory) return 0
        const n = removeItems(actor.inventory, id, count)
        if (n) changed(actor)
        return n
      },
      count: (actor, id) => (actor.inventory ? countItems(actor.inventory, id) : 0),
      held: (actor) => (actor.inventory ? heldItem(actor.inventory) : null),
      equip(actor, slot) {
        const inv = actor.inventory
        if (!inv) return
        const next = slot !== null && inv.slots[slot] ? slot : null
        if (next !== inv.equipped) api.audio.play('core:equip')
        inv.equipped = next
        changed(actor)
      },
      cycleTools(actor, dir) {
        const inv = actor.inventory
        if (!inv) return
        // Cycle through tool slots and empty hands.
        const order: Array<number | null> = [null]
        inv.slots.forEach((s, i) => s && items.isTagged(s.id, '#core:tools') && order.push(i))
        const at = Math.max(0, order.indexOf(inv.equipped))
        const next = order[(at + dir + order.length) % order.length]!
        service.equip(actor, next)
        const id = heldItem(inv)
        if (id) void api.ui.itemIcon(id).then((icon) => api.ui.toast(nameOf(id), { icon, ms: 900 }))
      },
      pickTool(actor, n) {
        const inv = actor.inventory
        if (!inv) return
        let seen = 0
        for (let i = 0; i < inv.slots.length; i++) {
          const s = inv.slots[i]
          if (!s || !items.isTagged(s.id, '#core:tools')) continue
          if (seen++ === n) return service.equip(actor, inv.equipped === i ? null : i)
        }
      },
      drop(actor, slot, count) {
        const inv = actor.inventory
        const s = inv?.slots[slot]
        if (!inv || !s) return null
        let { x, z } = front(actor)
        let y = api.world.surfaceY(x, z)
        const top = api.world.getBlock(x, y - 1, z)
        const t = actor.transform!
        if (
          y <= 0 ||
          Math.abs(y - t.y) > 1 ||
          api.registry('blocks').isTagged(top, '#core:liquid') ||
          api.world.isSolid(x, y, z) ||
          api.hooks.run('place:blocked', false, { x, y, z })
        ) {
          x = Math.floor(t.x)
          z = Math.floor(t.z)
          y = t.y
        }
        // nowhere to put it down (weeds underfoot too): it stays in the pockets
        if (api.hooks.run('place:blocked', false, { x, y: Math.floor(y), z })) {
          api.ui.toast(tr('Здесь ничего не положить'))
          return null
        }
        const taken = takeFromSlot(inv, slot, count ?? s.count)!
        changed(actor)
        api.audio.play('core:drop', { at: { x: x + 0.5, z: z + 0.5 } })
        api.fx.burst('core:dust', { x: x + 0.5, y, z: z + 0.5 }, { amount: 0.75 })
        const e = service.spawnDrop(taken.id, taken.count, x + 0.5, y, z + 0.5, taken.finish)
        e.item!.dropped = true
        return e
      },
      spawnDrop(id, count, x, y, z, finish) {
        const def = items.get(id)
        const model = shownModel(id)
        return api.entities.spawn('items:drop', {
          name: def?.name ?? id,
          transform: { x, y, z, rotY: api.random() * Math.PI * 2 },
          item: { id, count, finish },
          model: model
            ? { finish, shape: 'voxel', ref: model, palette: def?.palette, size: [1, 1, 1], color: '#ccc', anchor: 'bottom' }
            : { finish, shape: 'box', size: [0.3, 0.3, 0.3], color: def?.icon?.color ?? '#ccc', anchor: 'bottom' },
        })
      },
    }
    api.services.provide('items:inventory', service)
    api.createRegistry<ItemAction>('items:actions')

    // --- interactions --------------------------------------------------------------------
    const interactions = api.registry('interactions')
    interactions.register({
      id: 'items:pickup',
      entity: 'item',
      priority: 100,
      anim: 'pickup',
      sound: 'core:pickup',
      particles: 'core:sparkle',
      label: (ctx) => `${tr('Подобрать')}: ${nameOf(ctx.target!.item!.id)}`,
      run: (ctx) => {
        const target = ctx.target!
        const it = target.item!
        const left = service.add(ctx.actor, it.id, it.count, { moved: it.dropped, finish: it.finish })
        if (left === it.count) {
          api.ui.toast(tr('Карманы полны'))
          return false
        }
        if (left > 0) it.count = left
        else api.entities.despawn(target)
      },
    })

    // --- input ----------------------------------------------------------------------------
    const owners = api.entities.query('inventory', cfg.giveTo as 'inventory')
    const owner = () => {
      for (const e of owners) return e
      return undefined
    }
    const pocketsKey = api.input.action('pockets', ['KeyI', 'Tab', 'Pad3'], 'Карманы')
    const cycleKey = api.input.action('cycleTool', ['KeyR', 'Pad5'], 'Сменить инструмент')
    const cycleBackKey = api.input.action('cycleToolBack', ['Pad4'])
    const dropKey = api.input.action('drop', ['KeyG'], 'Выбросить из рук')
    api.input.on(pocketsKey, () => api.ui.toggle('items:pockets'))
    api.input.on(cycleKey, () => !api.ui.modalOpen.value && withOwner((a) => service.cycleTools(a, 1)))
    api.input.on(cycleBackKey, () => !api.ui.modalOpen.value && withOwner((a) => service.cycleTools(a, -1)))
    // 1…9: the tools in the dock's order (the same key again puts it away)
    for (let n = 1; n <= 9; n++) {
      const key = api.input.action(`tool${n}`, [`Digit${n}`], n === 1 ? 'Инструмент из дока (1…9)' : undefined)
      api.input.on(key, () => !api.ui.modalOpen.value && withOwner((a) => service.pickTool(a, n - 1)))
    }
    api.input.on(dropKey, () => {
      if (api.ui.modalOpen.value) return
      withOwner((a) => {
        const inv = a.inventory!
        if (inv.equipped === null) return api.ui.toast('В руках ничего нет')
        service.drop(a, inv.equipped, 1)
      })
    })
    function withOwner(fn: (a: Entity) => void) {
      const a = owner()
      if (a) fn(a)
    }

    // --- UI -------------------------------------------------------------------------------
    const selected = signal<number | null>(null)
    api.ui.window({
      id: 'items:pockets',
      key: pocketsKey,
      get title() {
        return tr('Карманы')
      },
      component: () => <Pockets api={api} service={service} owner={owner} selected={selected} />,
    })
    api.ui.slot('hud.bottomRight', () => <HeldHud api={api} service={service} owner={owner} />, { order: -10 })
    api.ui.slot('hud.dock', () => <DockTools api={api} service={service} owner={owner} />, { order: 10 })
    api.ui.slot(
      'hud.dock',
      // (a gamepad has a button of its own for it)
      () =>
        api.input.device.value === 'gamepad' ? null : (
          <ui.DockButton
            title={`${tr('Карманы')} (${api.input.keyLabel('items:pockets')})`}
            extra
            place="pockets"
            onClick={() => api.ui.toggle('items:pockets')}
          >
            <img class="cl-icon cl-icon-lg" src={grid} width={32} height={32} alt="" />
            <img class="cl-icon cl-icon-sm" src={gridSmall} width={24} height={24} alt="" />
          </ui.DockButton>
        ),
      { order: 30 },
    )

    api.commands.register({
      name: 'give',
      description: 'Дать предмет игроку: give core:apple 5',
      usage: '<item id> [count]',
      run: ([id, n]) => {
        const a = owner()
        if (!a) throw new Error('no one to give to')
        if (!id || !items.has(id)) throw new Error(`unknown item "${id}". Items: ${items.ids().join(', ')}`)
        const left = service.add(a, id, Number(n ?? 1))
        return left ? `не поместилось: ${left}` : 'ok'
      },
    })
    api.commands.register({
      name: 'items',
      description: 'Список предметов (или с тегом: items #core:tools)',
      usage: '[#tag]',
      run: ([tag]) => (tag ? items.tagged(tag) : items.all()).map((i) => `${i.id.padEnd(22)} ${i.name}  ×${i.stack}`).join('\n'),
    })

    // --- held item in the hand -----------------------------------------------------------
    type Holder = {
      id: string | null
      finish?: Finish
      obj?: InstanceType<PluginApi['render']['three']['Object3D']>
      /** The tilt it is carried or worked with, eased; a plugin's lean is added on top at once. */
      tilt: number
      /** How far its far end is from the fist, along the thing (rig units); known once the model is. */
      reach?: number
    }
    const holders = new WeakMap<object, Holder>()
    const leans = new WeakMap<Entity, number>()
    const tipAt = new api.render.three.Vector3()
    api.services.provide('items:held', {
      lean: (actor, radians) => {
        leans.set(actor, radians)
        // Fishing reads the tip immediately after changing the angle.
        const h = actor.view && holders.get(actor.view)
        if (h?.obj) h.obj.rotation.x = h.tilt + radians
      },
      tip(actor, out) {
        const h = actor.view && holders.get(actor.view)
        if (!h?.obj || h.reach === undefined || !h.obj.visible) return false
        h.obj.updateWorldMatrix(true, false)
        h.obj.localToWorld(tipAt.set(0, h.reach, 0))
        out.x = tipAt.x
        out.y = tipAt.y
        out.z = tipAt.z
        return true
      },
    })
    /** How the thing in someone's hand is tilted now: to work with it, shown to everyone, or carried. */
    const tiltOf = (e: Entity, id: string): number => {
      if (shownModel(id) === PARCEL) return 0
      const held = items.get(id)?.held
      const act = e.biped?.action?.name
      const skinned = api.render.models.skinned(e.view!) !== null
      if (act === 'present') return skinned ? cfg.shownTilt : cfg.shownTiltRig
      if (skinned && held?.use !== undefined && act !== undefined && act === (held.anim ?? 'swing')) return held.use
      return held?.tilt ?? 0
    }
    const heldViews = api.entities.query('inventory', 'view')
    api.systems.add({
      id: 'heldModel',
      phase: 'render',
      after: ['characters:biped'], // in the hand as it is posed now
      run: ({ dt }) => {
        for (const e of heldViews) {
          const id = heldItem(e.inventory)
          const h = holders.get(e.view) ?? { id: null, tilt: 0 }
          // both hands are on something else
          if (h.obj) h.obj.visible = !e.biped?.grip
          const finish = e.inventory.equipped === null ? undefined : e.inventory.slots[e.inventory.equipped]?.finish
          if (h.id === id && h.finish === finish && (h.obj || !id)) {
            if (h.obj && id) {
              h.tilt += (tiltOf(e, id) - h.tilt) * (1 - Math.exp(-dt / cfg.heldTurn))
              h.obj.rotation.x = h.tilt + (leans.get(e) ?? 0)
            }
            continue
          }
          h.obj?.removeFromParent()
          h.obj = undefined
          h.reach = undefined
          h.id = id
          h.finish = finish
          holders.set(e.view, h)
          const hand = e.view.getObjectByName('armR')
          const model = id ? shownModel(id) : undefined
          if (!hand || !model) continue
          const T = api.render.three
          // a parcel is held upright at its own size, not by the grip or tilt of the thing inside
          const hold = model === PARCEL ? { turn: 0, scale: cfg.parcelScale, grip: undefined } : items.get(id!)?.held
          const holder = new T.Group()
          holder.name = 'held'
          // The arm lives in rig voxel space (arm → body → scaled rig root): undo the rig scale so the
          // item keeps its own size (models are 1/16 block per voxel), times `heldScale`.
          const rigScale = hand.parent?.parent?.scale.x ?? 1 / 12
          const own = hold?.scale ?? 1
          const size = own === 1 && !items.isTagged(id!, '#core:tools') ? cfg.smallScale : own
          const scale = ((1 / 16) * cfg.heldScale * size) / rigScale
          holder.position.set(0, -3.4, 0.4) // the fist, at the end of the arm
          h.tilt = tiltOf(e, id!)
          holder.rotation.set(h.tilt + (leans.get(e) ?? 0), hold?.turn ?? 0, 0)
          const obj = api.render.models.voxel(model, { finish, scale, palette: items.get(id!)?.palette })
          holder.add(obj)
          // Put the grip in the fist (e.g. a shovel by the top of its handle), whatever grid the model is drawn on.
          const grip = hold?.grip
          void api.render.models.info(model).then((info) => {
            if (!info) return
            const place = heldPlace(grip, info, scale)
            obj.scale.setScalar(place.size)
            obj.position.set(place.x, place.y, place.z)
            // (still this thing in this hand: the model's size came a moment later)
            if (h.obj === holder) h.reach = place.reach
          })
          hand.add(holder)
          h.obj = holder
        }
      },
    })

    // Ground items: a gentle breathing and an occasional glint so they read as "pick me up".
    let time = 0
    let glintIn = 1
    const drops = api.entities.query('item', 'view')
    // Tall things (tools) lie down on the ground instead of standing like posts.
    const laid = new WeakSet<object>()
    const layDown = (e: Entity) => {
      laid.add(e.view!)
      const def = items.get(e.item!.id)
      if (!def?.model || def.ground?.lie === false || def.ground?.parcel) return
      const view = e.view!
      void api.render.models.info(def.model).then((info) => {
        const inner = view.children[0]
        if (!info || !inner) return
        const [sx, sy, sz] = info.size
        const tall = sy >= 1.6 * Math.max(sx, sz)
        if (!(def.ground?.lie ?? tall)) return
        // rotate about the bottom center: height runs along x, width becomes thickness
        inner.rotation.z = Math.PI / 2
        inner.position.set((sy / 2) * info.scale, (sx / 2) * info.scale, 0)
      })
    }
    api.systems.add({
      id: 'groundBob',
      phase: 'render',
      run: ({ dt }) => {
        time += dt
        glintIn -= dt
        const glintNow = glintIn <= 0
        if (glintNow) glintIn = cfg.glintEvery * (0.6 + Math.random() * 0.8)
        // One pass: bob every drop; pick a random nearby one for the glint (reservoir sampling).
        const c = api.render.camera.target
        let pick: EntityOf<typeof drops> | undefined
        let seen = 0
        for (const e of drops) {
          if (!laid.has(e.view)) layDown(e)
          const s = 1 + Math.sin(time * 3 + (e.uid ?? 0)) * 0.04
          e.view.scale.set(s, 1 / s, s)
          if (glintNow && Math.hypot(e.transform!.x - c.x, e.transform!.z - c.z) < 14 && Math.random() * ++seen < 1) pick = e
        }
        if (pick) api.fx.burst('core:glint', { x: pick.transform!.x, y: pick.transform!.y + 0.35, z: pick.transform!.z })
      },
    })
  },

  start(api) {
    const cfg = api.config.define(Config)
    const service = api.services.get('items:inventory')
    const scatter = () => {
      for (const e of [...api.entities.query('item')]) api.entities.despawn(e)
      scatterShells(api, cfg, service)
    }
    // First visit only: restored saves (and hot reloads) already have their items on the ground.
    if (!api.save.loaded && ![...api.entities.query('item')].length) scatter()
    // A brand-new island (dev regenerate) gets fresh shells.
    api.events.on('world:generated', scatter)
  },
})

/** Shells on sand cells near the water, deterministic per world seed. */
function scatterShells(api: PluginApi, cfg: Config, service: InventoryService): void {
  const w = api.world
  const blocks = api.registry('blocks')
  const rand = seededRandom(w.seed ^ 0x5eed)
  const spots: Array<[number, number, number]> = []
  for (let z = 2; z < w.sizeZ - 2; z++) {
    for (let x = 2; x < w.sizeX - 2; x++) {
      const y = w.surfaceY(x, z)
      // dry sand only: sand on top and nothing (no water) above it
      if (y <= 0 || !blocks.isTagged(w.getBlock(x, y - 1, z), '#core:beach') || w.getBlock(x, y, z) !== w.AIR) continue
      let nearWater = false
      for (let dz = -2; dz <= 2 && !nearWater; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          // water surfaces sit a little below the beach: look a few cells down
          for (let dy = 1; dy <= 3 && !nearWater; dy++) {
            if (blocks.isTagged(w.getBlock(x + dx, y - dy, z + dz), '#core:liquid')) nearWater = true
          }
          if (nearWater) break
        }
      }
      if (nearWater) spots.push([x, y, z])
    }
  }
  for (let left = cfg.shells; left > 0 && spots.length;) {
    const [x, y, z] = spots.splice(Math.floor(rand() * spots.length), 1)[0]!
    // shells are washed up by the water: the one thing that belongs at its edge
    if (api.placement.fits(x, z, { shore: true }) === null) continue
    left--
    service.spawnDrop('core:shell', 1, x + 0.5, y, z + 0.5)
  }
}

// --- components ---------------------------------------------------------------------------

type Props = { api: PluginApi; service: InventoryService; owner: () => Entity | undefined }

/** What is in hand, when it is not a tool (the dock shows those): a fruit, a present, a fish. */
function HeldHud({ api, service, owner }: Props) {
  service.version.value // re-render on changes
  const a = owner()
  const id = a ? service.held(a) : null
  if (!id || api.registry('items').isTagged(id, '#core:tools')) return null
  const name = tr(api.registry('items').get(id)?.name ?? id)
  return (
    <ui.Pill title={name}>
      <ui.AsyncIcon src={api.ui.itemIcon(id)} size={30} />
      <span class="cl-held-name">{name}</span>
    </ui.Pill>
  )
}

/** The tools in the pockets, in their order, in a glass pill in the middle of the tool bar; the one in hand is ringed. */
function DockTools({ api, service, owner }: Props) {
  service.version.value
  const glass = ui.useGlass()
  const a = owner()
  const inv = a?.inventory
  if (!a || !inv) return null
  const items = api.registry('items')
  if (!inv.slots.some((s) => s && items.isTagged(s.id, '#core:tools'))) return null
  return (
    <div class="cl-tools cl-lg" ref={glass}>
      {inv.slots.map((s, i) =>
        s && items.isTagged(s.id, '#core:tools') ? (
          <ui.DockButton
            key={i}
            kind="tool"
            title={tr(items.get(s.id)?.name ?? s.id)}
            selected={inv.equipped === i}
            onClick={() => service.equip(a, inv.equipped === i ? null : i)}
          >
            <ui.AsyncIcon src={api.ui.itemIcon(s.id)} size={44} />
          </ui.DockButton>
        ) : null,
      )}
    </div>
  )
}

function Pockets({ api, service, owner, selected }: Props & { selected: Signal<number | null> }) {
  service.version.value
  const a = owner()
  const inv = a?.inventory
  if (!a || !inv) return <div>Нет карманов.</div>
  if (!inv.slots.some(Boolean))
    return (
      <p>
        {['create', 'arrive', 'shop'].includes(api.services.find('onboarding:stage')?.value ?? '')
          ? 'Пока пусто. Инструменты ждут у Тоши в лавке.'
          : 'Карманы пусты. Здесь появятся ваши находки.'}
      </p>
    )
  const items = api.registry('items')
  const sel = selected.value
  const selStack = sel !== null ? inv.slots[sel] : null
  const def = selStack ? items.get(selStack.id) : undefined
  const click = (i: number) => {
    if (sel === null) selected.value = inv.slots[i] ? i : null
    else if (sel === i) selected.value = null
    else {
      moveSlot(inv, sel, i, (id) => items.get(id)?.stack ?? 10)
      selected.value = null
      service.equip(a, inv.equipped)
    }
  }
  return (
    <div class="cl-window-layout">
      <div class="cl-window-scroll">
        <ui.Grid columns={5}>
          {inv.slots.map((s, i) => (
            <ui.ItemSlot
              key={i}
              icon={s ? api.ui.itemIcon(s.id) : undefined}
              finish={s?.finish}
              count={s?.count}
              title={s ? tr(items.get(s.id)?.name ?? s.id) : undefined}
              selected={sel === i}
              equipped={inv.equipped === i}
              onClick={() => click(i)}
              onContextMenu={() => s && service.equip(a, inv.equipped === i ? null : i)}
            />
          ))}
        </ui.Grid>
      </div>
      <div class="cl-window-actions" style={{ width: 0, minWidth: '100%', minHeight: '108px', flexDirection: 'column', alignItems: 'stretch' }}>
        {selStack && def ? (
          <>
            <div>
              <div style={{ fontWeight: 800, fontSize: '16px' }}>
                {tr(def.name)}
                {selStack.count > 1 ? ` ×${selStack.count}` : ''}
              </div>
              <div style={{ color: 'var(--ui-text-soft)', fontSize: '13px' }}>{tr(def.description ?? ' ')}</div>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {api
                .registry('items:actions')
                .all()
                .filter((x) => x.when(a, selStack.id))
                .map((x) => (
                  <ui.Button
                    key={x.id}
                    onClick={() => {
                      x.run(a, selStack.id)
                      if (!inv.slots[sel!]) selected.value = null
                    }}
                  >
                    {x.label()}
                  </ui.Button>
                ))}
              <ui.Button onClick={() => service.equip(a, inv.equipped === sel ? null : sel)}>
                {inv.equipped === sel ? tr('Убрать из рук') : tr('В руки')}
              </ui.Button>
              <ui.Button
                secondary
                onClick={() => {
                  service.drop(a, sel!)
                  selected.value = null
                  api.ui.close()
                }}
              >
                {tr('Выбросить')}
              </ui.Button>
            </div>
          </>
        ) : (
          <div style={{ color: 'var(--ui-text-soft)', fontSize: '13px' }}>
            {api.input.device.value === 'gamepad'
              ? tr('B — выбрать, на другой ячейке — переложить. X — взять в руки.')
              : api.input.device.value === 'touch'
                ? tr('Коснитесь предмета, чтобы выбрать; другой ячейки — чтобы переложить.')
                : tr('Нажмите на предмет, чтобы выбрать; на другую ячейку — чтобы переложить. Правый клик — взять в руки.')}
          </div>
        )}
      </div>
    </div>
  )
}
