/**
 * An outfit as a short line to send to a friend: `LOOK2-…` (the `LOOK1-…` of a game before this one is read as well). It holds what one looks like and nothing else, and ends with
 * a sum of what is before it, so that a line cut short or mistyped is known for that. What is in it is the reader's to
 * check (`mend`). Pure.
 */
import { qualities } from '@sdk'
import type { Outfit } from './outfit'

/** Goes up when an outfit has more to it than this reads (2: a head, the size of a pattern, patches, the build, the face and what is drawn on it). */
const VERSION = 2
/** No outfit is longer than this (letters). */
const LONGEST = 4000
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

const sorted = <T>(of: Record<string, T>): Array<[string, T]> => Object.entries(of).sort(([a], [b]) => (a < b ? -1 : 1))

const sumOf = (text: string): string => {
  let n = 0x811c9dc5
  for (let i = 0; i < text.length; i++) n = Math.imul(n ^ text.charCodeAt(i), 0x01000193) >>> 0
  n ^= n >>> 15
  return LETTERS[n & 63]! + LETTERS[(n >>> 6) & 63]!
}

export function encode({ skin, head, palette, clothing, wear, build = {}, face = {}, marks = [] }: Outfit): string {
  const colors = sorted(palette)
    .map(([key, color]) => key + color.slice(1).toLowerCase())
    .join('')
  const cloths = Object.fromEntries(
    sorted(clothing).map(([key, f]) => [
      key,
      [
        qualities.indexOf(f.quality),
        f.color.slice(1).toLowerCase(),
        f.weave ?? 0,
        ...(f.quality === 'patterned' ? [f.pattern, ...(f.size ? [f.size] : [])] : []),
      ],
    ]),
  )
  const sizes = [build.height ?? 1, build.head ?? 1, build.girth ?? 1]
  const own = [
    sizes.some((n) => n !== 1) ? sizes : 0,
    Object.fromEntries(sorted(face)),
    ...marks.map(({ id, color, strength, side }) => [id, color?.slice(1).toLowerCase() ?? 0, strength ?? -1, side ?? 0]),
  ]
  const isOwn = own[0] !== 0 || own.length > 2 || Object.keys(face).length > 0
  const bytes = new TextEncoder().encode(
    JSON.stringify([skin, colors, cloths, Object.fromEntries(sorted(wear)), ...(head || isOwn ? [head ?? 0] : []), ...(isOwn ? [own] : [])]),
  )
  const data = btoa(String.fromCharCode(...bytes))
    .replace(/=+$/, '')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
  return `LOOK${VERSION}-${data}${sumOf(data)}`
}

/** What the code in this text says, unchecked; 'newer': of a game newer than this one; 'broken': there is none, or not all of it. */
export function decode(text: string): { [K in keyof Outfit]?: unknown } | 'broken' | 'newer' {
  // (a chat may have broken the line; else what stands around the code is left alone)
  const short = text.slice(0, LONGEST)
  const first = read(short)
  return first === 'broken' ? read(short.replace(/\s+/g, '')) : first
}

function read(text: string): ReturnType<typeof decode> {
  const [, version, line] = /LOOK(\d+)-([\w-]+)/.exec(text) ?? []
  if (!line) return 'broken'
  if (Number(version) > VERSION) return 'newer'
  const data = line.slice(0, -2)
  if (sumOf(data) !== line.slice(-2)) return 'broken'
  try {
    const bytes = Uint8Array.from(atob(data.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
    const [skin, colors, cloths, wear, head, own] = JSON.parse(new TextDecoder().decode(bytes)) as unknown[]
    const palette = Object.fromEntries([...String(colors).matchAll(/([a-zA-Z])([0-9a-f]{6})/g)].map((m) => [m[1]!, `#${m[2]}`]))
    const clothing = Object.fromEntries(
      Object.entries(cloths as Record<string, unknown[]>).map(([key, [quality, color, weave, pattern, size]]) => [
        key,
        {
          quality: qualities[Number(quality)],
          color: `#${String(color)}`,
          ...(weave ? { weave } : {}),
          ...(pattern ? { pattern } : {}),
          ...(size ? { size } : {}),
        },
      ]),
    )
    return { skin, ...(head ? { head } : {}), palette, clothing, wear, ...(own ? readOwn(own as unknown[]) : {}) }
  } catch {
    return 'broken'
  }
}

function readOwn([sizes, face, ...marks]: unknown[]): { build?: unknown; face?: unknown; marks?: unknown } {
  const [height, head, girth] = sizes ? (sizes as unknown[]) : []
  return {
    ...(sizes ? { build: { height, head, girth } } : {}),
    ...(face && Object.keys(face).length ? { face } : {}),
    ...(marks.length
      ? {
          marks: (marks as unknown[][]).map(([id, color, strength, side]) => ({
            id,
            ...(color ? { color: `#${String(color)}` } : {}),
            ...(strength === -1 ? {} : { strength }),
            ...(side ? { side } : {}),
          })),
        }
      : {}),
  }
}
