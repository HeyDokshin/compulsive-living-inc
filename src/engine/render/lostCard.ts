/** The graphics card may lose all it has (a phone's page in the background), and come back with nothing. */
import type { Pictures } from '../models/pictures'
import type { ChunkRenderer } from './ChunkRenderer'

type Ground = Pick<ChunkRenderer, 'reset' | 'letGo'>

export function survivesLostCard(canvas: EventTarget, renderer: { island: Ground; chunks: Ground }, pictures: Pick<Pictures, 'letGo' | 'readAgain'>): void {
  const grounds = () => new Set([renderer.island, renderer.chunks])
  // (what is made anew later is let go of now: the card that comes back knows nothing of it, and would say so for each)
  canvas.addEventListener('webglcontextlost', () => {
    pictures.letGo()
    for (const ground of grounds()) ground.letGo()
  })
  canvas.addEventListener('webglcontextrestored', () => {
    pictures.readAgain()
    // (nobody kept what the ground was drawn from)
    for (const ground of grounds()) ground.reset()
  })
}
