/** Of a model's pictures there is as little as will do: none on the page once the card has them, tiny ones while nobody sees them. */
import { SRGBColorSpace, Texture } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Loads } from '../../../src/engine/models/loads'
import { Pictures, PictureSet } from '../../../src/engine/models/pictures'

const bitmap = (side: number) => ({ width: side, height: side, close: vi.fn() })
type Bitmap = ReturnType<typeof bitmap>
beforeEach(() => void vi.stubGlobal('createImageBitmap', (_: unknown, o: { resizeWidth: number }) => Promise.resolve(bitmap(o.resizeWidth))))
afterEach(() => void vi.unstubAllGlobals())

/** As three does with a picture it draws with: hands it over if it is new, and asks for its place. */
function draw(t: Texture) {
  if (t.image) (t.onUpdate as unknown as (t: Texture) => void)(t)
  t.updateMatrix()
}
const side = (t: Texture) => ((t.image ?? t.userData.size) as { width: number }).width

async function file(px = 1024) {
  const color = new Texture(bitmap(px))
  const loads = new Loads()
  const pictures = new Pictures(loads)
  pictures.keep = 60
  const read = vi.fn((url: string) => Promise.resolve([new Texture(bitmap(url.includes('small') ? px / 2 : px))]))
  const set = await PictureSet.of({ associations: new Map<object, object>([[color, { textures: 0 }], [{}, { meshes: 0 }]]) as never }, 'a.glb', read) // prettier-ignore
  pictures.add(set)
  return { color, loads, pictures, read, set, wait: (seconds: number) => Array.from({ length: seconds }, () => pictures.drawn(1)) }
}

it('is let go of on the page once it is drawn, and still says how big it is', async () => {
  const { color, set } = await file()
  const image = color.image as Bitmap
  draw(color)
  expect([color.image, side(color)]).toEqual([null, 1024])
  expect(image.close).toHaveBeenCalledOnce()
  expect(Math.round(set.megabytes)).toBe(5)
})

it('gives way to a tiny one when nothing of the file was drawn for long, and is back once something is', async () => {
  const { color, loads, read, wait } = await file()
  draw(color)
  wait(59)
  expect(side(color)).toBe(1024)
  wait(3)
  expect(side(color)).toBe(64)
  // the tiny one stays on the page: it is wanted again
  draw(color)
  expect(side(color)).toBe(64)
  expect(read).not.toHaveBeenCalled()
  wait(1)
  expect([read.mock.calls.length, loads.pending]).toEqual([1, 1])
  await expect.poll(() => side(color)).toBe(1024)
  await expect.poll(() => loads.pending).toBe(0)
  // …and what is drawn all the time stays
  for (let i = 0; i < 200; i++) (draw(color), wait(1))
  expect([side(color), read.mock.calls.length]).toEqual([1024, 1])
})

it('whoever takes a picture of a thing waits for the whole one', async () => {
  const { color, pictures, wait } = await file()
  draw(color)
  wait(70)
  expect(side(color)).toBe(64)
  await pictures.ready({ traverse: (fn) => (fn({}), fn({ material: { map: color } })) })
  expect(side(color)).toBe(1024)
})

it('another size asked for while one is on its way is the one that is there in the end', async () => {
  const { color, read, set } = await file()
  draw(color)
  void set.again()
  await set.again('small.glb')
  expect([side(color), read.mock.lastCall]).toEqual([512, ['small.glb']])
})

it('a card that has lost everything gets it again, but for what nobody sees', async () => {
  const { color, pictures, read, wait } = await file()
  draw(color)
  pictures.readAgain()
  // (never without one, while it is read)
  expect(side(color)).toBe(64)
  await expect.poll(() => side(color)).toBe(1024)
  draw(color)
  wait(70)
  read.mockClear()
  pictures.readAgain()
  expect([read.mock.calls.length, side(color)]).toEqual([0, 64])
})

it('one there is no tiny one of (none could be made) is put back all the same after the card has lost everything', async () => {
  vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('no memory')))
  const { color, loads, pictures, read, set, wait } = await file()
  draw(color)
  expect(color.image).toBeNull()
  read.mockRejectedValueOnce(new Error('no network'))
  pictures.readAgain()
  await expect.poll(() => loads.pending).toBe(0)
  expect([color.image, set.resting]).toEqual([null, true])
  // (asked for again a little later, as others are)
  for (let i = 0; i < 12; i++) (draw(color), wait(1))
  await expect.poll(() => (color.image as Bitmap | null)?.width).toBe(1024)
  expect([read.mock.calls.length, set.resting]).toEqual([2, false])
  draw(color)
  wait(200)
  expect(color.image).toBeNull()
})

it('a file that cannot be read leaves what there is', async () => {
  const { color, loads, read, wait } = await file()
  draw(color)
  wait(70)
  read.mockRejectedValue(new Error('gone'))
  draw(color)
  wait(1)
  await expect.poll(() => loads.pending).toBe(0)
  expect(side(color)).toBe(64)
})

it('a card that has lost everything and a file that cannot be read now: tiny ones, and the whole ones a little later', async () => {
  const { color, loads, pictures, read, wait } = await file()
  draw(color)
  read.mockRejectedValueOnce(new Error('no network'))
  pictures.readAgain()
  await expect.poll(() => loads.pending).toBe(0)
  expect(side(color)).toBe(64)
  draw(color)
  wait(5)
  draw(color)
  expect(read).toHaveBeenCalledTimes(1) // (not with every picture of the game)
  for (let i = 0; i < 8; i++) (draw(color), wait(1))
  await expect.poll(() => side(color)).toBe(1024)
})

it('whoever still draws with the pictures of a file that is gone has tiny ones, not nothing', async () => {
  const { color, pictures, set } = await file()
  draw(color)
  pictures.drop(set)
  expect(side(color)).toBe(64)
  draw(color)
  expect((color.image as Bitmap).close).not.toHaveBeenCalled()
})

/** …of which somebody has a dyed one: `drawn` writes down how big the picture was each time it was made. */
async function dyed() {
  const it = await file()
  const drawn: number[] = []
  const draws = () => void drawn.push(side(it.color))
  /** One who is dyed comes. */
  const dye = async () => {
    await it.set.hold()
    draws()
    const forget = it.set.dyedFrom(it.color, draws)
    it.set.letGo()
    return forget
  }
  return { ...it, drawn, dye }
}

it('one that is shown only dyed is a tiny one, and is there again for whoever shows it as it is', async () => {
  const { color, drawn, dye, read, set, wait } = await dyed()
  await dye()
  expect([drawn, side(color), set.resting]).toEqual([[1024], 64, false])
  // (nobody misses it)
  for (let i = 0; i < 5; i++) wait(1)
  expect(read).not.toHaveBeenCalled()
  await set.hold()
  expect(side(color)).toBe(1024)
  await dye()
  expect(side(color)).toBe(1024)
  set.letGo()
})

it('two who are dyed at once have the whole one both', async () => {
  const { color, drawn, dye, read } = await dyed()
  await Promise.all([dye(), dye()])
  expect([drawn, side(color)]).toEqual([[1024, 1024], 64])
  expect(read).not.toHaveBeenCalled()
})

it('while somebody goes on choosing colours it stays, and goes a while after the last', async () => {
  const { color, drawn, dye, read, wait } = await dyed()
  for (let i = 0; i < 4; i++) {
    await dye()
    wait(5)
  }
  expect([drawn, read.mock.calls.length, side(color)]).toEqual([[1024, 1024, 1024, 1024], 1, 1024])
  wait(26)
  expect(side(color)).toBe(64)
})

it('a card that has lost everything: the dyed are made anew of the whole one, which is a tiny one again after that', async () => {
  const { color, drawn, dye, loads, pictures } = await dyed()
  const forget = await dye()
  pictures.readAgain()
  expect(side(color)).toBe(64)
  await expect.poll(() => loads.pending).toBe(0)
  expect([drawn, side(color)]).toEqual([[1024, 1024], 64])
  // (and of one that has gone nothing is made)
  forget()
  pictures.readAgain()
  await expect.poll(() => loads.pending).toBe(0)
  expect(drawn).toHaveLength(2)
})

it('…also of one there is no tiny one of: they are drawn again as soon as it is there', async () => {
  vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('no memory')))
  const { color, dye, loads, pictures, set } = await dyed()
  const drawn: unknown[] = []
  await dye()
  set.dyedFrom(color, () => void drawn.push((color.image as Bitmap | null)?.width))
  draw(color)
  pictures.readAgain()
  await expect.poll(() => loads.pending).toBe(0)
  expect(drawn).toEqual([1024])
})

it('…and one dyed while nothing is in its place is drawn once more when it is there', async () => {
  vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('no memory')))
  const { color, loads, pictures, read, set, wait } = await dyed()
  draw(color)
  read.mockRejectedValueOnce(new Error('no network'))
  pictures.readAgain()
  await expect.poll(() => loads.pending).toBe(0)
  // (it could not be read: who is dyed now is black)
  const drawn: unknown[] = []
  set.dyedFrom(color, () => void drawn.push((color.image as Bitmap | null)?.width))
  for (let i = 0; i < 12; i++) (draw(color), wait(1))
  await expect.poll(() => loads.pending).toBe(0)
  expect(drawn).toEqual([1024])
})

it('one dyed from the tiny one, since the file could not be read, is made anew when it can be', async () => {
  const { color, drawn, dye, loads, read, wait } = await dyed()
  draw(color)
  wait(70)
  read.mockRejectedValueOnce(new Error('no memory'))
  await dye()
  expect(drawn).toEqual([64])
  for (let i = 0; i < 12; i++) (draw(color), wait(1))
  await expect.poll(() => loads.pending).toBe(0)
  expect(drawn).toEqual([64, 1024])
})

/** A character's two pictures, both smaller while nobody looks at it closely. */
async function character(sizes = { color: 0.5, relief: 0.25, wholeFrom: 300 }) {
  const color = Object.assign(new Texture(bitmap(1024)), { colorSpace: SRGBColorSpace })
  const relief = new Texture(bitmap(1024))
  const pictures = new Pictures(new Loads())
  Object.assign(pictures.sizes, sizes)
  const read = vi.fn(() => Promise.resolve([new Texture(bitmap(1024)), new Texture(bitmap(1024))]))
  const set = await PictureSet.of({ associations: new Map<object, object>([[color, { textures: 0 }], [relief, { textures: 1 }]]) as never }, 'a.glb', read, pictures.sizes) // prettier-ignore
  pictures.add(set)
  const sides = () => [side(color), side(relief)]
  /** So many seconds of the game, each drawn with it (`pixels`: how large a block of it is on the screen). */
  const play = async (seconds: number, pixels = 200) => {
    for (let i = 0; i < seconds; i++) {
      // (a tiny one here is one that is only worn dyed)
      if (side(color) > 64) draw(color)
      draw(relief)
      set.seenAt(pixels)
      pictures.drawn(1)
      await new Promise((done) => setTimeout(done))
    }
  }
  return { color, relief, pictures, read, set, sides, play }
}

it('a character nobody looks at closely has smaller ones, made before the card ever gets the whole ones', async () => {
  const { color, play, read, set, sides } = await character()
  const whole = color.image as Bitmap
  await set.hold()
  expect(sides()).toEqual([512, 256])
  expect(whole.close).toHaveBeenCalledOnce()
  await play(40)
  expect([sides(), read.mock.calls.length]).toEqual([[512, 256], 0])
})

it('the one it is, or who is made for a picture, has them whole from the first', async () => {
  const { play, read, set, sides } = await character()
  const further = set.closely()
  await set.hold()
  await play(40)
  expect([sides(), read.mock.calls.length]).toEqual([[1024, 1024], 0])
  // …and a while after that no more
  further()
  await play(20)
  expect(sides()).toEqual([1024, 1024])
  await play(20)
  expect([sides(), read.mock.calls.length]).toEqual([[512, 256], 1])
})

it('whoever the camera comes near to has them whole, till it has been away for a while', async () => {
  const { play, read, set, sides } = await character()
  await set.hold()
  await play(5)
  await play(2, 320)
  expect([sides(), read.mock.calls.length]).toEqual([[1024, 1024], 1])
  await play(40, 320)
  await play(20)
  expect([sides(), read.mock.calls.length]).toEqual([[1024, 1024], 1])
  await play(20)
  expect([sides(), read.mock.calls.length]).toEqual([[512, 256], 2])
})

it('a file that cannot be read for that leaves what there is, and is tried again', async () => {
  const { play, read, set, sides } = await character()
  await set.hold()
  await play(2)
  read.mockRejectedValueOnce(new Error('no memory'))
  await play(2, 320)
  expect(sides()).toEqual([512, 256])
  await play(12, 320)
  expect([sides(), read.mock.calls.length]).toEqual([[1024, 1024], 2])
})

/** One of the file's pictures comes as nothing: it was read, and could not be unpacked. */
const unpacked = (color: number | null, relief: number | null) => [color, relief].map((px) => px && new Texture(bitmap(px))) as Array<Texture<Bitmap>>

it('a picture that cannot be unpacked leaves the one there is, and the file is not read again and again for it', async () => {
  const { play, read, set, sides } = await character()
  await set.hold()
  await play(2)
  read.mockResolvedValue(unpacked(null, 1024))
  await play(25, 320)
  expect(sides()).toEqual([512, 1024])
  expect(read.mock.calls.length).toBeLessThanOrEqual(3)
  read.mockResolvedValue(unpacked(1024, 1024))
  await play(12, 320)
  expect(sides()).toEqual([1024, 1024])
})

it('…nor while the tiny ones are in their places', async () => {
  const { color, loads, read, wait } = await file()
  draw(color)
  wait(70)
  read.mockResolvedValue([null as unknown as Texture<Bitmap>])
  for (let i = 0; i < 25; i++) {
    draw(color)
    wait(1)
    await expect.poll(() => loads.pending).toBe(0)
  }
  expect(side(color)).toBe(64)
  expect(read.mock.calls.length).toBeLessThanOrEqual(3)
  read.mockResolvedValue([new Texture(bitmap(1024))])
  for (let i = 0; i < 12; i++) (draw(color), wait(1))
  await expect.poll(() => side(color)).toBe(1024)
})

it('the files are read one after another for that, not all at once', async () => {
  const [a, b] = [await character(), await character()]
  a.pictures.add(b.set)
  for (const { set, relief } of [a, b]) {
    await set.hold()
    draw(relief)
    set.seenAt(320)
  }
  a.pictures.drawn(0.1)
  a.pictures.drawn(0.1)
  expect([a.read.mock.calls.length, b.read.mock.calls.length]).toEqual([1, 0])
  await expect.poll(() => (a.pictures.drawn(0.1), b.sides())).toEqual([1024, 1024])
})

it('the dyed are as large as the one they are made of, and are made anew when that changes', async () => {
  const { color, play, set, sides } = await character()
  const made: unknown[] = []
  await set.hold()
  made.push(set.sizeOf(color).width)
  set.dyedFrom(color, (size) => void made.push([size.width, side(color)]))
  set.letGo()
  await play(2)
  expect([made, sides()]).toEqual([[512], [64, 256]])
  await play(2, 320)
  expect([made, sides()]).toEqual([
    [512, [1024, 1024]],
    [64, 1024],
  ])
  await play(40)
  expect([made, sides()]).toEqual([
    [512, [1024, 1024], [512, 512]],
    [64, 256],
  ])
})

it('a picture taken of one (made to be seen closely) has them whole, whatever the game shows others with', async () => {
  const { color, pictures, set, sides } = await character()
  await set.hold()
  expect(sides()).toEqual([512, 256])
  set.closely()
  await pictures.ready({ traverse: (fn) => fn({ material: { map: color } }) })
  expect(sides()).toEqual([1024, 1024])
})

it('a card that has lost everything: the files of the one it is are read first, then those of whoever is dyed, then the rest', async () => {
  const pictures = new Pictures(new Loads())
  const order: string[] = []
  const file = async (name: string) => {
    const color = new Texture(bitmap(1024))
    const set = await PictureSet.of({ associations: new Map<object, object>([[color, { textures: 0 }]]) as never }, name, (url) => (order.push(url), Promise.resolve([new Texture(bitmap(1024))]))) // prettier-ignore
    pictures.add(set)
    draw(color)
    return { color, set }
  }
  const all = [await file('tree'), await file('dyed'), await file('hero')] as const
  all[1].set.dyedFrom(all[1].color, () => {})
  all[2].set.closely()
  pictures.readAgain()
  // (and who is drawn meanwhile does not go before its turn)
  for (const { color } of all) draw(color)
  pictures.drawn(0.02)
  expect(order).toEqual(['hero'])
  await expect.poll(() => all.map(({ color }) => side(color))).toEqual([1024, 64, 1024])
  expect(order).toEqual(['hero', 'dyed', 'tree'])
})
