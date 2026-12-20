import type { PluginApi } from '@sdk'
type Three = PluginApi['render']['three']
type Mesh = InstanceType<Three['Mesh']>
type Mat = Exclude<Mesh['material'], unknown[]>

export function gait(id: string) {
  const species = id.split(':')[1]
  switch (species) {
    case 'ray':
    case 'flounder':
    case 'fog_flounder':
      return 'wings'
    case 'eel':
    case 'river_lamprey':
    case 'loach':
    case 'jade_loach':
      return 'ribbon'
    case 'octopus':
      return 'arms'
    case 'squid':
      return 'jet'
    case 'seahorse':
    case 'ocean_sunfish':
    case 'pufferfish':
      return 'hover'
    default:
      return 'tail'
  }
}

// Coordinates are voxel units with the origin on the belly, nose at +X.
// The wave travels from the shoulders to the tail. Keep the head still at the hook.
const strokes = {
  tail: 'transformed.z += span * tail * tail * (power * sin(beat - 3.7 * tail) + fishBend);',
  ribbon: 'transformed.z += span * smoothstep(.04, .64, tail) * (.74 * power * sin(beat - 8.5 * tail) + fishBend * tail);',
  wings: 'transformed.y += span * power * .48 * wing * wing * sin(beat - tail * 2.4 - wing * 1.7);',
  arms: 'transformed.xz *= 1. + power * (1. - heightRatio) * sin(beat - 2.6 * (1. - heightRatio) + position.z * .22);',
  jet: 'transformed.yz += vec2(position.y - fishSize.y * .5, position.z) * power * smoothstep(.12,.6,tail) * sin(beat - tail * 3.);',
  hover: 'transformed.y += span * power * .35 * wing * sin(beat * 2.);',
}

export function fishBody(api: PluginApi, id: string, length: number) {
  const T = api.render.three
  const def = api.registry('models').get(id)
  const layers = def?.layers
  const x = layers?.[0]?.[0]?.length || 1,
    y = layers?.length || 1,
    z = layers?.[0]?.length || 1
  const body = new T.Group()
  const stroke = gait(id)
  const bend = { value: 0 }
  const waterDepth = { value: 0 }
  const motion = new T.Vector3(0, 0, 0)
  const size = new T.Vector3(x, y, z)
  const height = Math.min(0.53, (length * y) / x)
  let disconnect: (() => void) | undefined
  let owned: Mat | undefined
  const fallback: Mesh[] = []
  if (layers?.length) {
    const model = api.render.voxelModel(id, { scale: 1, shadow: false })
    model.scale.set(length / x, height / y, length / x)
    model.position.y = -height * 0.5
    body.add(model)
    // ModelLibrary may attach the mesh after loading. Geometry belongs to its cache.
    const bind = (mesh: Mesh) => {
      if (owned || Array.isArray(mesh.material)) return
      const source = mesh.material
      // Stock block models use a plain Lambert shader. Keep custom mod hooks intact.
      const stock = def?.style === 'blocks' && !def.glow && !def.gloss && !def.fabric
      const material = source.clone()
      const base = stock ? api.render.stylize(material, { waterEffect: { depth: waterDepth } }) : source
      const prepare = base.onBeforeCompile.bind(base)
      const key = base.customProgramCacheKey()
      mesh.receiveShadow = true
      owned = material
      material.customProgramCacheKey = () => key + '|swim:' + stroke
      material.onBeforeCompile = (shader, renderer) => {
        prepare(shader, renderer)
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
 ${strokes[stroke]}
 }`,
          )
        shader.fragmentShader =
          'uniform vec3 fishMotion;\n' +
          (stock ? '' : 'uniform float fishDepth;\n') +
          shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            `
 // Keep the water pass intact. Attenuate only the fish's own shaded colour.
 float submerged = smoothstep(.12,.72,fishDepth);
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
    // A mod may register a catch with no voxel definition.
    const mat = api.render.stylize(new T.MeshLambertMaterial({ color: 0x74a5ab }))
    owned = mat
    api.log?.warn?.('Missing voxel model for swimming fish', id)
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
    radius: layers?.length ? (length * z) / (2 * x) : length * 0.16,
    update(phase: number, speed: number, fade: number, power = 0.047 + Math.min(speed, 1.5) * 0.065, depth = 0, turn = 0) {
      bend.value = turn
      motion.set(phase, power, fade)
      waterDepth.value = depth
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
