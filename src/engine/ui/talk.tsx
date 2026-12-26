/** A talk: someone's words, typed out as they are said, the sign that there is more, the answers beside them. */
import type { ComponentChildren } from 'preact'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { registerStrings, t } from '../i18n/i18n'
import { Button } from './components'
import { useGlass } from './glass'
import { Icon, withIcons } from './Icon'
import { iconsIn, type IconName } from './iconSet'
import { Go } from './kit'
import { uiPrefs } from './prefs'

registerStrings('en', { Дальше: 'Next' })

/** Letters' worth of silence after one that ends a phrase, and after one within it. */
const STOP = 11
const COMMA = 5

/** How many letters' time one is silent after the letter `at` of `text`: a breath at a comma, a longer one at a full stop. */
export function restAfter(text: string, at: number): number {
  const next = text[at + 1]
  // (inside a word, a number or a row of dots nobody stops; after the last word there is nothing to wait for)
  if (next === undefined || !/\s/.test(next)) return 0
  const said = text.slice(Math.max(0, at - 1), at + 1)
  if (/[.!?…][»”\u0022)]?$/.test(said)) return STOP
  return /[,;:—–]$/.test(said) ? COMMA : 0
}

/** «Мира, смотрительница» → the name, and what is said of them after it. */
function named(speaker: string): [name: string, about: string] {
  const at = speaker.search(/, | · /)
  return at < 0 ? [speaker, ''] : [speaker.slice(0, at), speaker.slice(at).replace(/^(, | · )/, '')]
}

/**
 * A character speaking: the text types itself out with the breaths of speech (a press shows it all), `onBlip` is called
 * for every letter with its place and the whole text (pass them to `voiceBlip`), `onTyping` while it types (nod the speaker).
 * `children` — the answers — appear once the text is done; `next` instead of them: the line goes on, by its sign or a press on it.
 */
export function Dialogue(props: {
  /** Whose words these are; what stands after a comma is written quieter. */
  speaker: string
  /** Something about them beside the name (their hearts). */
  about?: ComponentChildren
  text: string
  /** Which line this is (anything of its own): another one is said even in the same words. */
  said?: unknown
  /** Seconds per character. */
  typeSpeed?: number
  onBlip?: (at: number, text: string) => void
  onTyping?: (typing: boolean) => void
  /** Each new line, as written (a leading `[joy]` tag included) — conversations show it on faces. */
  onLine?: (text: string) => void
  next?: () => void
  children?: ComponentChildren
}) {
  const { typeSpeed = 0.028 } = props
  // [mood] tags are stage directions for the speaker's face, not something to show
  const text = props.text.replace(/\[[a-z]+\]\s*/g, '').trim()
  const [shown, setShown] = useState(0)
  const [skipped, setSkipped] = useState(false)
  const timerRef = useRef(0)
  // (before the paint: what is left of the last line would show the new one whole for a frame)
  useLayoutEffect(() => {
    props.onLine?.(props.text)
    setShown(0)
    setSkipped(uiPrefs.instantText.value)
    if (uiPrefs.instantText.value) return
    props.onTyping?.(true)
    let i = 0
    let rest = 0
    const timer = (timerRef.current = window.setInterval(() => {
      if (rest > 0) return void rest--
      i++
      setShown(i)
      if (/\p{L}/u.test(text[i - 1] ?? '')) props.onBlip?.(i - 1, text)
      rest = restAfter(text, i - 1)
      if (i >= text.length) {
        window.clearInterval(timer)
        props.onTyping?.(false)
      }
    }, typeSpeed * 1000))
    return () => {
      window.clearInterval(timer)
      props.onTyping?.(false)
    }
  }, [text, props.said])
  const typing = !skipped && shown < text.length
  const glass = useGlass(true)
  const press = () => {
    if (!typing) return props.next?.()
    window.clearInterval(timerRef.current) // the voice stops too
    setSkipped(true)
    props.onTyping?.(false)
  }
  const [name, about] = named(props.speaker)
  return (
    <div class="cl-dialogue-wrap">
      <div class="cl-dialogue" ref={glass} data-typing={typing || undefined} data-goes-on={!!props.next || undefined} onClick={press}>
        <div class="cl-dialogue-speaker">
          {withIcons(name)}
          {about && <small>{withIcons(about)}</small>}
          {props.about}
        </div>
        {withIcons(typing ? text.slice(0, shown) : text)}
        {/* (the words to come keep their room, unseen: none jumps to another line half said) */}
        {typing && <span data-rest={text.slice(shown)} />}
        {!typing && props.next && (
          <button type="button" class="cl-next" aria-label={t('Дальше')}>
            <Go on />
            {t('Дальше')}
            <Icon name="right" size={18} />
          </button>
        )}
      </div>
      {!typing && props.children}
    </div>
  )
}

/**
 * What a speaker says, and a way to say the next thing: `<ui.Dialogue speaker={…} {...line} />`. Each is a line of
 * its own: an answer picked again is typed and voiced again, though the words are the same.
 */
export function useLine(first: string | (() => string)): [line: { text: string; said: number }, say: (text: string) => void] {
  const [line, setLine] = useState(() => ({ text: typeof first === 'function' ? first() : first, said: 0 }))
  return [line, (text) => setLine((last) => ({ text, said: last.said + 1 }))]
}

/** What goes with someone's words, under them in their talk (things to choose from, papers): scrolled when there is much of it. */
export function Under({ children }: { children: ComponentChildren }) {
  return <div class="cl-talk-under cl-fades">{children}</div>
}

export type Answer = [label: string, run: () => void, icon?: IconName]

/**
 * Answers docked to the right of a `Dialogue`, over it on a narrow screen (out of flow, so the dialogue never jumps):
 * its words, what it does, a picture of ours. The first one stands out as the usual one; `even` — none does (a question
 * where that would give the answer away).
 */
export function Choices({ items, even = false }: { items: Array<Answer | false | null | undefined>; even?: boolean }) {
  const list = items.filter(Boolean) as Answer[]
  if (!list.length) return null
  return (
    <div class="cl-choices" data-many={list.length > MANY || undefined}>
      {list.map(([label, run, icon], i) => {
        // (a picture at the head of the words themselves stands in its place)
        const [head, ...words] = iconsIn(label)
        const own = typeof head === 'object' ? head.icon : undefined
        const pic = own ?? icon
        return (
          <Button key={label} secondary={even || i > 0} onClick={run}>
            {pic && <Icon name={pic} size={22} />}
            {pic ? (
              <span>
                {withIcons(
                  own
                    ? words
                        .map((w) => (typeof w === 'string' ? w : ''))
                        .join('')
                        .trim()
                    : label,
                )}
              </span>
            ) : (
              label
            )}
          </Button>
        )
      })}
    </div>
  )
}
/** More answers than this would climb over the faces: they stand closer. */
const MANY = 5
