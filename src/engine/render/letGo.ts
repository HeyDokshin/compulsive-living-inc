import type { BufferAttribute, BufferGeometry } from 'three'

type Numbers = BufferAttribute['array']
/** What kind of numbers those let go of were. */
const kinds = new WeakMap<object, new (length: number) => Numbers>()

function letGo(this: BufferAttribute): void {
  if (this.array) kinds.set(this, this.array.constructor as new (length: number) => Numbers)
  this.array = null as unknown as Numbers
}

/**
 * Keep no copy of this once the graphics card has its own: for what nobody reads again and what is made anew if the card
 * loses it (the ground: tens of megabytes of it).
 */
export const letGoOnceUploaded = (attribute: BufferAttribute): BufferAttribute => attribute.onUpload(letGo)

/** Runs `look` with empty arrays in place of those let go of: for who asks a geometry only what kind of numbers it has. */
export function withKinds(geometry: BufferGeometry, look: () => void): void {
  const gone = (Object.values(geometry.attributes) as BufferAttribute[]).filter((a) => !a.array && kinds.has(a))
  for (const a of gone) a.array = new (kinds.get(a)!)(0)
  try {
    look()
  } finally {
    for (const a of gone) a.array = null as unknown as Numbers
  }
}
