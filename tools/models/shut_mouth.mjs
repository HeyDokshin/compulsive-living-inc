// A mouth modelled open is closed, in place: node tools/models/shut_mouth.mjs [--by=full.glb] file.glb,x,y,rx,ry[,deep] …
// Inside the ellipse on the front of the head (the file's units) the skin is laid over the hollow as it runs round it,
// for a mouth the game draws (`skinned.mouth.drawn`), and what faces back there (the inside of the mouth) is taken away
// and the holes left at its corners are closed. What was painted there goes with skin_pictures.mjs.
// - `deep`: it is no hollow but a groove, not deeper than this: what lies deeper stays where it is, and nothing is taken away;
// - `--by`: the form is read from this file (for a light copy: its corners then lie where the full one's do).
import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { readSkin, writeSkin } from './skin_glb.mjs'
import { closeHoles, dropBacks, smoothOver } from './hollow.mjs'

const { values, positionals } = parseArgs({ allowPositionals: true, options: { by: { type: 'string' } } })
const by = values.by ? readSkin(readFileSync(values.by)) : undefined
for (const arg of positionals) {
  const [path, ...numbers] = arg.split(',')
  const [x, y, rx, ry, deep] = /** @type {[number, number, number, number, number?]} */ (numbers.map(Number))
  if (!path || (numbers.length !== 4 && numbers.length !== 5) || numbers.some((n) => Number.isNaN(Number(n))))
    throw new Error('usage: node tools/models/shut_mouth.mjs [--by=full.glb] file.glb,x,y,rx,ry[,deep] …')
  const file = readFileSync(path)
  const skin = readSkin(file)
  const mark = { x, y, rx, ry, deep }
  const laid = smoothOver(skin, mark, by)
  const [gone, added] = deep === undefined ? [dropBacks(skin, mark), closeHoles(skin, mark)] : [0, 0]
  console.log(path, laid, 'corners laid,', gone, 'triangles of the inside gone,', added, 'added over holes')
  writeFileSync(path, writeSkin(file, skin))
}
