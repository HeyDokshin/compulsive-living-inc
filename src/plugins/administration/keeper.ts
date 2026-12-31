/** Капа at her desk (`@shared/seatedKeeper`), her pen in her paw while she writes. */
import type { PluginApi } from '@sdk'
import { keepSeat, QUILL, type SeatedKeeper, type SeatLook } from '@shared/seatedKeeper'

export const seatKapa = (api: PluginApi, look: SeatLook): SeatedKeeper => keepSeat(api, 'kapa', look, QUILL)
