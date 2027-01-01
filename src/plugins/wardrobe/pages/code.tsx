/** The present outfit as a line to send, and the place for a line that was sent. */
import { t, ui, useRef, useState } from '@sdk'
import { decode, encode } from '../code'
import type { Desk } from '../desk'
import { mend, outfitOf } from '../outfit'

const SAID = {
  copied: 'Код скопирован: отправь его другу.',
  byHand: 'Скопировать само не вышло: код выделен, скопируй его сам.',
  empty: 'Сначала вставь код в это поле.',
  broken: 'Это не похоже на код образа. Скопируй его целиком и попробуй ещё раз.',
  newer: 'Этот код из более новой игры. Обнови свою, и он подойдёт.',
  worn: 'Надето!',
  partly: 'Надето! Кое-чего из этого образа у нас нет, поэтому без этого.',
}

export function Code({ desk }: { desk: Desk }) {
  const [text, setText] = useState('')
  const [said, setSaid] = useState<keyof typeof SAID | null>(null)
  const mine = useRef<HTMLInputElement>(null)
  const theirs = useRef<HTMLInputElement>(null)
  // (as it is put on by whoever gets it: nothing broken or strange goes along)
  const code = encode(mend(outfitOf(desk.now), desk.stock)?.outfit ?? outfitOf(desk.now))
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setSaid('copied')
    } catch {
      mine.current?.focus()
      mine.current?.select()
      // (a page over http is given no clipboard; what is selected can be copied the old way)
      setSaid(document.execCommand?.('copy') ? 'copied' : 'byHand')
    }
  }
  const put = async () => {
    // (with a gamepad there is no way to paste: what was copied is asked for)
    const line = text.trim() || (await navigator.clipboard?.readText?.().catch(() => '')) || ''
    if (!line.trim()) {
      theirs.current?.focus()
      return setSaid('empty')
    }
    const got = decode(line)
    if (typeof got === 'string') return setSaid(got)
    const mended = mend(got, desk.stock)
    if (!mended) return setSaid('broken')
    desk.apply(mended.outfit, { big: true })
    setText('')
    setSaid(mended.whole ? 'worn' : 'partly')
  }
  return (
    <>
      <ui.Scroll>
        <ui.Field label={t('Твой образ одной строкой')} hint={t('Имени в нём нет, только облик.')} stack group>
          <span class="cl-atelier-line">
            <input
              class="cl-input cl-code"
              ref={mine}
              readOnly
              value={code}
              aria-label={t('Твой образ одной строкой')}
              onFocus={(e) => e.currentTarget.select()}
            />
            <ui.Button onClick={() => void copy()}>{t('Скопировать')}</ui.Button>
          </span>
        </ui.Field>
        <ui.Field label={t('Надеть образ друга')} stack group>
          <span class="cl-atelier-line">
            <input
              class="cl-input cl-code"
              ref={theirs}
              value={text}
              placeholder="LOOK2-…"
              aria-label={t('Код образа')}
              onInput={(e) => setText(e.currentTarget.value)}
            />
            <ui.Button onClick={() => void put()}>{t('Надеть')}</ui.Button>
          </span>
        </ui.Field>
      </ui.Scroll>
      {/* (under what is scrolled: on a phone the end of the page is out of sight) */}
      <div role="status">{said && <p class="cl-atelier-foot">{t(SAID[said])}</p>}</div>
    </>
  )
}
