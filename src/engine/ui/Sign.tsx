import { AnyIcon } from './Icon'

/** What has no picture of a thing: an icon (whatever `AnyIcon` takes) on a rounded field of its own colour. In a row 44 px, in a `Look` as large as there is room. */
export function Sign({ icon, color = 'var(--sh-accent)', size = 44 }: { icon: string; color?: string; size?: number }) {
  return (
    <span class="cl-sign" style={{ '--sign-tone': color, '--sign-size': `${size}px` }}>
      <AnyIcon value={icon} size={Math.round(size * 0.64)} />
    </span>
  )
}
