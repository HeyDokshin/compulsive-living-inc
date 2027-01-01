/**
 * The atelier: who you are on the island. A new island starts here, in a studio of its own (a
 * podium before a soft backdrop, `studio.ts`); later the same editor opens wherever you stand (C).
 * The camera comes in close (closer still for what is on the head), the character turns on the podium
 * (dragging, the arrows, a stick) and answers every choice with a smile. The window: `editor.tsx`.
 *
 * Choices come from the `wardrobe:options` registry (content/wardrobe/wardrobe.options.json5), so
 * packs can add bodies, colours and things to wear. The look lives in the player's `model` component
 * (`ref`, `palette`, `clothing`, `wear`, `build`, `face`, `marks`), so it is saved with the island automatically; the outfits kept and the
 * colours mixed are this plugin's own save (`closet.ts`).
 */
import { definePlugin, registerStrings, signal, t, z, type CameraShot } from '@sdk'
import english from './atelier.en.json'
import { ClosetSchema, mixed } from './closet'
import { stockHere, type Closet } from './desk'
import { wear } from './dress'
import { Editor } from './editor'
import { OptionSchema, type WardrobeOption } from './options'
import { mend, outfitOf } from './outfit'
import type { Part } from './pages'
import { dressed } from './player'
import { STUDIO, STUDIO_YAW, setupStudio } from './studio'
import { setupTrying } from './trying'
import { halfTurn } from './turn'

registerStrings('en', english)

export interface Atelier {
  /** Make the character of a new island: into the studio, the atelier opens. `wardrobe:created`
   * fires when they are done, and they step out of the studio. */
  create(): void
}

declare module '@sdk' {
  interface Registries {
    'wardrobe:options': WardrobeOption
  }
  interface Services {
    'wardrobe:atelier': Atelier
  }
  interface GameEvents {
    /** The character of a new island is ready. */
    'wardrobe:created': Record<string, never>
  }
}

const Config = z.object({
  /** Blocks of height the close-up shows (the character is about 1.4 tall). */
  shotHeight: z.number().min(1).max(12).default(2.6).meta({ label: 'close-up height (blocks)', step: 0.1 }),
  /** …and while something of the head is chosen: so many blocks, around this height over the ground. */
  head: z
    .object({ blocks: z.number().min(0.5).max(12).default(1.7).meta({ step: 0.1 }), at: z.number().min(0).max(3).default(1).meta({ step: 0.05 }) })
    .default({ blocks: 1.7, at: 1 }),
  /** Camera height in degrees above the ground in the close-up. */
  pitch: z.number().min(0).max(60).default(9).meta({ step: 1 }),
  /** The character moves aside for the panel: this share of half the screen. */
  aside: z.number().min(0).max(0.8).default(0.49).meta({ step: 0.01 }),
  /** …and on a low one (a phone on its side), of which the panel takes more. */
  asideLow: z.number().min(0).max(0.9).default(0.62).meta({ step: 0.01 }),
  /** On a tall (portrait) screen the panel is a sheet at the bottom (theme.ts): the character is framed above this share of the height. */
  sheet: z.number().min(0).max(0.8).default(0.59).meta({ step: 0.01 }),
  /** Seconds in the studio with nothing on screen before the atelier opens. */
  openAfter: z.number().min(0.1).max(5).default(0.4).meta({ label: 'studio opens after (s)', step: 0.1 }),
  /** Seconds to glide into the close-up and back. */
  blend: z.number().min(0.05).max(3).default(0.8).meta({ step: 0.05 }),
  /** One press of a turn button turns the character this much (degrees); dragging: degrees per pixel. */
  turnStep: z.number().min(5).max(180).default(45).meta({ label: 'turn step (°)', step: 5 }),
  /** The right stick pushed all the way: degrees a second. */
  stickTurn: z.number().min(10).max(720).default(200).meta({ label: 'stick turn (°/s)', step: 10 }),
  /** Somebody at random has a thing on in this share of the places for one (0…1). */
  things: z.number().min(0).max(1).default(0.35).meta({ label: 'things at random', step: 0.05 }),
  /** …and something of their own in build and face (each of height, head, girth, eyes, brows, a mark on the face) this often. */
  own: z.number().min(0).max(1).default(0.15).meta({ label: 'own build and face at random', step: 0.05 }),
  /** The coat of an animal at random is so far from that of a neighbour of the kind at least (0: the same colour, 1: black and white). */
  coat: z.number().min(0).max(1).default(0.2).meta({ label: 'coat unlike a neighbour’s', step: 0.05 }),
  /** So many outfits are kept, and so many of the colours mixed last. */
  outfits: z.number().int().min(1).max(24).default(8).meta({ label: 'outfits kept', step: 1 }),
  colors: z.number().int().min(0).max(24).default(6).meta({ label: 'mixed colours remembered', step: 1 }),
  dragTurn: z.number().min(0.05).max(2).default(0.5).meta({ label: 'drag turn (°/px)', step: 0.05 }),
  studio: z
    .object({
      backdropTop: z.string().default('#f7cfdc').meta({ color: true }),
      backdropBottom: z.string().default('#fff4e8').meta({ color: true }),
      floor: z.string().default('#f6e6d8').meta({ color: true }),
      podium: z.string().default('#fffaf3').meta({ color: true }),
      rim: z.string().default('#e8b68a').meta({ color: true }),
      /** An outfit tried on in the evening: the colour all is seen in, how much light is left of the day's (0…1), the lanterns. */
      evening: z.string().default('#8b7fb8').meta({ color: true }),
      eveningLight: z.number().min(0).max(1).default(0.5).meta({ step: 0.05 }),
      lantern: z.string().default('#ffb95e').meta({ color: true }),
      /** Seconds from day to evening. */
      dusk: z.number().min(0.05).max(5).default(0.6).meta({ step: 0.05 }),
    })
    .default({
      backdropTop: '#f7cfdc',
      backdropBottom: '#fff4e8',
      floor: '#f6e6d8',
      podium: '#fffaf3',
      rim: '#e8b68a',
      evening: '#8b7fb8',
      eveningLight: 0.5,
      lantern: '#ffb95e',
      dusk: 0.6,
    }),
})

/** As low a screen as the styles of the interface call low (px). */
const LOW = 540

export default definePlugin({
  id: 'wardrobe',
  version: '0.3.0',
  description: 'Ателье: детальный редактор персонажа (новый остров — в студии, потом на C)',
  dependsOn: ['player'],
  optionalDependsOn: ['faces', 'patterns', 'villagers'],

  setup(api) {
    const cfg = api.config.define(Config)
    api.createRegistry<WardrobeOption>('wardrobe:options', OptionSchema)
    const trying = setupTrying(api, () => studio)
    const studio = setupStudio(api, cfg.studio, () => trying.evening.value)

    const outfits: Closet['outfits'] = signal([])
    const colors: Closet['colors'] = signal([])
    const closet: Closet = {
      outfits,
      colors,
      get max() {
        return cfg.outfits
      },
      mix: (color) => void (colors.value = mixed(colors.value, color, cfg.colors)),
    }
    api.save.register({
      version: 2,
      schema: ClosetSchema,
      // (an outfit had the head of its body, no patches and nothing of its own in build and face, and the patterns were of one size)
      migrations: { 1: (old) => old },
      save: () => ({ outfits: [...outfits.value], colors: [...colors.value] }),
      load: (d) => {
        outfits.value = d.outfits
        colors.value = d.colors
      },
    })
    /** A hero whose body is no longer there (a mod was switched off) would be a shadow: the first there is, in what of his fits it. */
    const settleHero = () => {
      const me = dressed(api)
      if (!me?.model || api.registry('models').get(me.model.ref ?? '')?.skinned) return
      const mended = mend(outfitOf(me.model), stockHere(api))
      if (!mended) return
      me.model = wear(me.model, mended.outfit)
      api.render.views.refresh(me)
    }
    api.events.on('session:started', () => {
      if (!api.save.hasData) outfits.value = colors.value = []
      settleHero()
    })
    /** What the dice leave alone, until the game is closed. */
    const locks = signal<ReadonlySet<Part>>(new Set())

    const key = api.input.action('open', ['KeyC'], 'Внешность')
    api.input.on(key, () => !api.ui.modalOpen.value && !api.control.locked && api.ui.open('wardrobe:editor'))

    const creating = signal(false)
    const atelier: Atelier = {
      create() {
        const p = dressed(api)
        if (!p) return
        creating.value = true
        if (studio.inside) api.ui.open('wardrobe:editor')
        else api.interiors.enter(STUDIO, p, { ...studio.spot(), rotY: (STUDIO_YAW * Math.PI) / 180 })
      },
    }
    api.services.provide('wardrobe:atelier', atelier)
    /** Said "that's me": on the way out of the studio. */
    let leaving = false
    /** Seconds in the studio with nothing on screen. */
    let idle = 0
    api.events.on('interior:changed', () => ((leaving = false), (idle = 0)))
    // The studio is for one thing: whoever stands there with nothing open (come in, or back to a save
    // made there — perhaps behind the title screen, where no window opens) is making their character.
    api.systems.add({
      id: 'studioDoor',
      phase: 'frame',
      run: ({ dt }) => {
        if (!studio.inside || leaving || api.ui.modalOpen.value || api.interiors.changing) return void (idle = 0)
        if ((idle += dt) < cfg.openAfter) return
        idle = 0
        creating.value = true
        api.ui.open('wardrobe:editor')
      },
    })
    // A new island starts with the character: in the studio (the introduction), or right there.
    api.events.on('session:created', ({ intro }) => {
      if (intro) return atelier.create()
      creating.value = true
      api.ui.open('wardrobe:editor')
    })
    api.events.on('session:started', () => void (leaving = false))

    api.ui.window({
      id: 'wardrobe:editor',
      get title() {
        return t('Ателье')
      },
      sheet: 'narrow',
      align: 'right',
      closeOnBackdrop: false,
      closable: () => !creating.value,
      component: () => (
        <Editor
          api={api}
          closet={closet}
          trying={trying}
          locks={locks}
          things={cfg.things}
          own={cfg.own}
          coat={cfg.coat}
          creating={creating}
          near={near}
          behind={behind}
          turn={(by) => (turn += (by * cfg.turnStep * Math.PI) / 180)}
          finish={finish}
        />
      ),
    })

    // --- the close-up: the camera comes in, the character turns to it ---------------------------------
    const cam = api.render.camera
    const open = signal(false)
    let aside: (() => void) | null = null
    let take: CameraShot | null = null
    /** How far the character is turned from facing the camera (radians): wanted, and shown. */
    let turn = 0
    let shown = 0
    /** The camera is at the head (something of it is being chosen), and how far it has come there (0…1). */
    const near = signal(false)
    let close = 0
    /** The character shows their back: it is being chosen for. */
    const behind = signal(false)
    /** Whether they were turned for that. */
    let away = false
    let yaw = STUDIO_YAW
    api.events.on('ui:opened', ({ id }) => {
      if (id !== 'wardrobe:editor') return
      const p = dressed(api)
      if (!p?.transform) return
      open.value = true
      yaw = studio.inside ? STUDIO_YAW : cam.viewYaw
      turn = 0
      shown = close = 0
      near.value = behind.value = away = false
      p.transform.rotY = (yaw * Math.PI) / 180
      take = cam.shot(cfg.blend)
      aside = api.control.hold('wardrobe:editor', { hideHud: true }) // the clock and hints step aside
    })
    api.events.on('ui:closed', ({ id }) => {
      if (id !== 'wardrobe:editor' || !open.value) return
      open.value = false
      trying.stop()
      take?.end(cfg.blend)
      take = null
      aside = aside?.() ?? null
    })
    /** "That's me!": the character is made. (A window closed any other way — the title came up — is not that.) */
    const finish = () => {
      const made = creating.value
      creating.value = false
      leaving = made && studio.inside
      api.ui.close()
      if (!made) return
      void api.save.saveNow()
      api.events.emit('wardrobe:created', {})
      const p = dressed(api)
      if (p && studio.inside) setTimeout(() => api.interiors.exit(p), 250)
    }
    api.systems.add({
      id: 'closeup',
      phase: 'frame',
      run: ({ dt }) => {
        if (!open.value) return
        const p = dressed(api)
        const t = p?.transform
        if (!t) return
        turn -= api.input.look.x * cfg.stickTurn * (Math.PI / 180) * dt
        if (away !== behind.value) {
          // (however the player had turned them: the back to the camera, or the face again, by the nearer way)
          away = behind.value
          turn = halfTurn(shown, away)
        }
        shown += (turn - shown) * Math.min(1, dt * 7)
        close += ((near.value ? 1 : 0) - close) * Math.min(1, dt * 5)
        t.rotY = (yaw * Math.PI) / 180 + shown
        const s = take
        if (!s) return
        const rad = (yaw * Math.PI) / 180
        // the character steps aside for the panel on wide screens, and up above it on tall ones
        const w = typeof window === 'undefined' ? 1 : window.innerWidth / Math.max(1, window.innerHeight)
        const sheet = w > 1.1 ? 0 : cfg.sheet
        const height = (cfg.shotHeight + (cfg.head.blocks - cfg.shotHeight) * close) / (1 - sheet)
        const zoom = api.engineConfig.camera.viewSize / height
        const halfW = (height / 2) * w
        const aside = w > 1.1 ? halfW * (window.innerHeight <= LOW ? cfg.asideLow : cfg.aside) : 0
        const below = (height * sheet) / 2 / Math.cos((cfg.pitch * Math.PI) / 180)
        s.target.set(t.x + Math.cos(rad) * aside, t.y + 0.72 + (cfg.head.at - 0.72) * close - below, t.z - Math.sin(rad) * aside)
        s.yaw = yaw
        s.pitch = cfg.pitch
        s.zoom = zoom
        s.clip = 3
      },
    })
    // dragging across the picture (canvas or clear backdrop over the player) turns the character
    let dragX: number | null = null
    const down = (e: PointerEvent) => {
      if (!open.value) return
      const el = e.target as HTMLElement | null
      if (el?.tagName === 'CANVAS' || el?.classList.contains('cl-backdrop')) dragX = e.clientX
    }
    const move = (e: PointerEvent) => {
      if (dragX === null) return
      turn += ((e.clientX - dragX) * cfg.dragTurn * Math.PI) / 180
      dragX = e.clientX
    }
    const up = () => void (dragX = null)
    if (typeof window !== 'undefined') {
      window.addEventListener('pointerdown', down)
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
      api.onDispose(() => {
        window.removeEventListener('pointerdown', down)
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
      })
    }
  },
})
