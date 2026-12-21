/** How often a voice of nature is heard now (pure, tested in tests/plugins/sky/sky.test.ts): 0 = not at all, 1 = as its data says. */
export interface Call {
  hours: readonly [number, number]
  seasons: Partial<Record<string, number>>
  dry: boolean
}

export function callRate(c: Call, season: string, hour: number, dry: boolean): number {
  if (c.dry && !dry) return 0
  const [from, to] = c.hours
  const on = from <= to ? hour >= from && hour < to : hour >= from || hour < to
  return on ? (c.seasons[season] ?? 0) : 0
}
