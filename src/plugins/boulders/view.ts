/** The rocks as they are drawn: sculpted stones merged by pieces of the island, their moss, foam and what of them stands in the water. */
import type { PluginApi, WaterObstacle } from '@sdk'
import { RockClearance } from './clearance'
import type { Config } from './config'
import { dampness, mossOn } from './moss'
import type { Ground, RockSite } from './sites'
import { rockShape } from './rockShape'
import { STONE_COLOR, STONE_NOISE, STONE_RELIEF } from './stone'
import { waterlineObstacle } from './waterline'

type THREE = PluginApi['render']['three']
type InstancedMesh = InstanceType<THREE['InstancedMesh']>
type Mesh = InstanceType<THREE['Mesh']>
type Geometry = NonNullable<ConstructorParameters<THREE['InstancedMesh']>[0]>

/** What a piece of the island's rocks is in the picture and in the water. */
interface Piece {
  mesh: Mesh
  obstacles: WaterObstacle[]
  foam: Array<{ x: number; y: number; z: number; size: number }>
}

/** The water lies this far under its block's top. */
const WATER_SINK = 0.12
/** `above` of rocks on dry land: well over any water; what is over it is how far the rock comes up with deep snow. */
const DRY = 9
const FOAM_NOISE = `
float fHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float fNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fHash(i), fHash(i + vec2(1.0, 0.0)), f.x), mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`

export class BouldersView {
  readonly clearance = new RockClearance(65536)
  private readonly pieces = new Map<number, Piece>()
  private foamMesh: InstancedMesh | null = null
  private foamGeo: Geometry
  private foamMat: InstanceType<THREE['MeshBasicMaterial']>
  private geometries: Geometry[] = []
  private material: InstanceType<THREE['MeshLambertMaterial']>
  private uniforms = { uRockSnow: { value: 0 } }
  private T: THREE

  constructor(
    private api: PluginApi,
    private cfg: Config,
  ) {
    this.T = api.render.three
    const mat = new this.T.MeshLambertMaterial({ vertexColors: true })
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms)
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute vec3 local;\nattribute float above;\nuniform float uRockSnow;\nvarying vec3 vRockPos;\nvarying float vAbove;',
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          transformed.y += max(0.0, above - ${DRY.toFixed(1)}) * min(1.0, uRockSnow * 1.5);
          vRockPos = local;
          vAbove = above;`,
        )
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vRockPos;\nvarying float vAbove;\n' + STONE_NOISE)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
        {
          ${STONE_COLOR}
          // lichen in round spots
          float spot = smoothstep(0.7, 0.76, rNoise(vRockPos * 6.0 + 31.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46, 0.47, 0.33), spot * 0.35);
          // a dark wet band over the waterline, weed at its foot
          float wetBand = 1.0 - smoothstep(0.06, 0.2, vAbove + (cloud - 0.5) * 0.12);
          diffuseColor.rgb *= 1.0 - 0.42 * wetBand;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.13, 0.05), 0.5 * (1.0 - smoothstep(-0.02, 0.08, vAbove + (grain - 0.5) * 0.1)));
        }`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
        ${STONE_RELIEF}`,
        )
    }
    mat.customProgramCacheKey = () => 'boulders'
    this.material = api.render.stylize(mat, { weather: true })
    // Lacy animated shoreline foam collar around water-standing boulders (Stage 22, 1 batched draw call)
    this.foamGeo = new this.T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    const fmat = new this.T.MeshBasicMaterial({ color: '#f6fcff', transparent: true, depthWrite: false, side: this.T.DoubleSide })
    fmat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vFoamUv;\nvarying float vFoamPhase;\nvarying float vFoamSize;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vFoamUv = uv;
          #ifdef USE_INSTANCING
            vFoamPhase = instanceMatrix[3][0] * 1.7 + instanceMatrix[3][2] * 2.3;
          #else
            vFoamPhase = 0.0;
          #endif
          vFoamSize = 1.0;
          #ifdef USE_INSTANCING
            vFoamSize = length(instanceMatrix[0].xyz);
          #endif`,
        )
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec2 vFoamUv;\nvarying float vFoamPhase;\nvarying float vFoamSize;\nuniform float uRockSnow;\nuniform float uTime;\n' +
            FOAM_NOISE,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          {
            vec2 p = vFoamUv - 0.5;
            float r = length(p);
            // froth: bubbles of two drifting noises, thick against the stone and thinning outwards
            vec2 f = p * vFoamSize + vFoamPhase;
            vec2 warp = vec2(fNoise(f * 1.7 + uTime * 0.2), fNoise(f * 1.7 - uTime * 0.17 + 7.0)) - 0.5;
            float froth = fNoise((f + warp * 0.35) * 4.5 + vec2(uTime * 0.15, -uTime * 0.11)) * 0.6 + fNoise((f + warp * 0.35) * 10.0 - uTime * 0.2) * 0.4;
            float breathe = sin(uTime * 1.1 + vFoamPhase) * 0.015;
            float out1 = smoothstep(0.22, 0.46, r + breathe + warp.x * 0.07);
            // a collar of torn threads, closing up only right at the stone
            float threads = 1.0 - smoothstep(0.02, 0.09, abs(froth - 0.5));
            float alpha = max(threads * 0.8 * (1.0 - out1), smoothstep(0.0, 0.22, froth - mix(0.42, 1.2, smoothstep(0.2, 0.36, r + warp.x * 0.07))) * 0.7) * (1.0 - smoothstep(0.4, 0.5, r)) * (1.0 - smoothstep(0.8, 1.0, uRockSnow));
            if (alpha < 0.02) discard;
            diffuseColor.a *= alpha;
          }`,
        )
    }
    fmat.customProgramCacheKey = () => 'boulder-foam'
    this.foamMat = api.render.stylize(fmat)
    this.reshape()
    api.onDispose(() => {
      this.clear()
      api.services.find('terrain:water')?.setObstacles?.('boulders', [])
      for (const g of this.geometries) g.dispose()
      this.material.dispose()
      this.foamGeo.dispose()
      this.foamMat.dispose()
    })
  }

  /** Make the stone shapes again (their settings changed). */
  reshape(): void {
    for (const g of this.geometries) g.dispose()
    const T = this.T
    const dark = new T.Color(this.cfg.dark)
    const light = new T.Color(this.cfg.light)
    const c = new T.Color()
    this.geometries = []
    // each shape twice: as it is, then simpler (for small rocks)
    for (let i = 0; i < this.cfg.shapes * 2; i++) {
      const s = i % this.cfg.shapes
      const detail = i < this.cfg.shapes ? this.cfg.detail : Math.max(1, this.cfg.detail - 1)
      const m = rockShape(s, { detail, lumps: this.cfg.lumps, chips: this.cfg.chips, squat: this.cfg.squat })
      const color = new Float32Array(m.shade.length * 3)
      // where moss would grow in patches (how much depends on where the rock stands and which way a face looks: build)
      const patches = new Float32Array(m.shade.length)
      for (let v = 0; v < m.shade.length; v++) {
        c.copy(dark).lerp(light, m.shade[v]!)
        patches[v] = Math.sin(m.position[v * 3]! * 9.1 + s) * Math.sin(m.position[v * 3 + 2]! * 7.3 - s) * 0.5 + 0.5
        color[v * 3] = c.r
        color[v * 3 + 1] = c.g
        color[v * 3 + 2] = c.b
      }
      const g: Geometry = new T.BufferGeometry()
      g.setAttribute('position', new T.BufferAttribute(m.position, 3))
      g.setAttribute('normal', new T.BufferAttribute(m.normal, 3))
      g.setAttribute('color', new T.BufferAttribute(color, 3))
      g.setAttribute('moss', new T.BufferAttribute(patches, 1))
      g.setIndex(new T.BufferAttribute(m.index, 1))
      this.geometries.push(g)
    }
  }

  /** The stone a rock is made from. */
  private stone(r: RockSite): Geometry {
    return this.geometries[r.shape + (r.size < this.cfg.plain ? this.cfg.shapes : 0)]!
  }

  /** Draw a piece of the island anew: these are its rocks now. `finish` once all are done. */
  build(key: number, rocks: readonly RockSite[], ground: Ground): void {
    this.drop(key)
    const T = this.T
    const { api, cfg } = this
    const obstacles: WaterObstacle[] = []
    const foam: Piece['foam'] = []
    const m = new T.Matrix4()
    const q = new T.Quaternion()
    const e = new T.Euler()
    const p = new T.Vector3()
    const sc = new T.Vector3()
    const v = new T.Vector3()
    const moss = new T.Color(cfg.moss)
    const stone = new T.Color()
    const noon = api.render.weather.noon
    const rules = { amount: cfg.mossAmount, dry: cfg.mossDry, lit: cfg.mossLit, reach: cfg.mossReach }
    const waterAt = (x: number, z: number) => (x < 0 || z < 0 || x >= ground.sizeX || z >= ground.sizeZ ? 0 : (ground.water[x + z * ground.sizeX] ?? 0))
    let nv = 0
    let ni = 0
    for (const r of rocks) {
      const g = this.stone(r)
      nv += g.getAttribute('position').count
      ni += g.index!.count
    }
    if (!ni) return
    // the rocks of one piece of the island make one mesh, whatever their shapes: few draw calls, and what is
    // out of the picture (or of the sun's) is skipped
    const position = new Float32Array(nv * 3)
    const normal = new Float32Array(nv * 3)
    const color = new Float32Array(nv * 3)
    const local = new Float32Array(nv * 3)
    // how far over the water round it (far, on dry land)
    const above = new Float32Array(nv)
    const index = new Uint32Array(ni)
    let at = 0
    let ai = 0
    for (const r of rocks) {
      const g = this.stone(r)
      const gp = g.getAttribute('position')
      const gn = g.getAttribute('normal')
      const gc = g.getAttribute('color')
      const gm = g.getAttribute('moss')
      const damp = dampness(r.x, r.z, waterAt, rules.reach)
      const water = waterAt(Math.floor(r.x), Math.floor(r.z))
      const ry = r.y + (water > 0 ? 0 : this.lowest(r, ground))
      // (no further than it is sunk: where the snow has been cleared its foot is in the ground still)
      const dry = DRY + (water > 0 ? 0 : cfg.cliffSnow * Math.max(0, ground.land[Math.floor(r.x) + Math.floor(r.z) * ground.sizeX]! - r.y))
      q.setFromEuler(e.set(r.tiltX, r.rotY, r.tiltZ))
      m.compose(p.set(r.x, ry, r.z), q, sc.setScalar(r.size))
      const k = 1 + (r.tone - 0.5) * 2 * cfg.toneJitter
      let radiusSq = 0,
        low = Infinity,
        high = -Infinity
      for (let i = 0; i < gp.count; i++) {
        const o = (at + i) * 3
        v.fromBufferAttribute(gp, i).toArray(local, o)
        v.applyMatrix4(m).toArray(position, o)
        radiusSq = Math.max(radiusSq, (v.x - r.x) ** 2 + (v.z - r.z) ** 2)
        low = Math.min(low, v.y)
        high = Math.max(high, v.y)
        above[at + i] = water > 0 ? v.y - water + WATER_SINK : dry
        v.fromBufferAttribute(gn, i).applyQuaternion(q).toArray(normal, o)
        // moss by where the face looks and how damp the rock's place is
        stone.setRGB(gc.getX(i) * k, gc.getY(i) * k, gc.getZ(i) * k).lerp(moss, mossOn(v.x, v.y, v.z, noon, damp, gm.getX(i), rules))
        color[o] = stone.r
        color[o + 1] = stone.g
        color[o + 2] = stone.b
      }
      for (let i = 0; i < g.index!.count; i++) index[ai++] = g.index!.getX(i) + at
      const radius = Math.sqrt(radiusSq)
      this.clearance.add(r.x, r.z, radius, low, high, key)
      const levels = new Set<number>()
      for (let z = Math.floor(r.z - radius); z <= Math.floor(r.z + radius); z++)
        for (let x = Math.floor(r.x - radius); x <= Math.floor(r.x + radius); x++) {
          const y = waterAt(x, z)
          if (y > 0 && y - 0.125 > low && y - 0.125 < high) levels.add(y - 0.125)
        }
      for (const y of levels) {
        const section = waterlineObstacle(position, g.index!.array, at, y)
        if (section) obstacles.push(section)
      }
      // Compatibility foam for the simple block-water renderer. Rounded water draws
      // its own contact slope and broken foam from this same geometry field.
      if (water > 0 && r.size >= 0.42) foam.push({ x: r.x, y: water - WATER_SINK, z: r.z, size: r.size * 1.55 })
      at += gp.count
    }
    const geo: Geometry = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(position, 3))
    geo.setAttribute('normal', new T.BufferAttribute(normal, 3))
    geo.setAttribute('color', new T.BufferAttribute(color, 3))
    geo.setAttribute('local', new T.BufferAttribute(local, 3))
    geo.setAttribute('above', new T.BufferAttribute(above, 1))
    geo.setIndex(new T.BufferAttribute(index, 1))
    geo.computeBoundingSphere()
    const mesh = new T.Mesh(geo, this.material)
    mesh.castShadow = cfg.castShadow
    mesh.receiveShadow = true
    mesh.visible = !api.interiors.current
    api.render.add(mesh, { cull: true })
    this.pieces.set(key, { mesh, obstacles, foam })
  }

  /** How far the ground is drawn over its blocks under a stone on dry land, where it is lowest: no side of it hangs. */
  private lowest(r: RockSite, ground: Ground): number {
    const { lift, snowDepth } = this.api.render.ground
    const y = ground.land[Math.floor(r.x) + Math.floor(r.z) * ground.sizeX]!
    let low = Infinity
    for (let i = 0; i < 5; i++) {
      const x = r.x + (i === 1 ? 1 : i === 2 ? -1 : 0) * r.size * 0.4
      const z = r.z + (i === 3 ? 1 : i === 4 ? -1 : 0) * r.size * 0.4
      low = Math.min(low, lift(x, z, y) - snowDepth(x, z))
    }
    return low
  }

  /** The pieces asked for are built: the water learns what stands in it. */
  finish(): void {
    const T = this.T
    // (in the same order whichever were built last: the water compares)
    const all = [...this.pieces].sort(([a], [b]) => a - b).map(([, piece]) => piece)
    this.api.services.get('terrain:water').setObstacles?.(
      'boulders',
      all.flatMap((p) => p.obstacles),
    )
    this.dropFoam()
    const wet = all.flatMap((p) => p.foam)
    if (!wet.length) return
    const m = new T.Matrix4()
    const q = new T.Quaternion()
    const p = new T.Vector3()
    const sc = new T.Vector3()
    const fm = new T.InstancedMesh(this.foamGeo, this.foamMat, wet.length)
    wet.forEach((w, i) => {
      m.compose(p.set(w.x, w.y, w.z), q, sc.setScalar(w.size))
      fm.setMatrixAt(i, m)
    })
    fm.renderOrder = 2
    fm.frustumCulled = false
    this.api.render.add(fm)
    this.foamMesh = fm
    this.showFoam()
  }

  showFoam(): void {
    if (this.foamMesh) this.foamMesh.visible = !this.api.interiors.current && this.api.engineConfig.render.terrain.style !== 'round'
  }

  snow(amount: number): void {
    this.uniforms.uRockSnow.value = amount
  }

  setVisible(v: boolean): void {
    for (const p of this.pieces.values()) p.mesh.visible = v
    this.showFoam()
  }

  /** The piece has no rocks any more, or is drawn anew. */
  drop(key: number): void {
    const piece = this.pieces.get(key)
    if (!piece) return
    this.pieces.delete(key)
    this.clearance.drop(key)
    this.api.render.remove(piece.mesh)
    piece.mesh.geometry.dispose()
  }

  clear(): void {
    for (const key of [...this.pieces.keys()]) this.drop(key)
    this.dropFoam()
  }

  private dropFoam(): void {
    if (!this.foamMesh) return
    this.api.render.remove(this.foamMesh)
    this.foamMesh.dispose()
    this.foamMesh = null
  }
}
