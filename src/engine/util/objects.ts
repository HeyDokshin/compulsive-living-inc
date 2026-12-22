export type PlainObject = Record<string, unknown>

export function isPlainObject(v: unknown): v is PlainObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype
}

/** Returns a new object: `b` merged over `a`, recursing into plain objects. Arrays are replaced. */
export function deepMerge<T>(a: T, b: unknown): T {
  if (!isPlainObject(a) || !isPlainObject(b)) return (b === undefined ? a : b) as T
  const out: PlainObject = { ...a }
  for (const [k, v] of Object.entries(b)) out[k] = deepMerge(out[k], v)
  return out as T
}

/** Mutates `target` in place so it equals `source`, keeping nested object identities (UI bindings stay valid). */
export function assignDeep(target: PlainObject, source: PlainObject): void {
  for (const key of Object.keys(target)) if (!(key in source)) delete target[key]
  for (const [k, v] of Object.entries(source)) {
    const cur = target[k]
    if (isPlainObject(cur) && isPlainObject(v)) assignDeep(cur, v)
    else target[k] = structuredClone(v)
  }
}

/** Are two plain values (objects, arrays, primitives) the same all the way down? */
export function sameDeep(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if (!sameDeep(a[i], b[i])) return false
    return true
  }
  if (!isPlainObject(a) || !isPlainObject(b)) return false
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  for (const k of keys) if (!(k in b) || !sameDeep(a[k], b[k])) return false
  return true
}

/** Take away what is at a path (an object's key, or an array's item, which leaves a gap for a default). */
export function dropPath(obj: unknown, path: readonly PropertyKey[]): void {
  let cur = obj
  for (let i = 0; i < path.length - 1; i++) {
    if (cur === null || typeof cur !== 'object') return
    cur = (cur as Record<PropertyKey, unknown>)[path[i]!]
  }
  if (cur !== null && typeof cur === 'object') delete (cur as Record<PropertyKey, unknown>)[path[path.length - 1]!]
}

export function getPath(obj: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (isPlainObject(o) ? o[k] : undefined), obj)
}

export function setPath(obj: PlainObject, path: string, value: unknown): void {
  const keys = path.split('.')
  const last = keys.pop()!
  let cur: PlainObject = obj
  for (const k of keys) {
    if (!isPlainObject(cur[k])) cur[k] = {}
    cur = cur[k] as PlainObject
  }
  cur[last] = value
}
