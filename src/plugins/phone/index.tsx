/**
 * The phone: a pocket menu (Q, or the button by the clock) with apps for everything the HUD no
 * longer shows — pockets, the map, milestones, tasks, the encyclopedia, prices, the wardrobe…
 * Apps are data (content/phone/phone.apps.json5): an app opens another plugin's window, or a
 * screen of the phone itself. While the phone is out, the quiet parts of the HUD show (bells,
 * leaves, weather). News (`api.ui.notify`: achievements, tasks, letters…) waits behind the bell, on a
 * screen of its own; the button and the bell count the unread ones, and they are read once that
 * screen was looked at. An app can also show only while something waits in it (`waiting`), with the number on
 * its tile: that is how missed balloon gifts and bottles are collected without the console.
 */
import { registerStrings, definePlugin, t, signal, ui, z, type RegistryEntry } from '@sdk'
import { Phone, useStyle, type Screen } from './phone'
import phoneArt from './assets/phone.png'

registerStrings('en', {
  Телефон: 'Phone',
  Карта: 'Map',
  Вехи: 'Milestones',
  '{n} из {total}': '{n} of {total}',
  'Пока здесь пусто.': 'Nothing here yet.',
  'до следующей: {n}': 'to the next one: {n}',
  'все вехи пройдены ✨': 'all milestones reached ✨',
  Задания: 'Tasks',
  Атлас: 'Atlas',
  Энциклопедия: 'Encyclopaedia',
  'Цены дня': 'Daily prices',
  Гардероб: 'Wardrobe',
  Эмоции: 'Emotes',
  Меню: 'Menu',
  'новых уведомлений': 'unread notifications',
  Уведомления: 'Notifications',
  'Пока тихо. Письма, задания и достижения будут приходить сюда.': 'All quiet. Letters, tasks and achievements will appear here.',
  сейчас: 'now',
  мин: 'min',
  ч: 'h',
  д: 'd',
})

export interface PhoneApp extends RegistryEntry {
  name: string
  icon: string
  color: string
  order: number
  /** Window it opens (hidden when no plugin provides it). */
  window?: string
  /** Or a screen of the phone. */
  screen?: Screen
  /** Or something a plugin does (apps registered from code): the phone is put away first. */
  open?: () => void
  /** How many things wait in it (apps registered from code): the number shows on its tile, and with
   * nothing waiting the app is not shown at all — say, missed gifts to collect. */
  waiting?: () => number
}

declare module '@sdk' {
  interface Registries {
    'phone:apps': PhoneApp
  }
}

const WINDOW = 'phone:phone'

const AppSchema = z.object({
  id: z.string(),
  name: z.string(),
  icon: z.string(),
  color: z.string().default('#e8e2d6'),
  order: z.number().default(100),
  window: z.string().optional(),
  screen: z.enum(['milestones']).optional(),
  open: z.custom<() => void>((f) => typeof f === 'function').optional(),
  waiting: z.custom<() => number>((f) => typeof f === 'function').optional(),
})

export default definePlugin({
  id: 'phone',
  version: '0.1.0',
  description: 'Телефон: приложения, вехи, всё, что не нужно держать на экране',
  optionalDependsOn: ['economy', 'quests'],

  setup(api) {
    useStyle()
    const apps = api.createRegistry<PhoneApp>('phone:apps', AppSchema)
    const screen = signal<Screen>('home')
    const key = api.input.action('open', ['KeyQ', 'Pad6'], 'Телефон')
    const open = () => {
      screen.value = 'home'
      api.ui.open(WINDOW)
    }
    api.input.on(key, () => {
      if (api.ui.openId.value === WINDOW) return api.ui.close()
      if (!api.ui.modalOpen.value && !api.control.locked) open()
    })
    api.ui.window({
      id: WINDOW,
      key,
      get title() {
        return t('Телефон')
      },
      bare: true,
      align: 'left',
      backdrop: 'clear',
      onBack: () => {
        if (screen.value === 'home') return false
        screen.value = 'home'
        return true
      },
      component: () => <Phone api={api} apps={apps} screen={screen} />,
    })
    // the HUD shows its quiet parts while the phone is out
    api.events.on('ui:opened', ({ id }) => void (api.ui.peek.value = id === WINDOW))
    api.events.on('ui:closed', ({ id }) => {
      if (id !== WINDOW) return
      api.ui.peek.value = false
    })
    // the phone itself, leaning in the top left corner in a glass frame
    api.ui.slot(
      'hud.topLeft',
      () => (
        <PhoneButton
          title={`${t('Телефон')} (${api.input.keyLabel('phone:open')})`}
          unread={api.ui.notices.value.filter((n) => !n.read).length}
          onClick={open}
        />
      ),
      { order: 0 },
    )
  },
})

function PhoneButton({ title, unread, onClick }: { title: string; unread: number; onClick: () => void }) {
  const glass = ui.useGlass()
  const label = unread ? `${title}: ${t('новых уведомлений')} — ${unread}` : title
  return (
    <button type="button" class="cl-phone-button" title={label} aria-label={label} data-unread={unread || undefined} onClick={onClick}>
      <span class="cl-phonebtn-body cl-lg" ref={glass}>
        <span class="cl-phonebtn-shot">
          <img src={phoneArt} alt="" />
        </span>
      </span>
      {unread > 0 && <span class="cl-phonebtn-badge">{unread > 99 ? '99+' : unread}</span>}
    </button>
  )
}
