import words from './atelier.en.json'
const local = (s: string) => (locale.value === 'en' ? ((words as Record<string, string>)[s] ?? s) : s)
const garments = [
  ['t', ['top'], 'Верх', 'Top'],
  ['u', ['outer'], 'Пальто', 'Coat'],
  ['p', ['legL', 'legR'], 'Брюки', 'Trousers'],
  ['o', ['shoeL', 'shoeR'], 'Обувь', 'Shoes'],
  ['a', ['bag'], 'Сумка', 'Bag'],
  ['a', ['neck'], 'Шарф', 'Scarf'],
  ['a', ['hat'], 'Шапка', 'Hat'],
  ['a', ['glasses'], 'Очки', 'Glasses'],
] as const
/**
 * The atelier: who you are on the island. A new island starts here, in a studio of its own (a
 * podium before a soft backdrop, `studio.ts`); later the same editor opens wherever you stand (C).
 * The camera comes in close, the character turns on the podium (buttons or dragging) and answers
 * every choice with a smile. Pages: you (name, ready-made looks), hair (style and color), face
 * (eyes: color, shape, how far apart; brows, blush, smile; skin) and clothes (shirt, pants, shoes).
 *
 * Choices come from the `wardrobe:options` registry (content/wardrobe/wardrobe.options.json5), so
 * packs can add styles, swatches, faces and looks. The look lives in the player's `model` component
 * (`palette`, `parts`, `face`), so it is saved with the island automatically.
 */
import {
  locale,
  dyePalette,
  type Finish,
  definePlugin,
  registerStrings,
  signal,
  ui,
  useState,
  z,
  type ComponentChildren,
  type Entity,
  type CameraShot,
  type PluginApi,
  type RegistryEntry,
  type Signal,
} from '@sdk'
import { STUDIO, STUDIO_YAW, setupStudio } from './studio'

registerStrings('en', { Ателье: 'Atelier', Внешность: 'Appearance' })

type FaceStyle = Record<string, string | number | boolean>

interface WardrobeOption extends RegistryEntry {
  kind: 'style' | 'color' | 'face' | 'look'
  name?: string
  /** style: rig part to swap and the model to put there (or `slot` + `parts` for multi-part garments) */
  part?: string
  model?: string
  slot?: string
  /** color: palette channel and value */
  channel?: string
  color?: string
  /** face: which group (eyes, gap, brows, blush, mouth) and the face style it sets */
  group?: string
  style?: FaceStyle
  /** look / multi-part style: parts to apply at once */
  parts?: Record<string, string>
  palette?: Record<string, string>
  face?: FaceStyle
  /** look: a skinned model worn instead of the rig; '' = the rig, dressed by its parts */
  skin?: string
}

export interface Atelier {
  /** Make the character of a new island: into the studio, the atelier opens. `wardrobe:created`
   * fires when they are done, and they step out of the studio. */
  create(): void
  /** Id of the studio room. */
  readonly studio: string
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

const Face = z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
const OptionSchema = z.looseObject({
  id: z.string(),
  tags: z.array(z.string()).optional(),
  kind: z.enum(['style', 'color', 'face', 'look']),
  name: z.string().optional(),
  part: z.string().optional(),
  model: z.string().optional(),
  slot: z.string().optional(),
  channel: z.string().optional(),
  color: z.string().optional(),
  group: z.string().optional(),
  style: Face.optional(),
  parts: z.record(z.string(), z.string()).optional(),
  palette: z.record(z.string(), z.string()).optional(),
  face: Face.optional(),
  skin: z.string().optional(),
})

const Config = z.object({
  /** Blocks of height the close-up shows (the character is about 1.4 tall). */
  shotHeight: z.number().min(1).max(12).default(2.6).meta({ label: 'close-up height (blocks)', step: 0.1 }),
  /** Camera height in degrees above the ground in the close-up. */
  pitch: z.number().min(0).max(60).default(9).meta({ step: 1 }),
  /** The character moves aside for the panel: this share of half the screen. */
  aside: z.number().min(0).max(0.8).default(0.36).meta({ step: 0.01 }),
  /** On a tall (portrait) screen the panel is a sheet at the bottom (theme.ts): the character is framed above this share of the height. */
  sheet: z.number().min(0).max(0.8).default(0.56).meta({ step: 0.01 }),
  /** Seconds in the studio with nothing on screen before the atelier opens. */
  openAfter: z.number().min(0.1).max(5).default(0.4).meta({ label: 'studio opens after (s)', step: 0.1 }),
  /** Seconds to glide into the close-up and back. */
  blend: z.number().min(0.05).max(3).default(0.8).meta({ step: 0.05 }),
  /** One press of a turn button turns the character this much (degrees); dragging: degrees per pixel. */
  turnStep: z.number().min(5).max(180).default(45).meta({ label: 'turn step (°)', step: 5 }),
  dragTurn: z.number().min(0.05).max(2).default(0.5).meta({ label: 'drag turn (°/px)', step: 0.05 }),
  studio: z
    .object({
      backdropTop: z.string().default('#f7cfdc').meta({ color: true }),
      backdropBottom: z.string().default('#fff4e8').meta({ color: true }),
      floor: z.string().default('#f6e6d8').meta({ color: true }),
      podium: z.string().default('#fffaf3').meta({ color: true }),
      rim: z.string().default('#e8b68a').meta({ color: true }),
    })
    .default({ backdropTop: '#f7cfdc', backdropBottom: '#fff4e8', floor: '#f6e6d8', podium: '#fffaf3', rim: '#e8b68a' }),
})

/** Palette channels by page, in order. */
const CHANNELS: Record<string, string> = {
  h: 'Цвет волос и бороды',
  s: 'Кожа',
  e: 'Цвет глаз',
  t: 'Свитер / рубашка',
  u: 'Пальто / фартук / комбинезон',
  a: 'Шапка / шарф / сумка',
  p: 'Брюки',
  o: 'Обувь',
}
const SLOT_DEFAULTS: Record<string, string> = {
  head: 'core:chibi_head',
  hat: 'none',
  glasses: 'none',
  facial: 'none',
  top: 'core:chibi_top',
  outer: 'none',
  neck: 'none',
  bag: 'core:chibi_backpack',
  armL: 'core:chibi_arm',
  armR: 'core:chibi_arm',
  shoeL: 'core:chibi_shoes',
  shoeR: 'core:chibi_shoes',
}
const FACE_GROUPS: Array<[string, string]> = [
  ['eyes', 'Глаза'],
  ['gap', 'Посадка глаз'],
  ['brows', 'Брови'],
  ['blush', 'Румянец'],
  ['mouth', 'Улыбка'],
]
/** What a face looks like when the character hasn't chosen (the head's own style). */
const FACE_DEFAULTS: FaceStyle = { eyeSize: 0.8, lids: 0, eyeGap: 1.5, brows: true, blush: '#ff98ad', mouthWide: 1 }
const PAGES = [
  ['me', 'Я'],
  ['hair', 'Причёска'],
  ['face', 'Лицо'],
  ['clothes', 'Одежда'],
] as const
type Page = (typeof PAGES)[number][0]

export default definePlugin({
  id: 'wardrobe',
  version: '0.2.0',
  description: 'Ателье: детальный редактор персонажа (новый остров — в студии, потом на C)',
  dependsOn: ['player'],
  optionalDependsOn: ['faces', 'patterns'],

  setup(api) {
    const cfg = api.config.define(Config)
    api.createRegistry<WardrobeOption>('wardrobe:options', OptionSchema)
    const studio = setupStudio(api, cfg.studio)
    const key = api.input.action('open', ['KeyC'], 'Внешность')
    api.input.on(key, () => !api.ui.modalOpen.value && !api.control.locked && api.ui.open('wardrobe:editor'))

    const creating = signal(false)
    const atelier: Atelier = {
      studio: STUDIO,
      create() {
        const p = player(api)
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
        return local('Ателье')
      },
      backdrop: 'clear',
      align: 'right',
      closeOnBackdrop: false,
      closable: () => !creating.value,
      component: () => <Editor api={api} creating={creating} turn={turn} cfg={cfg} finish={finish} />,
    })

    // --- the close-up: the camera comes in, the character turns to it ---------------------------------
    const cam = api.render.camera
    const open = signal(false)
    let aside: (() => void) | null = null
    let take: CameraShot | null = null
    /** How far the character is turned from facing the camera (radians): wanted, and shown. */
    const turn = signal(0)
    let shown = 0
    let yaw = STUDIO_YAW
    api.events.on('ui:opened', ({ id }) => {
      if (id !== 'wardrobe:editor') return
      const p = player(api)
      if (!p?.transform) return
      open.value = true
      yaw = studio.inside ? STUDIO_YAW : cam.viewYaw
      turn.value = 0
      shown = 0
      p.transform.rotY = (yaw * Math.PI) / 180
      take = cam.shot(cfg.blend)
      aside = api.control.hold('wardrobe:editor', { hideHud: true }) // the clock and hints step aside
    })
    api.events.on('ui:closed', ({ id }) => {
      if (id !== 'wardrobe:editor' || !open.value) return
      open.value = false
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
      const p = player(api)
      if (p && studio.inside) setTimeout(() => api.interiors.exit(p), 250)
    }
    api.systems.add({
      id: 'closeup',
      phase: 'frame',
      run: ({ dt }) => {
        if (!open.value) return
        const p = player(api)
        const t = p?.transform
        if (!t) return
        shown += (turn.value - shown) * Math.min(1, dt * 7)
        t.rotY = (yaw * Math.PI) / 180 + shown
        const s = take
        if (!s) return
        const rad = (yaw * Math.PI) / 180
        // the character steps aside for the panel on wide screens, and up above it on tall ones
        const w = typeof window === 'undefined' ? 1 : window.innerWidth / Math.max(1, window.innerHeight)
        const sheet = w > 1.1 ? 0 : cfg.sheet
        const height = cfg.shotHeight / (1 - sheet)
        const zoom = api.engineConfig.camera.viewSize / height
        const halfW = (height / 2) * w
        const aside = w > 1.1 ? halfW * cfg.aside : 0
        const below = (height * sheet) / 2 / Math.cos((cfg.pitch * Math.PI) / 180)
        s.target.set(t.x + Math.cos(rad) * aside, t.y + 0.72 - below, t.z - Math.sin(rad) * aside)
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
      turn.value += ((e.clientX - dragX) * cfg.dragTurn * Math.PI) / 180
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

function player(api: PluginApi): Entity | undefined {
  for (const e of api.entities.query('player', 'model')) return e
  return undefined
}

const same = (a: unknown, b: unknown) => (typeof a === 'string' && typeof b === 'string' ? a.toLowerCase() === b.toLowerCase() : a === b)

function Editor({
  api,
  creating,
  turn,
  cfg,
  finish,
}: {
  api: PluginApi
  creating: Signal<boolean>
  turn: Signal<number>
  cfg: { turnStep: number }
  finish: () => void
}) {
  const [, redraw] = useState(0)
  const [zone, setZone] = useState(0)
  const [wanted, setPage] = useState<Page>('me')
  const p = player(api)
  if (!p?.model) return <div>{locale.value === 'en' ? 'Character not found.' : 'Персонаж не найден.'}</div>
  // a skinned model comes with its own hair, face and clothes
  const pages = p.model.skin ? PAGES.slice(0, 1) : PAGES
  const page = p.model.skin ? 'me' : wanted
  const options = api.registry('wardrobe:options').all()
  const styles = options.filter((o) => o.kind === 'style' && o.part === 'head' && o.model)
  const slotStyles = (slot: string) => options.filter((o) => o.kind === 'style' && o.slot === slot && o.parts)
  const slotActive = (o: WardrobeOption) => Object.entries(o.parts ?? {}).every(([k, v]) => (parts[k] ?? SLOT_DEFAULTS[k] ?? 'none') === v)
  const swatches = (ch: string) => options.filter((o) => o.kind === 'color' && o.channel === ch && o.color)
  const looks = options.filter((o) => o.kind === 'look')
  const palette = p.model.palette ?? {}
  const parts = p.model.parts ?? {}
  const face = p.model.face ?? {}

  /** The character likes it: a smile (and a little hop for a whole new look). */
  const react = (big: boolean) => {
    api.services.find('faces:control')?.show(p, Math.random() < 0.5 ? 'happy' : 'joy', 1.6)
    if (big && p.biped && !p.biped.action) p.biped.action = { name: 'cheer', t: 0 }
  }
  const apply = (
    change: { clothing?: Record<string, Finish>; palette?: Record<string, string>; parts?: Record<string, string>; face?: FaceStyle; skin?: string },
    big = false,
  ) => {
    const pal = { ...palette, ...change.palette }
    const f = { ...face, ...change.face }
    // the drawn eyes follow the eye color
    if (change.palette?.e) f.eyeColor = change.palette.e
    const clothing = { ...(change.clothing ?? p.model!.clothing) }
    for (const [channel, hex] of Object.entries(change.palette ?? {}))
      for (const [ch, parts] of garments) if (ch === channel) for (const part of parts) if (clothing[part]) clothing[part] = { ...clothing[part]!, color: hex }
    p.model = { ...p.model!, clothing, palette: pal, parts: { ...parts, ...change.parts }, face: f, skin: change.skin ?? p.model!.skin }
    api.render.views.refresh(p)
    api.audio.play('ui:click')
    react(big)
    redraw((n) => n + 1)
  }

  const pick = <T,>(list: T[]): T | undefined => list[Math.floor(Math.random() * list.length)]
  const randomize = () => {
    const look: { palette: Record<string, string>; parts: Record<string, string>; face: FaceStyle; skin: string } = {
      skin: pick(looks)?.skin ?? '',
      palette: {},
      parts: {},
      face: {},
    }
    // a ready-made body is complete as it is
    if (look.skin) return apply({ skin: look.skin }, true)
    const style = pick(styles)
    if (style) look.parts[style.part!] = style.model!
    for (const sl of ['hat', 'glasses', 'facial', 'top', 'outer', 'neck', 'bag', 'shoes']) {
      const choice = pick(slotStyles(sl))
      if (choice?.parts) Object.assign(look.parts, choice.parts)
    }
    for (const ch of Object.keys(CHANNELS)) {
      const c = pick(swatches(ch))
      if (c) look.palette[ch] = c.color!
    }
    for (const [g] of FACE_GROUPS) Object.assign(look.face, pick(options.filter((o) => o.kind === 'face' && o.group === g))?.style)
    apply(look, true)
  }

  const swatchRow = (ch: string) => (
    <Section key={ch} label={CHANNELS[ch]!}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px' }}>
        {swatches(ch).map((s) => (
          <Swatch
            key={s.id}
            color={s.color!}
            label={`${local(CHANNELS[ch]!)}: ${local(s.name ?? s.color!)}`}
            active={same(palette[ch], s.color)}
            onClick={() => apply({ palette: { [ch]: s.color! } })}
          />
        ))}
      </div>
    </Section>
  )
  const chips = (label: string, list: WardrobeOption[], active: (o: WardrobeOption) => boolean, choose: (o: WardrobeOption) => void) => (
    <Section key={label} label={label}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
        {list.map((o) => (
          <button key={o.id} class={`cl-btn${active(o) ? '' : ' secondary'}`} onClick={() => choose(o)}>
            {local(o.name ?? o.id)}
          </button>
        ))}
      </div>
    </Section>
  )
  const faceOn = (o: WardrobeOption) => Object.entries(o.style ?? {}).every(([k, v]) => same(face[k] ?? FACE_DEFAULTS[k], v))

  return (
    <div class="cl-window-layout" style={{ width: 'min(360px, 86vw)' }}>
      <div class="cl-window-scroll" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {creating.value && (
          <div style={{ fontSize: '14px', lineHeight: 1.4 }}>
            {locale.value === 'en'
              ? `A boat is leaving for ${api.session.name}. Who’s going aboard?`
              : `Скоро лодка отвезёт тебя на остров «${api.session.name}». Но сначала — кто туда поплывёт?`}
          </div>
        )}
        <div role="tablist" style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
          {pages.map(([id, label]) => (
            <button key={id} role="tab" aria-selected={page === id} class={`cl-btn cl-pick${page === id ? '' : ' secondary'}`} onClick={() => setPage(id)}>
              {local(label)}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {page === 'me' && (
            <>
              {!creating.value && (
                <Section label="Имя">
                  <input
                    class="cl-input"
                    maxLength={20}
                    value={api.session.player}
                    placeholder={local('Как тебя зовут?')}
                    onInput={(e) => api.session.rename({ player: (e.target as HTMLInputElement).value.trim() })}
                  />
                </Section>
              )}
              {looks.length > 0 &&
                chips(
                  'Готовые образы',
                  looks,
                  (o) => !!o.skin && o.skin === p.model!.skin,
                  (o) => apply({ palette: o.palette, parts: o.parts, face: { ...FACE_DEFAULTS, ...o.face }, skin: o.skin ?? '' }, true),
                )}
              {p.model.skin && (
                <ui.Button
                  onClick={() => {
                    apply({ skin: '' }, true)
                    setPage('clothes')
                  }}
                >
                  {locale.value === 'en' ? 'Switch to editable outfit' : 'Перейти к раздельной одежде'}
                </ui.Button>
              )}
              {p.model.skin && (
                <div style={{ fontSize: '13px', opacity: 0.75 }}>
                  {locale.value === 'en'
                    ? 'Choose My own style to edit hair, face and clothes.'
                    : 'Причёску, лицо и одежду можно менять в облике «Свой стиль».'}
                </div>
              )}
            </>
          )}
          {page === 'hair' && (
            <>
              {chips(
                'Причёска',
                styles,
                (s) => (parts[s.part!] ?? 'core:chibi_head') === s.model,
                (s) => apply({ parts: { [s.part!]: s.model! } }),
              )}
              {chips('Головной убор', slotStyles('hat'), slotActive, (s) => apply({ parts: s.parts }))}
              {chips('Усы и борода', slotStyles('facial'), slotActive, (s) => apply({ parts: s.parts }))}
              {swatchRow('h')}
            </>
          )}
          {page === 'face' && (
            <>
              {swatchRow('e')}
              {chips('Очки', slotStyles('glasses'), slotActive, (s) => apply({ parts: s.parts }))}
              {FACE_GROUPS.map(([g, label]) => {
                const list = options.filter((o) => o.kind === 'face' && o.group === g && o.style)
                return list.length ? chips(label, list, faceOn, (o) => apply({ face: o.style })) : null
              })}
              {swatchRow('s')}
            </>
          )}
          {page === 'clothes' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', paddingRight: '4px' }}>
              {chips('Свитер / рубашка', slotStyles('top'), slotActive, (s) => apply({ parts: s.parts }))}
              {swatchRow('t')}
              {chips('Верхняя одежда', slotStyles('outer'), slotActive, (s) => apply({ parts: s.parts }))}
              {swatchRow('u')}
              {chips('Шарф / бант', slotStyles('neck'), slotActive, (s) => apply({ parts: s.parts }))}
              {chips('Сумка / рюкзак', slotStyles('bag'), slotActive, (s) => apply({ parts: s.parts }))}
              {swatchRow('a')}
              {swatchRow('p')}
              {chips('Обувь', slotStyles('shoes'), slotActive, (s) => apply({ parts: s.parts }))}
              {swatchRow('o')}
              <label>
                {locale.value === 'en' ? 'Fabric and finish' : 'Ткань и отделка'}{' '}
                <select value={zone} onChange={(e) => setZone(Number(e.currentTarget.value))}>
                  {garments.map(([, parts, ru, en], i) => (
                    <option value={i} key={parts[0]}>
                      {locale.value === 'en' ? en : ru}
                    </option>
                  ))}
                </select>
              </label>
              {(() => {
                const [channel, keys] = garments[zone]!
                const current = p.model!.clothing?.[keys[0]] ?? { quality: 'normal' as const, color: palette[channel] ?? dyePalette[0]! }
                const change = (f?: Finish) => {
                  const clothing = { ...p.model!.clothing }
                  for (const key of keys) {
                    if (f) clothing[key] = f
                    else delete clothing[key]
                  }
                  apply({ clothing })
                }
                return (
                  <>
                    <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                      {(
                        [
                          [undefined, 'Гладь', 'Plain'],
                          ['rib', 'Рубчик', 'Rib'],
                          ['twill', 'Саржа', 'Twill'],
                          ['basket', 'Рогожка', 'Basket weave'],
                        ] as const
                      ).map(([weave, ru, en]) => (
                        <ui.Button key={en} option secondary={current.weave !== weave} onClick={() => change({ ...current, weave })}>
                          {locale.value === 'en' ? en : ru}
                        </ui.Button>
                      ))}
                    </div>
                    <ui.FinishPicker
                      colors={dyePalette}
                      value={current}
                      own={api.services.find('patterns:saved')?.saved.value}
                      onChange={(next) => change({ ...next, weave: current.weave })}
                    />
                    <ui.Button secondary onClick={() => change()}>
                      {locale.value === 'en' ? 'Original fabric' : 'Исходная ткань'}
                    </ui.Button>
                  </>
                )
              })()}
            </div>
          )}
        </div>
      </div>
      <div class="cl-window-actions" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: '6px', flex: '0 0 auto' }}>
          <ui.Button secondary onClick={() => (turn.value -= (cfg.turnStep * Math.PI) / 180)}>
            ↺
          </ui.Button>
          <ui.Button secondary onClick={() => (turn.value += (cfg.turnStep * Math.PI) / 180)}>
            ↻
          </ui.Button>
          <ui.Button secondary onClick={randomize} aria-label={local('Случайно')}>
            🎲
          </ui.Button>
        </div>
        <ui.Button onClick={finish}>{local(creating.value ? 'Это я!' : 'Готово')}</ui.Button>
      </div>
    </div>
  )
}

function Swatch({ color, label, active, onClick }: { color: string; label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      style={{
        width: '32px',
        height: '32px',
        borderRadius: '50%',
        background: color,
        cursor: 'pointer',
        border: active ? '3px solid var(--ui-accent)' : '3px solid #fff',
        boxShadow: active ? '0 0 0 2px #fff, 0 2px 6px rgba(0,0,0,.18)' : '0 2px 5px rgba(0,0,0,.12)',
        transform: active ? 'scale(1.1)' : 'none',
        transition: 'transform .1s',
      }}
    />
  )
}

function Section({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <div>
      <div style={{ fontWeight: 800, fontSize: '14px', marginBottom: '6px' }}>{local(label)}</div>
      {children}
    </div>
  )
}
