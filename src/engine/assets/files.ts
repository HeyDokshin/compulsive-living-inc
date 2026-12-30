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

/** A file that could not be had now: asked for later it may well be there. */
export class FileLost extends Error {}

/** Bytes that have come over the network so far: a big file on a slow line is on its way as long as this goes up. */
export const arrived = { bytes: 0 }

/** A file is asked for again after so long (ms) when the network fails, and then given up. */
const PAUSES = [400, 1500, 4000]
/** Nothing of any file for so long (ms): whoever still waits has been forgotten by the other side, and asks anew. */
const STALL = 15_000

async function whole(answer: Response): Promise<ArrayBuffer> {
  if (!answer.body) return answer.arrayBuffer()
  const parts: Uint8Array<ArrayBuffer>[] = []
  const reader = answer.body.getReader()
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    parts.push(part.value)
    arrived.bytes += part.value.byteLength
  }
  return new Blob(parts).arrayBuffer()
}

/** A file of the game or of a mod, whole. */
export async function readFile(url: string): Promise<ArrayBuffer> {
  const blob = fromPage(url)
  if (blob) return blob.arrayBuffer()
  for (let n = 0; ; n++) {
    let why: unknown
    const cut = new AbortController()
    let was = arrived.bytes
    const watch = setInterval(() => {
      if (arrived.bytes === was) cut.abort()
      was = arrived.bytes
    }, STALL)
    try {
      const answer = await fetch(url, { signal: cut.signal })
      if (!(answer.status >= 400)) return await whole(answer)
      why = answer.status
      // (it is not there, and will not be in a moment)
      if (answer.status < 500 && answer.status !== 429) n = PAUSES.length
    } catch (e) {
      why = e
    } finally {
      clearInterval(watch)
    }
    const pause = PAUSES[n]
    if (pause === undefined) throw new FileLost(`${nameOf(url)}: ${String(why)}`)
    await new Promise((done) => setTimeout(done, pause))
  }
}
