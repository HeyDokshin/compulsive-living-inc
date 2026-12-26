/**
 * The interior editor: one window for the room the player stands in — the lights, the curtains, and the
 * wallpapers and floors carried in the pockets, put up from here instead of from the hands.
 */
import { registerStrings, signal, t, ui, type PluginApi } from '@sdk'

registerStrings('ru', {
  'house.interior.title': 'Интерьер',
  'house.interior.key': 'Интерьер дома',
  'house.interior.outside': 'Редактор интерьера открывается в своём доме.',
  'house.interior.lightsOff': 'Выключить свет',
  'house.interior.lightsOn': 'Включить свет',
  'house.interior.curtainsClose': 'Задёрнуть шторы',
  'house.interior.curtainsOpen': 'Открыть шторы',
  'house.interior.wall': 'Стены: {name}',
  'house.interior.floor': 'Пол: {name}',
  'house.interior.put': 'Поклеить',
  'house.interior.lay': 'Постелить',
  'house.interior.none': 'В карманах нет другой отделки. Обои и полы продаёт лавка и каталог администрации.',
  'house.interior.furniture': 'Мебель ставят из рук: возьмите вещь и выберите место в комнате.',
})
registerStrings('en', {
  'house.interior.title': 'Interior',
  'house.interior.key': 'Interior of the house',
  'house.interior.outside': 'The interior editor opens inside your own house.',
  'house.interior.lightsOff': 'Turn the light off',
  'house.interior.lightsOn': 'Turn the light on',
  'house.interior.curtainsClose': 'Draw the curtains',
  'house.interior.curtainsOpen': 'Open the curtains',
  'house.interior.wall': 'Walls: {name}',
  'house.interior.floor': 'Floor: {name}',
  'house.interior.put': 'Put up',
  'house.interior.lay': 'Lay',
  'house.interior.none': 'No other finish in the pockets. The shop and the office catalogue sell wallpapers and floors.',
  'house.interior.furniture': 'Furniture is placed from the hands: hold a thing and choose a place in the room.',
})

export type FinishKind = 'wall' | 'floor'
export interface Choice {
  /** The pocket slot it lies in. */
  index: number
  id: string
}

/** Finishes of a kind among the pockets' slots. */
export function choices(
  slots: ReadonlyArray<{ id: string } | null | undefined> | undefined,
  kindOf: (id: string) => FinishKind | undefined,
  kind: FinishKind,
): Choice[] {
  const out: Choice[] = []
  slots?.forEach((slot, index) => {
    if (slot && kindOf(slot.id) === kind) out.push({ index, id: slot.id })
  })
  return out
}

export interface InteriorDeps {
  /** The room of the house the player is in (null outside it): its name, whether it has windows, whether it is a tent (nothing to paper), what is on its walls and floor. */
  room(): { name: string; windows: boolean; canvas: boolean; wall: string; floor: string } | null
  lights(): boolean
  curtains(): boolean
  setLights(on: boolean): void
  setCurtains(on: boolean): void
  carried(kind: FinishKind): Choice[]
  nameOf(id: string): string
  /** Put up the finish from a pocket slot; the old one comes back to the pockets. */
  apply(index: number): boolean
}

const column = { display: 'flex', flexDirection: 'column' as const, gap: '10px', width: 'min(420px, 86vw)' }
const row = { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' as const }
const soft = { fontSize: '12px', color: 'var(--ui-text-soft)' }

export function InteriorWindow({ deps }: { deps: InteriorDeps }) {
  const room = deps.room()
  if (!room) return <div style={{ ...column, fontSize: '13px' }}>{t('house.interior.outside')}</div>
  const lights = deps.lights()
  const curtains = deps.curtains()
  const kinds: Array<{ kind: FinishKind; now: string; act: string }> = [
    { kind: 'wall', now: t('house.interior.wall', { name: deps.nameOf(room.wall) }), act: t('house.interior.put') },
    { kind: 'floor', now: t('house.interior.floor', { name: deps.nameOf(room.floor) }), act: t('house.interior.lay') },
  ]
  return (
    <div style={column}>
      <div style={{ fontWeight: 800 }}>{room.name}</div>
      <div style={row}>
        <ui.Button secondary onClick={() => deps.setLights(!lights)}>
          {t(lights ? 'house.interior.lightsOff' : 'house.interior.lightsOn')}
        </ui.Button>
        {room.windows && (
          <ui.Button secondary onClick={() => deps.setCurtains(!curtains)}>
            {t(curtains ? 'house.interior.curtainsOpen' : 'house.interior.curtainsClose')}
          </ui.Button>
        )}
      </div>
      {room.canvas && <div style={soft}>{t('house.tent.noFinish')}</div>}
      {(room.canvas ? [] : kinds).map(({ kind, now, act }) => {
        const list = deps.carried(kind)
        return (
          <div key={kind} style={{ ...column, gap: '6px', width: 'auto', borderTop: '1px solid var(--ui-line)', paddingTop: '8px' }}>
            <div style={{ fontSize: '13px', fontWeight: 700 }}>{now}</div>
            {list.length ? (
              list.map((c) => (
                <div key={c.index} style={row} data-finish={c.id}>
                  <div style={{ flex: 1, fontSize: '13px' }}>{deps.nameOf(c.id)}</div>
                  <ui.Button onClick={() => deps.apply(c.index)}>{act}</ui.Button>
                </div>
              ))
            ) : (
              <div style={soft}>{t('house.interior.none')}</div>
            )}
          </div>
        )
      })}
      <div style={soft}>{t('house.interior.furniture')}</div>
    </div>
  )
}

/** The window, its key and its button by the clock (shown inside the house). */
export function setupInterior(api: PluginApi, deps: InteriorDeps): void {
  api.ui.window({
    id: 'house:interior',
    get title() {
      return t('house.interior.title')
    },
    component: () => <InteriorWindow deps={deps} />,
  })
  // (on a gamepad there is no key for it and no button: it is an app of the phone)
  api
    .findRegistry('phone:apps')
    ?.register({ id: 'house:interior', name: 'house.interior.title', icon: '🛋️', color: '#f3dcc0', order: 60, window: 'house:interior' })
  const key = api.input.action('interior', ['KeyH'], 'house.interior.key')
  const open = () => {
    if (api.ui.modalOpen.value || api.control.locked) return
    if (deps.room()) api.ui.open('house:interior')
    else api.ui.toast(t('house.interior.outside'), { icon: '🏠' })
  }
  api.input.on(key, open)
  // (the button is redrawn when the player walks in or out; a save made at home loads without a change)
  const inside = signal(false)
  const moved = () => void (inside.value = !!deps.room())
  api.events.on('interior:changed', moved)
  api.events.on('session:started', moved)
  api.ui.slot(
    'hud.time',
    () =>
      inside.value &&
      api.input.device.value !== 'gamepad' && (
        <ui.DockButton title={`${t('house.interior.key')} (${api.input.keyLabel(key)})`} place="interior" onClick={open}>
          <span data-interior style={{ fontSize: '18px', lineHeight: '24px' }}>
            🛋️
          </span>
        </ui.DockButton>
      ),
    { order: 12 },
  )
}
