/** Pictures of things and of what is no thing, for lists that hold both; and what is drawn on the signs of the world. */
import { t } from '../i18n/i18n'
import type { PluginApi } from '../plugins/PluginApi'
import { AsyncIcon } from './AsyncIcon'
import { Sign } from './Sign'

/** Wider than this a picture is drawn anew instead of a slot's icon stretched (px). */
const SLOT = 96
/** A sign fills less of a large place than a thing does. */
const SIGN = 0.62

/** A thing's own picture (`item`), if there is such a thing; else `icon` on a field of its colour. */
export function Picture({ api, item, icon, color, size }: { api: PluginApi; item?: string; icon: string; color?: string; size: number }) {
  const large = size > SLOT
  if (item && api.registry('items').has(item)) return <AsyncIcon src={api.ui.itemIcon(item, large ? size : undefined)} size={size} />
  return <Sign icon={icon} color={color} size={large ? Math.round(size * SIGN) : size} />
}

/** One of the `drawings` (content/<pack>/drawings.json5), `width` px wide. Nothing if there is no such drawing. */
export function Drawing({ api, id, width }: { api: PluginApi; id: string; width: number }) {
  const def = api.findRegistry('drawings')?.get(id)
  if (!def) return null
  const [w, h] = def.size
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width={width}
      style={{ maxWidth: '100%', maxHeight: '100%' }}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {def.url && <image href={def.url} width={w} height={h} />}
      {def.ink.map((part, i) => {
        const [x, y] = part.at
        if ('text' in part)
          return (
            <text
              key={i}
              transform={`translate(${x} ${y}) rotate(${part.turn})`}
              text-anchor="middle"
              dominant-baseline="central"
              font-size={part.size}
              font-weight="800"
              fill={part.color}
            >
              {t(part.text)}
            </text>
          )
        return (
          <path
            key={i}
            d={part.d}
            transform={`translate(${x} ${y}) rotate(${part.turn}) scale(${part.scale})`}
            fill={part.fill ?? 'none'}
            stroke={part.line ?? 'none'}
            stroke-width={part.width}
          />
        )
      })}
    </svg>
  )
}
