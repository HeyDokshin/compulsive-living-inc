// Small faults of characters' finished files mended in place, for those whose source is not in incoming/ (no Blender needed):
// node tools/models/mend_parts.mjs [--mirror=box …] [--close=box …] [--smooth=box …] [--tuck=box …] [--part=box …] file.glb …
// A box is x0,x1,y0,y1,z0,z1 in the file's units.
// - `--mirror`: the loose pieces that lie whole in the box (whiskers) stand on the other side of the body too;
// - `--close`: holes there are closed however wide, each in the colour of its rim;
// - `--smooth`: light runs over the seams of the picture there (pieces of it stood out as patches with straight sides);
// - `--tuck`: the corners there take their paint from further inside their piece of the picture (the next piece's showed
//   along the edge as a line);
// - `--part`: legs grown together there (two cuffs in one piece) are taken apart, and each is closed.
// Nothing else changes: pictures, skeleton and clips are carried over byte for byte.
import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { partLegs } from './legs.mjs'
import { closeWide, mirrorPieces, openEdges, smoothSeams, tuckIn } from './seams.mjs'
import { boneNames, readSkin, writeSkin } from './skin_glb.mjs'

const list = /** @type {const} */ ({ type: 'string', multiple: true, default: [] })
const { values, positionals: files } = parseArgs({ allowPositionals: true, options: { mirror: list, close: list, smooth: list, tuck: list, part: list } })

/** Whether a place is in one of the boxes of an option. @param {'mirror' | 'close' | 'smooth' | 'tuck' | 'part'} name */
function inside(name) {
  const boxes = values[name].map((text) => {
    const box = text.split(',').map(Number)
    if (box.length !== 6 || !box.every(Number.isFinite)) throw new Error(`mend_parts: --${name} takes x0,x1,y0,y1,z0,z1, got "${text}"`)
    return /** @type {[number, number, number, number, number, number]} */ (box)
  })
  return (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) =>
    boxes.some(([x0, x1, y0, y1, z0, z1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1 && z >= z0 && z <= z1)
}
const [mirror, close, smooth, tuck, part] = [inside('mirror'), inside('close'), inside('smooth'), inside('tuck'), inside('part')]

if (!files.length)
  throw new Error('usage: node tools/models/mend_parts.mjs [--mirror=box …] [--close=box …] [--smooth=box …] [--tuck=box …] [--part=box …] file.glb …')
for (const path of files) {
  const file = readFileSync(path)
  const skin = readSkin(file)
  const parted = partLegs(skin, part, boneNames(file))
  closeWide(skin, part)
  const [pieces, { holes, cut }, turned, drawn] = [
    mirrorPieces(skin, mirror, boneNames(file)),
    closeWide(skin, close),
    smoothSeams(skin, smooth),
    tuckIn(skin, tuck),
  ]
  writeFileSync(path, writeSkin(file, skin))
  console.log(
    path,
    parted,
    'triangles between the legs gone,',
    pieces,
    'pieces mirrored,',
    holes,
    'holes closed,',
    turned,
    'corners turned,',
    drawn,
    'drawn in;',
    openEdges(skin).open.length,
    'open sides left',
  )
  if (cut) console.log(path, cut, 'holes go on outside the box of --close and stay open: it is too tight')
}
