// Puts the whole of a character's sleeves on the arms (no Blender needed):
// node tools/models/sleeves.mjs --edge=0.4 --under=0.76 --over=1.12 --shoulder=0.31 content/villagers/models/klyaksa.glb [more.glb …]
// Past `edge` (from the middle, the file's units) between `under` and `over` everything is sleeve; `shoulder` is where the arm
// begins to turn. Run after rig_fit.py when a thick sleeve is thicker than its `armR`: its underside was left on the
// spine, and hangs in shards as soon as the arm goes up. The light copy next to it is put right as well. Shape, picture,
// skeleton and clips stay as they are.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { boneNames, readSkin, writeSkin } from './skin_glb.mjs'
import { wholeSleeves } from './sleeve_weights.mjs'

const { values, positionals: files } = parseArgs({
  allowPositionals: true,
  options: { edge: { type: 'string' }, under: { type: 'string' }, over: { type: 'string' }, shoulder: { type: 'string' } },
})
const at = { edge: Number(values.edge), under: Number(values.under), over: Number(values.over), shoulder: Number(values.shoulder) }
if (!files.length || !Object.values(at).every(Number.isFinite) || files.some((f) => !f.endsWith('.glb') || f.endsWith('_light.glb')))
  throw new Error('usage: node tools/models/sleeves.mjs --edge= --under= --over= --shoulder= name.glb [more.glb …] (the full files, not the light ones)')

for (const full of files)
  for (const file of [full, full.replace(/\.glb$/, '_light.glb')].filter((f) => existsSync(f))) {
    const bytes = readFileSync(file)
    const skin = readSkin(bytes)
    const moved = wholeSleeves(skin, boneNames(bytes), at)
    writeFileSync(file, writeSkin(bytes, skin))
    console.log(`${file}: ${moved} corners moved to the arms`)
  }
