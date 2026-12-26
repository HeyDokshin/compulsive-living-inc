/**
 * The interior editor: one window for the room the player stands in — the lights, the curtains, and the
 * wallpapers and floors carried in the pockets, put up from here instead of from the hands. It stands beside the
 * room, so what is put up is seen at once.
 */
import { registerStrings, signal, t, ui, useState, type PluginApi } from '@sdk'

registerStrings('ru', {
  'house.interior.title': 'Интерьер',
  'house.interior.key': 'Интерьер дома',
  'house.interior.outside': 'Редактор интерьера открывается в своём доме.',
  'house.interior.lights': 'Свет',
  'house.interior.curtains': 'Шторы задёрнуты',
  'house.interior.wall': 'Стены',
  'house.interior.floor': 'Пол',
  'house.interior.now': 'Сейчас',
  'house.interior.put': 'Поклеить',
  'house.interior.lay': 'Постелить',
  'house.interior.none': 'Обои и полы продаёт лавка и каталог администрации. Купленные появятся здесь.',
  'house.interior.furniture': 'Мебель ставят из рук: возьмите вещь и выберите место в комнате.',
})
registerStrings('en', {
  'house.interior.title': 'Interior',
  'house.interior.key': 'Interior of the house',
  'house.interior.outside': 'The interior editor opens inside your own house.',
  'house.interior.lights': 'Light',
  'house.interior.curtains': 'Curtains drawn',
  'house.interior.wall': 'Walls',
  'house.interior.floor': 'Floor',
  'house.interior.now': 'Now',
  'house.interior.put': 'Put up',
  'house.interior.lay': 'Lay',
  'house.interior.none': 'The shop and the office catalogue sell wallpapers and floors. The ones you buy turn up here.',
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
  /** Its picture, so large. */
  picture(id: string, px: number): Promise<string>
  /** Put up the finish from a pocket slot; the old one comes back to the pockets. */
  apply(index: number): boolean
}

/** Pictures of finishes (px, twice what is shown). */
const PICTURE = 176

export function InteriorWindow({ deps }: { deps: InteriorDeps }) {
  const [kind, setKind] = useState<FinishKind>('wall')
  const [chosen, setChosen] = useState('')
  const room = deps.room()
  const now = room ? (kind === 'wall' ? room.wall : room.floor) : ''
  // (always in one order: what is put up doesn't jump to another place)
  const list = room ? [...deps.carried(kind).filter((c) => c.id !== now), { index: -1, id: now }].sort((a, b) => (a.id < b.id ? -1 : 1)) : []
  const at = list.find((c) => c.id === chosen) ?? list.find((c) => c.id === now)
  const act = t(kind === 'wall' ? 'house.interior.put' : 'house.interior.lay')
  ui.useActions([!!at && at.index >= 0 && !room?.canvas && { button: 'go', label: act }])
  if (!room) return <ui.Empty icon="house">{t('house.interior.outside')}</ui.Empty>
  const lights = deps.lights()
  const curtains = deps.curtains()
  return (
    <>
      <ui.Heading>{room.name}</ui.Heading>
      <div class="cl-switches">
        <ui.Field label={t('house.interior.lights')}>
          <input type="checkbox" checked={lights} onChange={() => deps.setLights(!lights)} />
        </ui.Field>
        {room.windows && (
          <ui.Field label={t('house.interior.curtains')}>
            <input type="checkbox" checked={curtains} onChange={() => deps.setCurtains(!curtains)} />
          </ui.Field>
        )}
      </div>
      {room.canvas ? (
        <ui.Empty icon="tent">{t('house.tent.noFinish')}</ui.Empty>
      ) : (
        <>
          <ui.Tabs>
            {(['wall', 'floor'] as const).map((k) => (
              <ui.Button key={k} tab secondary={k !== kind} onClick={() => setKind(k)}>
                {t(`house.interior.${k}`)}
              </ui.Button>
            ))}
          </ui.Tabs>
          <ui.Tiles key={kind} label={t(`house.interior.${kind}`)} width={150}>
            {list.map((c) => (
              <ui.Tile
                key={c.id}
                icon={<ui.AsyncIcon src={deps.picture(c.id, PICTURE)} size={88} />}
                name={deps.nameOf(c.id)}
                note={c.index < 0 ? t('house.interior.now') : undefined}
                mark={c.index < 0 && <ui.Icon name="check" size={20} />}
                chosen={c === at}
                onChoose={() => setChosen(c.id)}
                onUse={c.index < 0 ? undefined : () => void deps.apply(c.index)}
              />
            ))}
            {list.length < 2 && <p class="cl-aside">{t('house.interior.none')}</p>}
          </ui.Tiles>
        </>
      )}
      <p class="cl-aside">{t('house.interior.furniture')}</p>
    </>
  )
}

/** The window, its key and its button by the clock (shown inside the house). */
export function setupInterior(api: PluginApi, deps: InteriorDeps): void {
  api.ui.window({
    id: 'house:interior',
    get title() {
      return t('house.interior.title')
    },
    sheet: 'narrow',
    align: 'right',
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
