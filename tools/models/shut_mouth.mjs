// A mouth modelled open is closed, in place: node tools/models/shut_mouth.mjs file.glb,x,y,rx,ry …
// Inside the ellipse on the front of the head (the file's units) the skin is laid over the hollow as it runs round it,
// for a mouth the game draws (`skinned.mouth.drawn`), and what faces back there (the inside of the mouth) is taken away
// and the holes left at its corners are closed. What was painted there goes with skin_pictures.mjs.
import { readFileSync, writeFileSync } from 'node:fs'
import { readSkin, writeSkin } from './skin_glb.mjs'
import { closeHoles, dropBacks, smoothOver } from './hollow.mjs'

for (const arg of process.argv.slice(2)) {
  const [path, ...numbers] = arg.split(',')
  const [x, y, rx, ry] = /** @type {[number, number, number, number]} */ (numbers.map(Number))
  if (!path || numbers.length !== 4 || numbers.some((n) => Number.isNaN(Number(n))))
    throw new Error('usage: node tools/models/shut_mouth.mjs file.glb,x,y,rx,ry …')
  const file = readFileSync(path)
  const skin = readSkin(file)
  const mark = { x, y, rx, ry }
  console.log(path, smoothOver(skin, mark), 'corners laid,', dropBacks(skin, mark), 'triangles of the inside gone,', closeHoles(skin, mark), 'added over holes')
  writeFileSync(path, writeSkin(file, skin))
}
