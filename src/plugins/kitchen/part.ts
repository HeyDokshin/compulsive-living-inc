/** What the pages of the kitchen's window share. */
import type { Entity, PluginApi } from '@sdk'
import type { Want } from './book'
import type { Kitchen } from './index'

/** The chosen thing's picture, px. */
export const LARGE = 512

export interface Part {
  api: PluginApi
  kitchen: Kitchen
  actor: Entity
  done: (ok: boolean) => void
}

/** The picture of what is wanted: the thing, or one of its kind. */
export const wantPicture = (api: PluginApi, w: Want, px?: number) => {
  const items = api.registry('items')
  return api.ui.itemIcon(w.item ?? items.all().find((d) => items.isTagged(d.id, w.tag ?? ''))?.id ?? '', px)
}
