/**
 * A skinned character read from its file, as everybody who shows it shares it: its scene in the bind pose, what covers it,
 * its clips and the moves made for its bones, and what is measured on it once (steps, palms, the room round its head).
 */
import { Box3, Vector3, type Mesh, type MeshStandardMaterial } from 'three'
import type { Registry } from '../registry/Registry'
import type { SceneUniforms } from '../render/SceneUniforms'
import { createSkinFace } from '../render/skinFace'
import { skinSurface } from '../render/skinSurface'
import { createLogger } from '../util/log'
import type { ModelDef } from './defs'
import { readGltf, readPictures } from './gltfFile'
import { HANG, addFists, armStand, palmsOf, spreadArms, trayTurn } from './hands'
import { headroomOf } from './headroom'
import { buildMove, movesArm, overlays, standing } from './moves'
import { PictureSet, type Sizes } from './pictures'
import { channelsOf, stretchedFirst } from './skinDye'
import { furGeometry } from './skinFur'
import { setKinds, setThin } from './skinKinds'
import type { Motions } from './skinnedMotions'
import { OWN_LAYS, borrowClips, goodStride, handTurn, measureSteps, rootBone, solesOf } from './skinnedTemplate'
import { LAYS, type Coat, type Template } from './skinnedTypes'
import { addSoftBones } from './softParts'
import { trunkroomOf } from './trunkroom'
import { WAIST } from './upperMoves'

const log = createLogger('skinned')

/** Where the eyes are, more or less, in a file that doesn't say (its units). */
const EYE_LEVEL = 1.4
/** What the bone the head turns on is called: in the game's own files, and in Mixamo's. */
const HEADS = ['spine005', 'mixamorigHead', 'Head']

/** Throws if there is no such character or its file cannot be had. `light`: from its lighter file, if it has one. */
export async function readTemplate(
  id: string,
  light: boolean,
  { uniforms, models, motions, sizes }: { uniforms: SceneUniforms; models: Registry<ModelDef>; motions: Motions; sizes: Sizes },
): Promise<Template> {
  const def = models.get(id)
  const file = light ? def?.skinned?.light : undefined
  const url = file ? models.get(file)?.url : def?.url
  if (!def?.skinned || !url) throw new Error(`needs \`skinned\` and a .glb \`url\`${file ? ` (of "${file}")` : ''}`)
  // (its clips are read by themselves: whoever borrows them needs no body)
  const { scene, parser } = await readGltf(url, 'body')
  const pictures = await PictureSet.of(parser, url, readPictures, sizes)
  scene.updateMatrixWorld(true)
  const bounds = new Box3().setFromObject(scene)
  const size = bounds.getSize(new Vector3())
  const root = rootBone(scene)
  const k = def.skinned
  const coats: NonNullable<Template['coats']> = new Map()
  const plain = createSkinFace(k)
  scene.traverse((o) => {
    const m = o as Mesh
    if (!m.isMesh) return
    const src = m.material as MeshStandardMaterial
    setKinds(m.geometry, src.map, k.surfaces, light)
    setThin(m.geometry, k.soft ?? [])
    if (channelsOf(k).length) stretchedFirst(m.geometry)
    const coat: Coat = { make: (face, fur) => skinSurface(uniforms, src, face, fur), fur: null }
    // (this one keeps the pictures for all of them, and frees them with the template)
    m.material = coat.make(plain)
    coats.set(m.material, coat)
    src.dispose()
  })
  const lender = k.clipsFrom ? models.get(k.clipsFrom)?.skinned : undefined
  const from = await motions.of(k.clipsFrom ?? id, k.clipsFrom && file ? lender?.light : file)
  if (!from) throw new Error(`no clips of "${k.clipsFrom ?? id}"`)
  const clips = k.clipsFrom ? borrowClips(from, root) : new Map(from.clips)
  const moves = { ...lender?.moves, ...k.moves }
  let roles = k.clips
  if (k.clipsFrom) {
    const own = Object.entries(roles).filter(
      ([role, clip]) => clips.has(clip) || clip in moves || void log.warn(`model "${id}": no clip "${clip}" for "${role}"`),
    )
    roles = { ...lender?.clips, ...Object.fromEntries(own) }
  }
  const hits: Record<string, number> = {}
  const uppers = new Set<string>()
  const holding = k.hold ?? lender?.hold ?? {}
  const grabbing = k.grab ?? lender?.grab ?? {}
  const idle = clips.get(roles.idle ?? 'idle')
  const scale = k.height / Math.max(0.01, size.y)
  const palms = palmsOf(scene, scale)
  const neck = HEADS.map((name) => scene.getObjectByName(name)).find((o) => o)
  const room = neck ? headroomOf(scene, neck, k.soft ?? [], scale) : null
  const pose = standing(scene, idle)
  const trunk = room && trunkroomOf(scene, pose, room, k.soft ?? [])
  const asked = new Set(Object.values(roles))
  const make = (name: string, to = room) => {
    const move = moves[name]!
    return buildMove(name, move, scene, root!, idle, { palms, room: to, trunk: move.tool ? null : trunk, pose })
  }
  for (const [name, move] of Object.entries(moves)) {
    if (move.variant && !asked.has(name)) continue
    if (root) clips.set(name, make(name))
    hits[name] = move.hit * move.seconds
    if (move.upper && scene.getObjectByName(WAIST)) uppers.add(name)
  }
  const turns = { hold: holding, grab: grabbing, ...OWN_LAYS }
  const lays = Object.fromEntries(LAYS.map((name) => [name, overlays(scene, pose, turns[name])])) as Template['lays']
  // the hand as it is with the arm held up: its own turns laid over each bone from the shoulder down
  const arms = k.arms ? spreadArms(scene, pose, k.arms) : []
  const grip = handTurn(scene, pose.stand, [...arms, ...lays.hold])
  const up = trayTurn(scene)
  const tray = { turn: up, grip: handTurn(scene, pose.stand, [...arms, ...lays.hold, ...up]) }
  const down = overlays(scene, pose, HANG)
  const hang = { turn: down, grip: handTurn(scene, pose.stand, [...arms, ...down]) }
  const soles = solesOf(scene, bounds.min.y)
  const steps = (role: string) => {
    const s = measureSteps(scene, clips.get(roles[role] ?? role), soles, bounds.min.y, role)
    return { ...s, stride: s.stride * scale }
  }
  const walk = clips.get(roles.walk ?? 'walk')
  const leg = ['shinL', 'footL'].reduce((sum, n) => sum + (scene.getObjectByName(n)?.position.length() ?? 0), 0)
  if (walk && k.clipsFrom) clips.set(walk.name, goodStride(scene, walk, soles, bounds.min.y, leg))
  const idleRise = steps('idle').rise
  const walkSteps = steps('walk')
  const runSteps = steps('run')
  // (last: the clips and moves above are for the bones of the file)
  const soft = addSoftBones(scene, k.soft ?? [])
  const fists = addFists(scene, scale)
  // (fur after them: it hangs on the same bones as the ears and the tail it grows on)
  if (!light)
    scene.traverse((o) => {
      const coat = coats.get((o as Mesh).material)
      if (coat) coat.fur = furGeometry((o as Mesh).geometry)
    })
  return {
    scene,
    pictures,
    face: (as = k) => createSkinFace(as),
    coats,
    clips,
    fitted: root && room ? { room, moves: Object.keys(moves).filter((name) => clips.has(name) && movesArm(moves[name]!)), make, under: new Map() } : null,
    hits,
    uppers,
    lays,
    arms,
    still: armStand(scene, pose.stand),
    soft,
    grip,
    tray,
    hang,
    fists,
    scale,
    sole: bounds.min.y,
    eyeLevel: k.eyes ? (k.eyes.left[1] + k.eyes.right[1]) / 2 : bounds.min.y + EYE_LEVEL,
    collar: k.neck,
    neck: neck && { bone: neck.name, at: neck.getWorldPosition(new Vector3()) },
    soles,
    roles,
    walkPace: k.walkPace,
    runPace: k.runPace,
    idleRise,
    walkSteps,
    runSteps,
    gait: k.gait,
  }
}
