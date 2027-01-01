/** What stands at the back of the picture and the sun's patch in a room, drawn by GLSL and by nodes; put on a page by ../nodes-sky.e2e.ts. */
import * as THREE from 'three'
import type { PluginApi } from '../../../src/sdk'
import { NodeKit } from '../../../src/engine/render/nodes/kit'
import { backdropNodes, skyNodes } from '../../../src/engine/render/nodes/sky'
import { RoomBackdrop } from '../../../src/engine/render/RoomBackdrop'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { createSkyUniforms, SkyDome } from '../../../src/engine/render/SkyDome'
import { stylize } from '../../../src/engine/render/style'
import { buildWindowSun } from '../../../src/plugins/rooms/windowSun'

/** `sun`, `moon` (its age, 0…1): they stand in the sky; `under`: the camera sees the deep below the horizon; `clouds`: how many of them. */
export interface Sky {
  sun?: boolean
  moon?: number
  stars?: boolean
  clouds?: boolean
  fog?: number
  under?: boolean
}
export interface Patch {
  panes?: [number, number]
  blinds?: number
  leaves?: number
  curve?: number
}
/**
 * One of `sky`, `backdrop`, `patch`. `into`: a half-float picture of its own, as the game draws, instead of the canvas;
 * `turns`: the canvas, then the picture, then the canvas again, with one material.
 */
export interface Look {
  sky?: Sky
  backdrop?: boolean
  patch?: Patch
  into?: boolean
  turns?: boolean
}
const [W, H] = [480, 300]
const RAD = Math.PI / 180

type Drawing = { scene: THREE.Scene; camera: THREE.PerspectiveCamera; later?: () => void }

function sky(nodes: boolean, { sun, moon, stars, clouds, fog = 0, under }: Sky): Drawing {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(32, W / H, 0.5, 600)
  camera.position.set(4, 18, 30)
  camera.lookAt(-1, under ? 14 : 23, 0)
  camera.updateMatrixWorld()
  const shared = createSkyUniforms()
  const dome = new SkyDome(shared, { value: 7.7 }, scene)
  const u = dome.uniforms
  u.unproject.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse)
  u.eye.value.copy(camera.position)
  const way = camera.getWorldDirection(new THREE.Vector3())
  u.forwardXZ.value.set(way.x, way.z).normalize()
  u.horizonAngle.value = -0.05
  const night = moon !== undefined
  u.horizon.value.set(night ? 0x1d2850 : 0x9fd3e6)
  u.zenith.value.set(night ? 0x0a1030 : 0x2f6fb5)
  u.under.value.set(0x0b3a4a)
  u.fog.value = fog
  u.pixel.value = (2 * Math.tan((camera.fov * RAD) / 2)) / H
  const place = (at: THREE.Vector4, x: number, y: number, size: number) => {
    const to = new THREE.Vector3(x, y, 0.5).unproject(camera).sub(camera.position).normalize()
    at.set(to.x, to.y, to.z, size * RAD)
  }
  // (neither is in the sky until it is put there)
  u.sunAt.value.w = u.moonAt.value.w = 0
  if (sun) {
    u.sunColor.value.set(0xffe0b0)
    place(u.sunAt.value, 0.4, 0.45, 0.9)
  }
  if (night) {
    u.moonColor.value.set(0x9fb6ff)
    place(u.moonAt.value, -0.3, 0.3, 2)
    u.moonAge.value = moon
  }
  if (stars) {
    u.stars.value = 1.7
    u.starSize.value = 0.05 * RAD
  }
  if (clouds) {
    const [w, h] = [60, 38]
    const data = new Float32Array(w * h * 4)
    for (let i = 0; i < w * h; i++) {
      const thick = 0.5 + 0.5 * Math.sin((i % w) * 0.35) * Math.cos(Math.floor(i / w) * 0.4 + (i % w) * 0.1)
      data.set([0.8 * thick, 0.75 * thick, 0.7 * thick, 1 - thick], i * 4)
    }
    const picture = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType)
    picture.minFilter = picture.magFilter = THREE.LinearFilter
    picture.needsUpdate = true
    u.clouds.value = picture
    u.cloudy.value = 1
  }
  dome.visible = true
  if (nodes) dome.drawBy(skyNodes)
  return { scene, camera }
}

function backdrop(nodes: boolean): Drawing {
  const scene = new THREE.Scene()
  const behind = new RoomBackdrop(scene)
  behind.top.set(0x24345c)
  behind.bottom.set(0xe0a070)
  behind.glow.set(0xffe2b4)
  behind.visible = true
  if (nodes) behind.drawBy(backdropNodes)
  return { scene, camera: new THREE.PerspectiveCamera() }
}

function patch(kit: NodeKit | null, uniforms: ReturnType<typeof createSceneUniforms>, { panes = [1, 1], blinds = 0, leaves = 0, curve = 0 }: Patch): Drawing {
  uniforms.style.uCurve.value = curve
  uniforms.style.uCurveDir.value.set(0.3, -0.95).normalize()
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x2a2018)
  const render = { three: THREE, stylize: (m: THREE.Material) => stylize(uniforms, m), nodesFor: () => kit }
  const box = { x0: 0, z0: 0, w: 10, d: 9 }
  const run = { side: 'north', plane: 1, out: [0, -1] } as never
  const windows = [
    { run, a: 2.2, b: 4.2 },
    { run, a: 5.4, b: 7.6 },
  ]
  // two rooms and one built later: each has numbers of its own, and those that change after the first picture reach it
  const enter = (n: number) => {
    const made = buildWindowSun({ render } as unknown as PluginApi, windows, box as never, 0, 0.8, 2.6, n ? blinds : blinds * 2)
    made.mesh.position.set(n === 1 ? -1.5 : -8.5, 0, n === 2 ? 3.5 : 0)
    scene.add(made.mesh)
    return made
  }
  const rooms = [enter(0), enter(1)]
  const look = {
    light: 0.62,
    pool: 0.45,
    panesX: panes[0],
    panesY: panes[1],
    bar: 0.07,
    soft: 0.018,
    fade: 0.08,
    margin: 0.3,
    leaves,
    leafSize: 1,
    leafSpeed: 0.12,
  }
  const dir = new THREE.Vector3(-0.45, 0.62, -0.7).normalize().toArray()
  const lit = (color: number, opacity: number, time: number) => {
    for (const [n, room] of rooms.entries()) room.update(dir, new THREE.Color(color), opacity - n * 0.2, time + n, new Set(), 0, look)
  }
  lit(0x303030, 0.3, 0)
  const camera = new THREE.PerspectiveCamera(40, W / H, 0.5, 100)
  camera.position.set(0, 9, 10)
  camera.lookAt(0, 0, 3.6)
  return { scene, camera, later: () => (rooms.push(enter(2)), lit(0xffe6c0, 0.95, 20)) }
}

/** What is drawn, 255 for white, and how many shader programs it took. */
async function draw(nodes: boolean, look: Look): Promise<{ pixels: Float32Array; programs: number }> {
  const renderer = new THREE.WebGLRenderer({ antialias: false })
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.setSize(W, H, false)
  const uniforms = createSceneUniforms()
  const kit = nodes ? new NodeKit(renderer, uniforms) : null
  const { scene, camera, later } = look.sky ? sky(nodes, look.sky) : look.patch ? patch(kit, uniforms, look.patch) : backdrop(nodes)
  const picture = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType })
  const frames = async (into: boolean) => {
    renderer.setRenderTarget(into ? picture : null)
    for (let i = 0; i < 2; i++) {
      renderer.render(scene, camera)
      await Promise.resolve()
    }
  }
  await frames(!!look.into)
  later?.()
  if (look.turns) await frames(!look.into)
  await frames(!!look.into)
  let pixels: Float32Array
  if (look.into) {
    const half = new Uint16Array(W * H * 4)
    renderer.readRenderTargetPixels(picture, 0, 0, W, H, half)
    pixels = Float32Array.from(half, (n) => THREE.DataUtils.fromHalfFloat(n) * 255)
  } else {
    const gl = renderer.getContext()
    const bytes = new Uint8Array(W * H * 4)
    renderer.render(scene, camera)
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
    pixels = Float32Array.from(bytes)
  }
  const programs = renderer.info.programs!.length
  renderer.dispose()
  renderer.forceContextLoss()
  return { pixels, programs }
}

/** What was drawn, to be looked at. */
function show(pixels: Float32Array): string {
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H })
  const [to, data] = [canvas.getContext('2d')!, new ImageData(W, H)]
  for (let y = 0; y < H; y++) data.data.set(pixels.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4)
  for (let i = 3; i < data.data.length; i += 4) data.data[i] = 255
  to.putImageData(data, 0, 0)
  return canvas.toDataURL()
}

/** How far apart the two are on average and at most (of 255), how many colours the picture has, and the programs each took. */
async function compare(look: Look): Promise<{ mean: number; most: number; colours: number; programs: number[]; pictures: string[] }> {
  const [a, b] = [await draw(false, look), await draw(true, look)]
  let [sum, most] = [0, 0]
  const colours = new Set<number>()
  for (let i = 0; i < a.pixels.length; i++) {
    const apart = Math.abs(a.pixels[i]! - b.pixels[i]!)
    sum += apart
    // (written so that what is no number at all is the furthest)
    if (!(apart <= most)) most = Number.isNaN(apart) ? Infinity : apart
    if (i % 4 === 0) colours.add((a.pixels[i]! << 16) | (a.pixels[i + 1]! << 8) | a.pixels[i + 2]!)
  }
  return { mean: sum / a.pixels.length, most, colours: colours.size, programs: [a.programs, b.programs], pictures: [show(a.pixels), show(b.pixels)] }
}

Object.assign(globalThis, { compare })
