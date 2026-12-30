// Closes the tears in characters' meshes and makes their light copies anew (no Blender needed):
// node tools/models/close_seams.mjs content/onboarding/models/kapa.glb [more.glb …]
// Kolyuchka: --quills=0.02,1.25 (behind this z and above this y, in the file's units, are quills: their pieces of the
// picture may merge, those of the face and the clothes may not)
// --keep=x0,x1,y0,y1,z0,z1 (any number of them, in the file's units): the light copy keeps every corner of the full one in
// this box (`keepLight` in characters.json, passed on by fit_character.mjs). A strap that lies on a sleeve needs it: the
// sleeve is painted like the strap where that covers it, and thinned out, it shows the paint beside the strap
// Run after rig_fit.py. Blender splits a mesh along the seams of its picture and thins each side on its own, so the
// sides part and what is behind shows through as short light dashes. Here the full file gets its sides joined again
// (no corner is moved, on the body or in the picture), and `<name>_light.glb` next to it is thinned from that as one
// closed skin, to as many triangles as it had. Pictures, skeletons and clips of both stay byte for byte. Whole files are
// left alone, but for a light copy with boxes to keep. (A light copy must share the full one's picture layout: those of
// `remesh` do not, and are whole anyway)
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { MeshoptSimplifier } from 'meshoptimizer'
import { closeSeams, openEdges } from './seams.mjs'
import { readSkin, writeSkin } from './skin_glb.mjs'

const { values, positionals: files } = parseArgs({
  allowPositionals: true,
  options: { quills: { type: 'string' }, keep: { type: 'string', multiple: true, default: [] } },
})
const [front, top] = values.quills?.split(',').map(Number) ?? []
const quills = values.quills ? { front, top } : undefined
const boxes = values.keep.map((box) => box.split(',').map(Number))
if (
  !files.length ||
  boxes.some((box) => box.length !== 6 || !box.every(Number.isFinite)) ||
  (quills && !(Number.isFinite(front) && Number.isFinite(top))) ||
  files.some((f) => !f.endsWith('.glb') || f.endsWith('_light.glb'))
)
  throw new Error(
    'usage: node tools/models/close_seams.mjs [--quills=front,top] [--keep=x0,x1,y0,y1,z0,z1 …] name.glb [more.glb …] (the full files, not the light ones)',
  )
await MeshoptSimplifier.ready

/** Files with a smaller share of torn sides than this are whole enough to be left alone. */
const WHOLE = 0.003
/** What a thinner mesh must keep besides its shape: how much a bent normal and a shifted picture cost. */
const NORMAL = 0.2
const PICTURE = 4
/** A piece of the picture this big (its share of all pieces) keeps its outline; scraps may merge into their neighbours. */
const PIECE = 0.008

const share = (skin) => {
  const { open, total } = openEdges(skin)
  return open.length / total
}

/** Corners whose piece of the picture keeps its outline: of the big pieces, or, given `quills`, all but the quills. */
function kept(skin, quills) {
  const { position, uv, index } = skin
  const count = position.length / 3
  if (quills) return Uint8Array.from({ length: count }, (_, i) => (position[i * 3 + 2] > quills.front && position[i * 3 + 1] < quills.top ? 2 : 0))
  // pieces: corners joined by triangles
  const parent = Array.from({ length: count }, (_, i) => i)
  const root = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]]
    return i
  }
  const area = new Float64Array(count)
  for (let t = 0; t < index.length; t += 3) for (const k of [1, 2]) parent[root(index[t + k])] = root(index[t])
  let all = 0
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t] * 2, index[t + 1] * 2, index[t + 2] * 2]
    const size = Math.abs((uv[b] - uv[a]) * (uv[c + 1] - uv[a + 1]) - (uv[c] - uv[a]) * (uv[b + 1] - uv[a + 1])) / 2
    area[root(index[t])] += size
    all += size
  }
  // (2: the simplifier's mark for a corner whose seam stays a seam)
  return Uint8Array.from({ length: count }, (_, i) => (area[root(i)] > PIECE * all ? 2 : 0))
}

/** Fewer triangles out of the same corners: both sides of a seam go together, so it stays closed. None goes from the `boxes`. */
function thin(skin, triangles, quills, boxes = []) {
  if (skin.index.length <= triangles * 3) return skin
  const { position, normal, uv } = skin
  const look = new Float32Array((position.length / 3) * 5)
  for (let i = 0; i < position.length / 3; i++) look.set([...normal.slice(i * 3, i * 3 + 3), uv[i * 2], uv[i * 2 + 1]], i * 5)
  const marks = kept(skin, quills)
  // (1: a corner that stays)
  for (let i = 0; i < marks.length; i++)
    if (boxes.some((box) => [0, 1, 2].every((a) => position[i * 3 + a] >= box[a * 2] && position[i * 3 + a] <= box[a * 2 + 1]))) marks[i] |= 1
  const [index] = MeshoptSimplifier.simplifyWithAttributes(
    Uint32Array.from(skin.index),
    Float32Array.from(position),
    3,
    look,
    5,
    [NORMAL, NORMAL, NORMAL, PICTURE, PICTURE],
    marks,
    triangles * 3,
    1,
    ['Permissive'],
  )
  return { ...skin, index: Array.from(index) }
}

/** Puts `skin` into the file in place of the mesh it had. */
function save(path, file, was, skin) {
  const bytes = writeSkin(file, skin)
  writeFileSync(path, bytes)
  const say = (s) => `${s.index.length / 3} triangles, ${(share(s) * 100).toFixed(2)}% torn`
  console.log(`${path}: ${say(was)} → ${say(skin)}; ${(file.length / 1024).toFixed(0)} → ${(bytes.length / 1024).toFixed(0)} KB`)
}

for (const path of files) {
  const file = readFileSync(path)
  let full = readSkin(file)
  if (share(full) > WHOLE) {
    const was = readSkin(file)
    closeSeams(full)
    // the corners added along the seams are mostly spare: back to as many triangles as there were
    full = thin(full, was.index.length / 3, quills)
    save(path, file, was, full)
  }
  const lightPath = path.replace(/\.glb$/, '_light.glb')
  if (!existsSync(lightPath)) continue
  const lightFile = readFileSync(lightPath)
  const was = readSkin(lightFile)
  // (with boxes to keep it is made anew in any case: the one there knows nothing of them)
  if (share(was) > WHOLE || boxes.length) save(lightPath, lightFile, was, thin(full, was.index.length / 3, quills, boxes))
}
