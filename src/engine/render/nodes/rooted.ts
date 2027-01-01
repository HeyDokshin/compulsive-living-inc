import { attribute, float, If, mix, modelWorldMatrix, positionLocal, smoothstep, vec3, vec4 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import type { SceneUniforms } from '../SceneUniforms'
import { SINK } from '../snowCover'
import { fieldsAny, fieldsOf, groundFields } from './fields'
import { vNoise } from './noise'
import { puddleField, puddleLine } from './puddles'
import { snowDrift, snowLine } from './snowCover'
import { floatOf, numbersOf } from './uniforms'

/** Where the blade a corner belongs to stands in its patch (`StyleOptions.rooted`), on the ground. */
const root = (): Node<'vec3'> => {
  const at = attribute('root', 'vec2') as unknown as Node<'vec2'>
  return vec3(at.x, 0, at.y)
}

/** No blade on a layer plants do not root on (a trail: its edge is ragged as the ground's is) nor in standing water. `place`: of the instance. */
export function standRooted({ fields, puddle }: SceneUniforms, place: Node<'mat4'> | null): void {
  const foot = root().toVar()
  const at = (place ? place.mul(vec4(foot, 1)).xz : foot.xz).toVar()
  const bare = numbersOf(fields.uFieldsBare)
  const stands = float(1).toVar()
  If(fieldsAny(bare), () => {
    const trail = fieldsOf(groundFields(fields, at), bare)
      .add(vNoise(at.mul(1.3).add(2.7)).sub(0.5).mul(0.42))
      .add(vNoise(at.mul(4.7)).sub(0.5).mul(0.24))
    stands.assign(smoothstep(0.34, 0.5, trail).oneMinus())
  })
  If(floatOf(puddle.uWetness).greaterThan(0), () => {
    const line = puddleLine(puddle).toVar()
    stands.mulAssign(smoothstep(line, line.add(0.07), puddleField(at)).oneMinus())
  })
  positionLocal.assign(mix(foot, positionLocal, stands))
}

/** A plant sinks as the snow gets deeper: its tip still stands out of the thin rim (`hideUnderSnow`); a patch blade by blade. */
export function sinkInSnow(uniforms: SceneUniforms, place: Node<'mat4'> | null, rooted: boolean): void {
  const foot = (rooted ? root() : vec3(0)).toVar()
  const now = positionLocal.toVar()
  If(floatOf(uniforms.snow.uSnow).greaterThan(0), () => {
    const stands = place ? place.mul(vec4(foot, 1)) : vec4(0, 0, 0, 1)
    const line = snowLine(uniforms).toVar()
    const deep = snowDrift(uniforms, modelWorldMatrix.mul(stands).xz.toVar())
    const keep = smoothstep(line, line.add(floatOf(uniforms.snow.uSnowEdge).mul(SINK)), deep).oneMinus()
    now.assign(mix(foot, now, keep))
  })
  positionLocal.assign(now)
}
