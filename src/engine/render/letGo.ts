import type { BufferAttribute } from 'three'

function letGo(this: BufferAttribute): void {
  this.array = null as unknown as BufferAttribute['array']
}

/**
 * Keep no copy of this once the graphics card has its own: for what nobody reads again and what is made anew if the card
 * loses it (the ground: tens of megabytes of it).
 */
export const letGoOnceUploaded = (attribute: BufferAttribute): BufferAttribute => attribute.onUpload(letGo)
