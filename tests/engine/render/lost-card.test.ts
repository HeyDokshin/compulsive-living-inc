/** The graphics card loses all it has and comes back: nothing of the old one is handed to the new one, and all is made anew. */
import { Texture } from 'three'
import { expect, it } from 'vitest'
import { Loads } from '../../../src/engine/models/loads'
import { Pictures, PictureSet } from '../../../src/engine/models/pictures'
import { survivesLostCard } from '../../../src/engine/render/lostCard'

it('what will be made anew is let go of while the card is lost, not after it has come back', async () => {
  const said: string[] = []
  const ground = (name: string) => ({ letGo: () => void said.push(`${name} gone`), reset: () => void said.push(`${name} anew`) })
  const island = ground('island')
  const color = new Texture({ width: 8, height: 8 })
  const pictures = new Pictures(new Loads())
  const associations = new Map<object, object>([[color, { textures: 0 }]])
  pictures.add(await PictureSet.of({ associations } as never, 'a.glb', () => new Promise(() => void said.push('read'))))
  // (as three does: it frees what it had when told, once)
  const free = () => (said.push('picture gone'), color.removeEventListener('dispose', free))
  color.addEventListener('dispose', free)
  const canvas = new EventTarget()
  const renderer = { island, chunks: island }
  survivesLostCard(canvas, renderer, pictures)
  canvas.dispatchEvent(new Event('webglcontextlost'))
  expect(said).toEqual(['picture gone', 'island gone'])
  said.length = 0
  renderer.chunks = ground('room')
  canvas.dispatchEvent(new Event('webglcontextrestored'))
  expect(said).toEqual(['read', 'island anew', 'room anew'])
})
