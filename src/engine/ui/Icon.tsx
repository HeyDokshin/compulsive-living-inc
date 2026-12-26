/** The game's own small pictures in the interface, and whatever else an `icon` field may hold. */
import type { ComponentChildren } from 'preact'
import { formatNumber } from '../i18n/i18n'
import { ICON_LINE, ICONS, iconFor, iconsIn, readPart, type IconName } from './iconSet'

/** One of our own pictures, `size` px, its line in the colour of the words beside it. `label`: read aloud (none: only decoration). */
export function Icon({ name, size = 20, label }: { name: IconName; size?: number; label?: string }) {
  return (
    <svg
      class="cl-ic"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke-width={ICON_LINE}
      stroke-linecap="round"
      stroke-linejoin="round"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : 'true'}
    >
      {ICONS[name].map((part) => {
        const { fill, line, d } = readPart(part)
        return <path key={part} d={d} fill={fill === 'ink' ? 'currentColor' : (fill ?? 'none')} stroke={line ? 'currentColor' : 'none'} />
      })}
    </svg>
  )
}

/** Is this `icon` a picture's address (an item icon: data/blob/http URL or a path), not a name or an emoji? */
export const isImageUrl = (icon: string): boolean => /^(data:|blob:|https?:|\.{0,2}\/)/.test(icon) || /\.(png|jpe?g|gif|webp|svg)(\?.*)?$/i.test(icon)

/**
 * The `icon` of a registry's entry, a toast, a notification — whatever it is: the name of one of our pictures
 * (`'shop'`), an address of an image, or an emoji (one we have drawn is shown as ours).
 */
export function AnyIcon({ value, size = 24 }: { value: string; size?: number }) {
  const own = iconFor(value)
  if (own) return <Icon name={own} size={size} />
  if (isImageUrl(value)) return <img src={value} width={size} height={size} alt="" />
  return (
    <span class="cl-ic-text" style={{ fontSize: `${Math.round(size * 0.86)}px` }}>
      {value}
    </span>
  )
}

/** Words with our own pictures instead of the emoji in them; anything that is not text stays as it is. */
export function Words({ children }: { children: ComponentChildren }) {
  return <>{withIcons(children)}</>
}

export function withIcons(what: ComponentChildren): ComponentChildren {
  if (Array.isArray(what)) return what.map((w: ComponentChildren) => (typeof w === 'string' ? withIcons(w) : w))
  if (typeof what !== 'string') return what
  const parts = iconsIn(what)
  if (parts.length === 1 && typeof parts[0] === 'string') return what
  return parts.map((p, i) =>
    typeof p === 'string' ? (
      p
    ) : (
      <span key={i} class="cl-ic-in">
        {<Icon name={p.icon} size={18} />}
      </span>
    ),
  )
}

/** So many whistles: the number and the coin after it. */
export function Coins({ value, size = 20 }: { value: number; size?: number }) {
  return (
    <span class="cl-coins">
      {formatNumber(value)}
      <Icon name="coin" size={size} />
    </span>
  )
}
