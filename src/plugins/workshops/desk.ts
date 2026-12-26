/** What the windows of the workshops share: where one is among them, and small words. */
import { locale, type Finish, type PluginApi, type Signal } from '@sdk'
import type { Settings } from './index'
import type { Album, Trade } from './progress'
import type { installRooms } from './rooms'

export const l = (ru: string, en: string) => (locale.value === 'en' ? en : ru)

export type Page = 'bench' | 'supplies' | 'orders' | 'finish' | 'shows' | 'shelf'

export interface Desk {
  api: PluginApi
  cfg: Settings
  album: Signal<Album>
  /** Which workshop's page the windows are on (a trade's id), and which page of it. */
  at: Signal<{ trade: string; page: Page }>
  /** What the artisan opens the talk with (a lesson, a hint); null: hello. */
  line: Signal<string | null>
  /** Whose workshop the player stands in, and the artisan of it. */
  atHome: ReturnType<typeof installRooms>
}

/** Props of a page of the studio. */
export type PageProps = Desk & { b: Trade }

/** The workshop the windows are on (the first, if none is said). */
export function tradeOf({ api, at }: Desk): Trade | undefined {
  const all = api.registry('workshops:trades').all()
  return all.find((b) => b.id === at.value.trade) ?? all[0]
}

/** The artisan says a line: the talk is opened on it. */
export function ask(d: Desk, text: string): void {
  d.line.value = text
  d.api.ui.open('workshops:talk')
}

export const pieceName = (api: PluginApi, id: string) => api.registry('decor:pieces').get(id)?.name ?? id
export const itemOf = (api: PluginApi, piece: string) => api.services.get('decor:pieces').itemId(piece, 'default')

/** The finish an order asks for, to be seen on its picture; none: as it is made. */
export const wanted = (o: Trade['orders'][number], color: Finish['color']): Finish | undefined =>
  o.pattern
    ? { quality: 'patterned', color: o.color ?? color, pattern: o.pattern }
    : o.color || o.quality
      ? { quality: (o.quality ?? 'normal') as Exclude<Finish['quality'], 'patterned'>, color: o.color ?? color }
      : undefined

/** The pictures' size: of a tile, and of the chosen thing (px). */
export const TILE = 160
export const LARGE = 512
