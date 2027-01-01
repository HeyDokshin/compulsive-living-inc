// A character from its source to the game's two files, with no Blender installed, only its Python package (`pip install bpy`):
// node tools/models/fit_character.mjs bruno content/events/models/bruno.glb --python path/to/python [--triangles 16000] [--light 5000]
// The key is that of tools/models/characters.json (joints: rig_measure.py shows where they are). The skeleton is the
// player's boy, unpacked for the package, which cannot read or write packed meshes. rig_fit.py runs twice, for the full
// file and for the light one next to it (`<name>_light.glb`); both are packed, and close_seams.mjs joins their seams.
// Nothing is written until all of it has worked. Sleeves, mouth and pictures (sleeves.mjs, shut_mouth.mjs,
// skin_pictures.mjs) are up to each character and come after.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { packSkin, unpackGlb } from './pack_glb.mjs'

const ROOT = resolve(import.meta.dirname, '../..')
const TOOLS = import.meta.dirname
const TABLE = join(TOOLS, 'characters.json')

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { python: { type: 'string' }, triangles: { type: 'string', default: '16000' }, light: { type: 'string', default: '5000' } },
})
const [key, out] = positionals
const [triangles, light] = [Number(values.triangles), Number(values.light)]
if (!key || !out?.endsWith('.glb') || out.endsWith('_light.glb') || positionals.length > 2 || !values.python || !(triangles > 0) || !(light > 0))
  throw new Error('usage: node tools/models/fit_character.mjs key out.glb --python <python with bpy> [--triangles 16000] [--light 5000]')
const table = JSON.parse(readFileSync(TABLE, 'utf8'))
if (!Object.hasOwn(table, key)) throw new Error(`fit_character: no ${key} in ${TABLE}`)
// (two runs of Blender would be for nothing)
if (!existsSync(dirname(resolve(out)))) throw new Error(`fit_character: no folder ${dirname(resolve(out))}`)
/** The light copy's boxes in the file's units: there y is up and the front is +z, in the table z is up and the front is -y. */
const kept = (table[key].keepLight ?? []).map((/** @type {number[]} */ [x0, x1, y0, y1, z0, z1]) => `--keep=${[x0, x1, z0, z1, -y1, -y0]}`)
/** A bare name is looked for among the commands, a path is taken from where this was called. */
const python = /[\\/]/.test(values.python) ? resolve(values.python) : values.python

const dir = mkdtempSync(join(tmpdir(), 'fit-'))
try {
  const rig = join(dir, 'rig.glb')
  writeFileSync(rig, unpackGlb(readFileSync(join(ROOT, 'content/player/models/boy.glb'))))
  const full = join(dir, 'full.glb')
  const files = /** @type {const} */ ([
    [full, triangles, 1024, resolve(out)],
    [join(dir, 'full_light.glb'), light, 512, resolve(out.replace(/\.glb$/, '_light.glb'))],
  ])
  for (const [file, target, picture] of files) {
    // the table's sources are named from the root of the project
    const args = ['-I', join(TOOLS, 'rig_fit.py'), '--', rig, TABLE, key, file, String(target), String(picture)]
    execFileSync(python, args, { cwd: ROOT, stdio: 'inherit' })
    writeFileSync(file, packSkin(readFileSync(file)))
  }
  execFileSync(process.execPath, [join(TOOLS, 'close_seams.mjs'), ...kept, full], { stdio: 'inherit' })
  for (const [file, , , to] of files) copyFileSync(file, to)
  console.log(files.map(([, , , to]) => to).join('\n'))
} finally {
  rmSync(dir, { recursive: true, force: true })
}
