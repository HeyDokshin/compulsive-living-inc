/** What is read and looked through in a sheet of glass: a heading with its tabs, a letter, steps of a story, small finds, a year and a day in one line. */
import type { ComponentChildren } from 'preact'
import { AsyncIcon } from './AsyncIcon'
import { Icon, withIcons } from './Icon'
import type { IconName } from './iconSet'
import { Meter } from './kit'

/** The first line of a full sheet: its title, and beside it whatever turns its pages (`Tabs`) or sums it up. */
export function Head({ title, children }: { title: ComponentChildren; children?: ComponentChildren }) {
  return (
    <div class="cl-head">
      <h2 class="cl-heading">{title}</h2>
      {children}
    </div>
  )
}

/** Somebody's portrait (`api.ui.portrait`, a neighbour's from `villagers:bond`), filling the cell it stands in; `size` px on its own. */
export function Face({ src, size }: { src: Promise<string> | string | undefined; size?: number }) {
  return (
    <span class="cl-face" style={size ? { width: `${size}px`, height: `${size}px` } : undefined}>
      <AsyncIcon src={src} size={size ?? 58} />
    </span>
  )
}

/** What somebody says about what is on the sheet, in a cell of its own: their face (none: it is only written there) and their words (a `[mood]` before them is not shown). */
export function Said({ face, name, text }: { face?: Promise<string> | string; name: string; text: string }) {
  return (
    <div class="cl-said" role="status" key={text}>
      {face && <Face src={face} size={58} />}
      <span>
        <b>{name}</b>
        {withIcons(text.replace(/\[[a-z]+\]\s*/g, '').trim())}
      </span>
    </div>
  )
}

/** Parts one under another in one column of `Columns`, the first as tall as there is room. */
export function Side({ children }: { children: ComponentChildren }) {
  return <div class="cl-side">{children}</div>
}

/** Something to read, in large type: whose it is or what it is called on top, the words, who signed them. `children`: what comes with it (a present). */
export function Reading(props: {
  picture?: ComponentChildren
  name: string
  note?: ComponentChildren
  text?: string
  sign?: string
  children?: ComponentChildren
}) {
  return (
    <article class="cl-read cl-fades" key={props.name}>
      <header>
        {props.picture}
        <div>
          <h2>{props.name}</h2>
          {props.note && <small>{withIcons(props.note)}</small>}
        </div>
      </header>
      {props.text && <div class="cl-read-text">{props.text}</div>}
      {props.sign && <div class="cl-read-sign">{props.sign}</div>}
      {props.children}
    </article>
  )
}

/** A thing that comes with what is read, its picture large: pressed, it is taken (`onTake`); without that it only shows what there was. */
export function Gift({ picture, name, note, onTake }: { picture: Promise<string> | string; name: ComponentChildren; note?: string; onTake?: () => void }) {
  return (
    <button type="button" class="cl-gift" disabled={!onTake} onClick={onTake}>
      <AsyncIcon src={picture} size={96} />
      <span>
        {note && <small>{note}</small>}
        {withIcons(name)}
      </span>
      {onTake && <Icon name="gift" size={30} />}
    </button>
  )
}

/** A step of something long: behind (`done`), under way (`now`) or still to come (`later`). `children`: what there is to do in it. */
export function Step(props: {
  state: 'done' | 'now' | 'later'
  name: ComponentChildren
  note?: ComponentChildren
  /** What stands in its circle until it is done (a number, an `Icon`). */
  mark?: ComponentChildren
  /** How far along it is (0…1), and the same in words. */
  value?: number
  count?: ComponentChildren
  children?: ComponentChildren
}) {
  return (
    <div class="cl-step" data-state={props.state}>
      <span class="cl-step-mark">{props.state === 'done' ? <Icon name="check" size={18} /> : props.mark}</span>
      <div class="cl-step-words">
        <div class="cl-step-top">
          <span>{withIcons(props.name)}</span>
          {props.count !== undefined && <small>{props.count}</small>}
        </div>
        {props.value !== undefined && <Meter value={props.value} />}
        {props.note && <small>{withIcons(props.note)}</small>}
        {props.children}
      </div>
    </div>
  )
}

export interface Find {
  id: string
  picture: Promise<string> | string
  /** Its name (shown while pointed at); not known yet: only its outline shows. */
  name?: string
}

/** Small pictures of what belongs together: what is found as it is, the rest as outlines. */
export function Finds({ label, items }: { label?: string; items: readonly Find[] }) {
  return (
    <div class="cl-finds" role="group" aria-label={label}>
      {items.map((f) => (
        <span key={f.id} class={f.name ? undefined : 'cl-shade'} title={f.name}>
          <AsyncIcon src={f.picture} size={40} alt={f.name ?? '???'} />
        </span>
      ))}
    </div>
  )
}

/** A few short facts side by side, each with its small picture. */
export function Facts({ items }: { items: ReadonlyArray<readonly [icon: IconName, words: ComponentChildren] | false | null | undefined> }) {
  const all = items.filter((i) => !!i)
  return (
    <div class="cl-facts">
      {all.map(([icon, words], i) => (
        <span key={i}>
          <Icon name={icon} size={20} />
          <span>{words}</span>
        </span>
      ))}
    </div>
  )
}

/** A stretch of time in one line (a year in months, a day in hours): the parts it is on for are filled, `now` is marked. `says`: the same in words. */
export function Strip({ label, says, parts, now }: { label: string; says: string; parts: ReadonlyArray<{ on: boolean; name?: string }>; now?: number }) {
  return (
    <div class="cl-strip" role="img" aria-label={`${label}: ${says}`}>
      <div class="cl-strip-words">
        <small>{label}</small>
        <b>{says}</b>
      </div>
      <div class="cl-strip-line">
        {parts.map((p, i) => (
          <span key={i} data-on={p.on || undefined} data-now={i === now || undefined}>
            <i />
            {p.name && <small>{p.name}</small>}
          </span>
        ))}
      </div>
    </div>
  )
}
