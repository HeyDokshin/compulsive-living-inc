/** Капа at her desk (`@shared/seatedKeeper`), her pen in her paw while she writes. */
import type { PluginApi } from '@sdk'
import { keepSeat, type Prop, type SeatedKeeper, type SeatLook } from '@shared/seatedKeeper'

/** The pen as she writes: its nib on the page, and the feather aside of her cheek. */
const PEN: Prop = { model: 'administration:quill', at: [-0.87, -1, 1.15], turn: [0.51, -0.69, 0.61], scale: 12 / 16 }

export const seatKapa = (api: PluginApi, look: SeatLook): SeatedKeeper => keepSeat(api, 'kapa', look, PEN)
