/** What a schema that forgives left out of a value: `face.eyes`, `marks.1`. Pure. */
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

export function dropped(given: unknown, kept: unknown, path = ''): string[] {
  const at = (key: string | number) => (path ? `${path}.${key}` : `${key}`)
  if (Array.isArray(given) && Array.isArray(kept)) {
    // (a list without some of its entries: those are not told apart by their places any more)
    if (given.length !== kept.length) return [path]
    return given.flatMap((value, i) => dropped(value, kept[i], at(i)))
  }
  if (!isRecord(given) || !isRecord(kept)) return []
  return Object.entries(given).flatMap(([key, value]) => (value === undefined ? [] : kept[key] === undefined ? [at(key)] : dropped(value, kept[key], at(key))))
}
