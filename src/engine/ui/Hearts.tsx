import { Icon } from './Icon'

/** How dear one is to someone: so many hearts of `of`, the rest only drawn round. `label`: the same in words. */
export function Hearts({ value, of = 5, size = 18, label }: { value: number; of?: number; size?: number; label?: string }) {
  return (
    <span class="cl-hearts" role="img" aria-label={label ?? `${value} / ${of}`}>
      {Array.from({ length: of }, (_, i) => (
        <Icon key={i} name={i < value ? 'heart' : 'heartEmpty'} size={size} />
      ))}
    </span>
  )
}
