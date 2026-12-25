import { t } from '../i18n/i18n'
import { keyName } from '../input/keyNames'
import { PAD_BACK, PAD_CONFIRM } from './padNav'
import type { UiHost } from './UiHost'

/** What the gamepad's buttons do in a window, along the bottom (with a gamepad only). */
export function PadHints({ host }: { host: UiHost }) {
  if (host.device.value !== 'gamepad') return null
  const typing = !!host.keyboard.value
  return (
    <div class="cl-padhints cl-lg" aria-hidden="true">
      <b>{keyName(PAD_CONFIRM)}</b> {t('выбрать')}
      <b>{keyName(PAD_BACK)}</b> {t(typing ? 'стереть' : 'назад')}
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
