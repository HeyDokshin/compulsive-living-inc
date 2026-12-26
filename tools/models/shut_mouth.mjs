// A mouth modelled open is closed, in place: node tools/models/shut_mouth.mjs file.glb,x,y,rx,ry …
// Inside the ellipse on the front of the head (the file's units) the skin is laid over the hollow as it runs round it,
// for a mouth the game draws (`skinned.mouth.drawn`). What was painted there goes with skin_pictures.mjs.
import { readFileSync, writeFileSync } from 'node:fs'
import { readSkin, writeSkin } from './skin_glb.mjs'
import { smoothOver } from './hollow.mjs'

for (const arg of process.argv.slice(2)) {
  const [path, ...numbers] = arg.split(',')
  const [x, y, rx, ry] = /** @type {[number, number, number, number]} */ (numbers.map(Number))
  if (!path || numbers.length !== 4 || numbers.some((n) => Number.isNaN(Number(n))))
    throw new Error('usage: node tools/models/shut_mouth.mjs file.glb,x,y,rx,ry …')
  const file = readFileSync(path)
  const skin = readSkin(file)
  console.log(path, smoothOver(skin, { x, y, rx, ry }), 'corners laid')
  writeFileSync(path, writeSkin(file, skin))
}
