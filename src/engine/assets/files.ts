/**
 * The game's binary files (models), read when they are first needed. In the one-file game each lies in the page as a
 * block of text the browser does nothing with (tools/modelBlocks.ts); the first reader turns it into bytes and takes the
 * text off the page. A page that has its files beside it, a mod's file and the dev server are simply fetched.
 */

/** What a block on the page says it is: no kind of script, so nobody runs it. */
export const BLOCK_TYPE = 'application/octet-stream'

/** The bytes of the blocks read so far (a browser may keep them off its memory), to be read again after an unload. */
const taken = new Map<string, Blob>()

const nameOf = (url: string) => url.slice(url.lastIndexOf('/') + 1)

type FromBase64 = { fromBase64?(text: string): Uint8Array<ArrayBuffer> }

function bytesOf(text: string): Uint8Array<ArrayBuffer> {
  const at = (Uint8Array as FromBase64).fromBase64?.(text)
  if (at) return at
  const chars = atob(text)
  const bytes = new Uint8Array(chars.length)
  for (let i = 0; i < chars.length; i++) bytes[i] = chars.charCodeAt(i)
  return bytes
}

/** The bytes of the block with this file, taken off the page. */
function fromPage(url: string): Blob | undefined {
  // (an address that holds the file itself, or one made for it, names no block)
  if (/^(?:data|blob):/.test(url) || typeof document === 'undefined') return undefined
  const name = nameOf(url)
  let blob = taken.get(name)
  if (blob) return blob
  const block = document.getElementById(`file:${name}`)
  if (block?.tagName !== 'SCRIPT') return undefined
  blob = new Blob([bytesOf(block.textContent)])
  taken.set(name, blob)
  block.remove()
  return blob
}

/** A file of the game or of a mod, whole. */
export async function readFile(url: string): Promise<ArrayBuffer> {
  const blob = fromPage(url)
  if (blob) return blob.arrayBuffer()
  const answer = await fetch(url)
  if (answer.status >= 400) throw new Error(`${nameOf(url)}: ${answer.status}`)
  return answer.arrayBuffer()
}
