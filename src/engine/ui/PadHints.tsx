import { t } from '../i18n/i18n'
import { keyName } from '../input/keyNames'
import { PAD_BACK, PAD_CONFIRM } from './padNav'
import type { UiHost } from './UiHost'

/** What the gamepad's buttons do in a window, along the bottom (with a gamepad only). */
export function PadHints({ host }: { host: UiHost }) {
  // (a sheet says it under itself)
  if (host.device.value !== 'gamepad' || (host.openWindow && !host.openWindow.bare && !host.keyboard.value)) return null
  const typing = !!host.keyboard.value
  return (
    <div class="cl-padhints cl-lg" data-typing={typing || undefined} aria-hidden="true">
      <b>{keyName(PAD_CONFIRM)}</b> {t('выбрать')}
      {/* (there is nowhere to go back to from the title) */}
      {(typing || !host.cover.value) && (
        <>
          <b class="back">{keyName(PAD_BACK)}</b> {t(typing ? 'стереть' : 'назад')}
        </>
      )}
      {typing && (
        <>
          <b>Start</b> {t('готово')}
        </>
      )}
      {!typing && host.padTabs.value && (
        <>
          <b>LB</b>
          <b class="more">RB</b> {t('вкладки')}
        </>
      )}
    </div>
  )
}
