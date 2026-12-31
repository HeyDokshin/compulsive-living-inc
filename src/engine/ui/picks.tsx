/** Choices that are put on at once, as soon as pressed: pictures of what one would look like, and dabs of colour. */
import type { ComponentChildren } from 'preact'
import { Icon } from './Icon'

/** Pictures side by side, as many across as fit (`width`: the least of one, px). */
export function Picks({ label, width = 118, children }: { label: string; width?: number; children: ComponentChildren }) {
  return (
    <div class="cl-picks" role="group" aria-label={label} style={{ '--pick': `${width}px` }}>
      {children}
    </div>
  )
}

/** One of them: a press takes it, the one taken is filled with light and ticked. `tall`: a picture of the whole figure; `quiet`: its name is only read aloud. */
export function Pick(props: { picture: ComponentChildren; name: string; taken: boolean; tall?: boolean; quiet?: boolean; onTake: () => void }) {
  return (
    <button type="button" class="cl-pic" aria-label={props.name} aria-pressed={props.taken} data-tall={props.tall || undefined} onClick={props.onTake}>
      <span class="cl-pic-in">{props.picture}</span>
      {!props.quiet && <span class="cl-pic-name">{props.name}</span>}
      {props.taken && (
        <span class="cl-pic-tick">
          <Icon name="check" size={18} />
        </span>
      )}
    </button>
  )
}

/** Dabs of colour in a row; `value` is the one taken. `lead`: what stands before them. */
export function Dabs({
  label,
  colors,
  value,
  lead,
  onTake,
}: {
  label: string
  colors: ReadonlyArray<{ color: string; name: string }>
  value?: string
  lead?: ComponentChildren
  onTake: (color: string) => void
}) {
  return (
    <div class="cl-dabs" role="group" aria-label={label}>
      {lead}
      {colors.map(({ color, name }) => (
        <button
          key={color}
          type="button"
          class="cl-dab"
          title={name}
          aria-label={`${label}: ${name}`}
          aria-pressed={color.toLowerCase() === value?.toLowerCase()}
          style={{ background: color }}
          onClick={() => onTake(color)}
        />
      ))}
    </div>
  )
}
