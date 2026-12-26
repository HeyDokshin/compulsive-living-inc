import { useState } from 'preact/hooks'
import { locale, t } from '../i18n/i18n'
import { typed } from './padNav'

const LAYOUTS = {
  ru: ['йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбюё'],
  en: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
} as const
const DIGITS = '1234567890-'

/** Letters on the screen for a text field, chosen with the gamepad (A rubs out, Start is done). */
export function PadKeyboard({ field, onDone }: { field: HTMLInputElement; onDone: () => void }) {
  const [text, setText] = useState(field.value)
  const [lang, setLang] = useState<keyof typeof LAYOUTS>(locale.value)
  const [big, setBig] = useState(!field.value)
  /** A date, a number: no letters go into it. */
  const digits = field.type === 'date' || /numeric|decimal/.test(field.inputMode)
  const put = (value: string) => {
    setText(value)
    field.value = value
    field.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const letter = (c: string) => {
    put(typed(text, big ? c.toUpperCase() : c, field.maxLength))
    if (big) setBig(false)
  }
  const key = (c: string) => (
    <button type="button" key={c} class="cl-padkey" onClick={() => letter(c)}>
      {big ? c.toUpperCase() : c}
    </button>
  )
  return (
    <div class="cl-padkeys" role="dialog" aria-label={t('Клавиатура')}>
      <div class="cl-padkeys-text">
        {text || <span style={{ opacity: 0.5 }}>{field.placeholder}</span>}
        <i />
      </div>
      <div class="cl-padkeys-row">{[...DIGITS].map(key)}</div>
      {!digits &&
        LAYOUTS[lang].map((row) => (
          <div class="cl-padkeys-row" key={row}>
            {[...row].map(key)}
          </div>
        ))}
      <div class="cl-padkeys-row">
        {!digits && (
          <>
            <button type="button" class="cl-padkey wide" aria-pressed={big} onClick={() => setBig(!big)}>
              ⇧
            </button>
            <button type="button" class="cl-padkey wide" onClick={() => setLang(lang === 'ru' ? 'en' : 'ru')}>
              {lang === 'ru' ? 'ABC' : 'АБВ'}
            </button>
            <button type="button" class="cl-padkey space" aria-label={t('Пробел')} onClick={() => put(typed(text, ' ', field.maxLength))}>
              ␣
            </button>
          </>
        )}
        <button type="button" class="cl-padkey wide" aria-label={t('Стереть')} data-pad-erase onClick={() => put([...text].slice(0, -1).join(''))}>
          ⌫
        </button>
        <button type="button" class="cl-padkey done" onClick={onDone}>
          {t('pad.done')}
        </button>
      </div>
    </div>
  )
}
