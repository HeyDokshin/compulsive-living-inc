/** A colour by hue (0…360), saturation and lightness (0…100), and as it is written (`#rrggbb`). Pure. */
export interface Hsl {
  h: number
  s: number
  l: number
}

export function hslOf(hex: string): Hsl {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const range = max - min
  const l = (max + min) / 2
  if (!range) return { h: 0, s: 0, l: l * 100 }
  const turn = max === r ? ((g - b) / range + 6) % 6 : max === g ? (b - r) / range + 2 : (r - g) / range + 4
  return { h: turn * 60, s: (range / (1 - Math.abs(2 * l - 1))) * 100, l: l * 100 }
}

export function hexOf({ h, s, l }: Hsl): string {
  const light = l / 100
  const most = (s / 100) * Math.min(light, 1 - light)
  const part = (n: number) => {
    const k = (n + h / 30) % 12
    const v = light - most * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return Math.round(v * 255)
      .toString(16)
      .padStart(2, '0')
  }
  return `#${part(0)}${part(8)}${part(4)}`
}
