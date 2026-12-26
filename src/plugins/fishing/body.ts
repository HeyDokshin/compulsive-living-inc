import type { PluginApi } from '@sdk'
import { fishGait as gait, fishStroke } from '@shared/fishStroke'
import { scaleSheen } from '@shared/scaleSheen'
export { gait }
type Three = PluginApi['render']['three']
type Mesh = InstanceType<Three['Mesh']>
type Mat = Exclude<Mesh['material'], unknown[]>

export function fishBody(api: PluginApi, id: string, length: number) {
  const T = api.render.three
  const def = api.registry('models').get(id)
  const layers = def?.layers
  // (a mod's fish may be one of voxels)
  const box = def?.fish?.size ?? (layers?.length ? [layers[0]![0]!.length, layers.length, layers[0]!.length] : null)
  const [x, y, z] = (box ?? [1, 1, 1]) as [number, number, number]
  const body = new T.Group()
  body.name = 'fishing:swimmer'
  const stroke = gait(id)
  const bend = { value: 0 }
  const waterDepth = { value: 0 }
  const wet = { value: 0.75 }
  const motion = new T.Vector3(0, 0, 0)
  const size = new T.Vector3(x, y, z)
  const height = Math.min(0.53, (length * y) / x)
  let disconnect: (() => void) | undefined
  let owned: Mat | undefined
  const fallback: Mesh[] = []
  if (box) {
    // (in the water it is small; the window with the catch shows it from near)
    const model = api.render.models.voxel(id, { scale: 1, shadow: false, far: true })
    model.scale.set(length / x, height / y, length / x)
    model.position.y = -height * 0.5
    body.add(model)
    // ModelLibrary may attach the mesh after loading. Geometry belongs to its cache.
    const bind = (mesh: Mesh) => {
      if (owned || Array.isArray(mesh.material)) return
      const source = mesh.material
      // Ours, and plain voxels, are drawn with one Lambert shader. Keep custom mod hooks intact.
      const stock = !def?.glow && !def?.fabric && (!!def?.fish || (def?.style === 'blocks' && !def.gloss))
      const material = def?.fish ? new T.MeshLambertMaterial({ vertexColors: true }) : source.clone()
      const base = stock ? api.render.stylize(material, { waterEffect: { depth: waterDepth } }) : source
      const sheen = def?.fish ? scaleSheen(wet) : null
      const prepare = base.onBeforeCompile.bind(base)
      const key = base.customProgramCacheKey()
      mesh.receiveShadow = true
      owned = material
      material.customProgramCacheKey = () => key + '|swim:' + stroke + (sheen ? '|pearl' : '')
      material.onBeforeCompile = (shader, renderer) => {
        prepare(shader, renderer)
        sheen?.(shader)
        shader.uniforms.fishBend = bend
        shader.uniforms.fishDepth = waterDepth
        shader.uniforms.fishMotion = { value: motion }
        shader.uniforms.fishSize = { value: size }
        shader.vertexShader =
          'uniform vec3 fishMotion, fishSize; uniform float fishBend;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
 {
 float span=fishSize.x;
 float tail=clamp(.5-position.x/span,0.,1.);
 float wing=abs(position.z)*2./fishSize.z;
 float heightRatio=position.y/ fishSize.y;
 float beat=fishMotion.x;
 float power=fishMotion.y;
 ${fishStroke(id)}
 }`,
          )
        shader.fragmentShader =
          'uniform vec3 fishMotion;\n' +
          (stock ? '' : 'uniform float fishDepth;\n') +
          shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            `
 // The optics capture needs the lit scales before the surface attenuates them.
 float submerged = smoothstep(.12,.72,fishDepth)${stock ? ' * (1.0-uWaterCapture)' : ''};
 float luma=dot(outgoingLight,vec3(.2126,.7152,.0722));
 outgoingLight=mix(outgoingLight,vec3(luma),.24*submerged)
   *mix(vec3(1.),vec3(.66,.84,.92),submerged);
 if(fishMotion.z < 1. && fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))) > fishMotion.z) discard;
 #include <opaque_fragment>`,
          )
      }
      mesh.material = material
    }
    const connect = () => {
      const m = model.children[0]
      if (m instanceof T.Mesh) bind(m)
    }
    model.addEventListener('childadded', connect)
    disconnect = () => model.removeEventListener('childadded', connect)
    connect()
  } else {
    // A mod may register a catch with neither.
    const mat = api.render.stylize(new T.MeshLambertMaterial({ color: 0x74a5ab }))
    owned = mat
    api.log?.warn?.('Missing model for swimming fish', id)
    for (const [x, w, h, d] of [
      [0.1, 0.8, 0.42, 0.31],
      [-0.4, 0.2, 0.52, 0.08],
      [0.34, 0.3, 0.3, 0.24],
    ] as const) {
      const part = new T.Mesh(new T.BoxGeometry(w * length, h * height, d * length), mat)
      part.position.x = x * length
      body.add(part)
      fallback.push(part)
    }
  }
  body.visible = false
  return {
    body,
    height,
    radius: box ? (length * z) / (2 * x) : length * 0.16,
    update(phase: number, speed: number, fade: number, power = 0.047 + Math.min(speed, 1.5) * 0.065, depth = 0, turn = 0) {
      bend.value = turn
      motion.set(phase, power, fade)
      waterDepth.value = depth
      wet.value = 0.82 * Math.exp(-Math.max(0, depth) * 0.74)
      body.visible = fade > 0
      if (fallback.length && owned) {
        owned.transparent = true
        owned.opacity = fade
      }
    },
    dispose() {
      body.removeFromParent()
      disconnect?.()
      body.clear()
      owned?.dispose()
      for (const part of fallback) part.geometry.dispose()
    },
  }
}

/**
 * One fish of every way of swimming, never shown: what they are drawn with is made while the island loads, or the first
 * of each would stop the picture as it swims by. They go with the plugin.
 */
export function readyFish(api: PluginApi, group: InstanceType<Three['Group']>): void {
  api.events.on('plugin:loaded', ({ id }) => {
    if (id !== api.id) return
    const ways = new Set<string>()
    for (const { kind, model } of api.registry('collection:species').all()) {
      const way = gait(model)
      if (kind !== 'fish' || ways.has(way)) continue
      ways.add(way)
      const fish = fishBody(api, model, 1)
      group.add(fish.body)
      api.onDispose(() => fish.dispose())
    }
  })
}
