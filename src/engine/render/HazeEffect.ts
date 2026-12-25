import { createCloudUniforms } from './cloudField'
import type { SceneUniforms } from './SceneUniforms'
import {
  Matrix4,
  Uniform,
  Vector2,
  Vector3,
  Vector4,
  type Texture,
  type WebGLRenderer,
  type WebGLRenderTarget,
  type PointLight,
  type DirectionalLight,
  type PerspectiveCamera,
} from 'three'
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing'
import { airInFront, SunAir, VOLUME_GLSL } from './volume'
import { MIST_GLSL, type MistLook } from './mist'

/**
 * Aerial perspective + soft golden-hour sun shafts: what lies beyond the focus fades towards the
 * horizon's colour, and when the sun is low outdoors, gentle warm light beams drift diagonally
 * across the far air. On misty days a layer of mist lies over the ground (see mist.ts): it needs the
 * point in the world, taken back from the depth. Runs on the HDR picture, before bloom and tone mapping.
 */
const fragment = (volume: boolean) => `
uniform vec3 hazeColor;
uniform vec3 sunColor;
uniform vec2 sunDir2D;
uniform float shaftStrength;
uniform float shaftTime;
uniform float amount;
uniform float start;
uniform float range;
uniform float focusZ;
uniform float mist;
uniform vec4 mistLook;
uniform float mistMost;
uniform float mistMute;
uniform float mistLight;
uniform float mistLayers;
uniform float mistPools;
uniform sampler2D mistPool;
uniform vec4 mistPoolAt;
uniform float mistScale;
uniform vec2 mistDrift;
uniform float focusY;
uniform mat4 toWorld;
uniform float volumeFront;
uniform vec4 seaRoll;
uniform vec3 seaEye;
uniform vec2 seaAhead;
${MIST_GLSL}
/**
 * The water writes no depth, and under the last of the sea there is no bed to be seen: how far off the sea's face is
 * along \`far\` (from the eye to the far plane), as view depth. seaRoll: the eye over it, how far ahead of the roll's
 * crest, the roll; w — is there a sea.
 */
float seaZ(vec3 far) {
  float f = dot(seaAhead, far.xz);
  if (seaRoll.w < 0.5 || f <= 0.0) return 1e9;
  float slope = far.y / f;
  float b = 2.0 * seaRoll.z * seaRoll.y + slope;
  float t = -1.0;
  if (seaRoll.z > 1e-6) {
    float d = b * b - 4.0 * seaRoll.z * seaRoll.x;
    if (d >= 0.0) t = (-b - sqrt(d)) / (2.0 * seaRoll.z);
  } else if (slope < 0.0) t = -seaRoll.x / slope;
  return t > 0.0 ? t / f * cameraFar : 1e9;
}
float mHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float mNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mHash(i), mHash(i + vec2(1.0, 0.0)), f.x), mix(mHash(i + vec2(0.0, 1.0)), mHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
${volume ? VOLUME_GLSL : ''}
void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  vec4 farH = toWorld * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
  vec3 far = farH.xyz / farH.w - seaEye;
  float sea = seaZ(far);
  if (depth >= 1.0 && sea > 1e8) { outputColor = inputColor; return; }
  float z = min(-getViewZ(depth), sea);
  float d = z - focusZ - start;
  float k = amount * (1.0 - exp(-max(d, 0.0) / range));
  vec3 col = mix(inputColor.rgb, hazeColor, k);
  if (mist > 0.0 || mistPools > 0.0) {
    vec3 at = seaEye + far * (z / cameraFar);
    // banks of it drift by, long across the wind: thicker here, the ground showing there
    vec2 p = (at.xz - mistDrift) * mistScale;
    float bank = mNoise(p * vec2(0.6, 1.0)) * 0.65 + mNoise(p * vec2(1.7, 2.6) + 5.3) * 0.35;
    float m = mist > 0.0 ? mistAt(at.y - focusY, z - focusZ, mist, mistLook, mistMost) : 0.0;
    // where it pools of a still night (hollows, water, woods): low, and near as well as far
    if (mistPools > 0.0) {
      vec2 puv = (at.xz - mistPoolAt.xy) / mistPoolAt.zw;
      float pool = puv == clamp(puv, 0.0, 1.0) ? texture2D(mistPool, puv).r : 0.0;
      m = max(m, mistPools * pool * mistMost * exp(-max(0.0, at.y - focusY - mistLook.x) / mistLook.y));
    }
    m *= 1.0 - mistLayers * (1.0 - smoothstep(0.25, 0.75, bank));
    // what is seen through it loses its colour before it is hidden
    col = mix(col, vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), m * mistMute);
    col = mix(col, hazeColor * mistLight, m);
  }
  if (shaftStrength > 0.001) {
    ${volume ? 'if (volumeReady > 0.5) { col = scatterSun(col, uv, depth); } else' : ''}
    {
    vec2 dir = normalize(sunDir2D);
    vec2 perp = vec2(-dir.y, dir.x);
    float across = dot(uv - 0.5, perp);
    float along = dot(uv - 0.5, dir);
    // Soft layered atmospheric rays drifting slowly with time
    float w1 = sin(across * 13.0 + shaftTime * 0.14) * 0.5 + 0.5;
    float w2 = sin(across * 23.0 - shaftTime * 0.09 + 1.7) * 0.5 + 0.5;
    float rays = pow(w1 * 0.62 + w2 * 0.38, 2.2);
    // Stronger towards the sun-facing side and over mid/far depth so foreground stays crisp
    float side = smoothstep(-0.65, 0.55, along);
    float depthFade = smoothstep(-4.0, 18.0, z - focusZ);
    float beam = rays * side * mix(depthFade, 1.0, 0.28 * volumeFront) * shaftStrength;
    col += sunColor * beam;
    }
  }
  ${volume ? 'if (lampSphere.w > 0.0) col += scatterLamp(uv, depth);' : ''}
  outputColor = vec4(col, inputColor.a);
}
`

export class HazeEffect extends Effect {
  private air?: SunAir
  constructor(
    private readonly sun?: DirectionalLight,
    cloud?: SceneUniforms['cloud'],
  ) {
    super('HazeEffect', fragment(!!sun), {
      blendFunction: BlendFunction.NORMAL,
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, Uniform>([
        ['hazeColor', new Uniform(new Vector3(0.7, 0.8, 0.9))],
        ['sunColor', new Uniform(new Vector3(1.0, 0.86, 0.62))],
        ['sunDir2D', new Uniform(new Vector2(0.7, 0.7))],
        ['shaftStrength', new Uniform(0)],
        ['shaftTime', new Uniform(0)],
        ['amount', new Uniform(0.3)],
        ['start', new Uniform(4)],
        ['range', new Uniform(40)],
        ['focusZ', new Uniform(0)],
        ['mist', new Uniform(0)],
        ['mistLook', new Uniform(new Vector4(0.5, 2, 0.2, 12))],
        ['mistMost', new Uniform(0.7)],
        ['mistMute', new Uniform(0.5)],
        ['mistLight', new Uniform(1)],
        ['mistLayers', new Uniform(0.5)],
        ['mistScale', new Uniform(0.15)],
        ['mistDrift', new Uniform(new Vector2())],
        ['mistPools', new Uniform(0)],
        ['mistPool', new Uniform(null)],
        ['mistPoolAt', new Uniform(new Vector4(0, 0, 1, 1))],
        ['focusY', new Uniform(0)],
        ['toWorld', new Uniform(new Matrix4())],
        ['volumeFront', new Uniform(1)],
        ['seaRoll', new Uniform(new Vector4())],
        ['seaEye', new Uniform(new Vector3())],
        ['seaAhead', new Uniform(new Vector2(0, -1))],
      ]),
    })
    if (sun) {
      this.uniforms.set('lampSphere', new Uniform(new Vector4(0, 0, 0, 0)))
      this.uniforms.set('lampRadiance', new Uniform(new Vector3()))
      this.uniforms.set('volumeLook', new Uniform(new Vector3()))
      this.uniforms.set('volumeDepth', new Uniform(null))
      this.uniforms.set('volumeMatrix', new Uniform(sun.shadow.matrix))
      this.uniforms.set('volumeSun', new Uniform(new Vector3()))
      this.uniforms.set('volumeEye', new Uniform(new Vector3()))
      this.uniforms.set('volumeReady', new Uniform(0))
      this.air = new SunAir(this.uniforms, cloud ?? createCloudUniforms())
      this.uniforms.set('sunAir', new Uniform(this.air.target.texture))
    }
  }

  setLamp(light: PointLight | undefined, gain: number): void {
    if (!this.sun) return
    const sphere: Vector4 = this.uniforms.get('lampSphere')!.value
    sphere.w = 0
    if (!light?.visible || light.intensity <= 0 || gain <= 0) return
    const { position, color } = light
    sphere.set(position.x, position.y, position.z, light.distance * 0.5)
    this.uniforms
      .get('lampRadiance')!
      .value.set(color.r, color.g, color.b)
      .multiplyScalar(light.intensity * gain)
  }

  setVolume(density: number, radius: number, phase: number): void {
    if (!this.sun) return
    this.uniforms.get('volumeLook')!.value.set(density, radius, phase)
  }

  override setDepthTexture(texture: Texture): void {
    if (this.air) this.air.depth.value = texture
  }

  override dispose(): void {
    this.air?.dispose()
    super.dispose()
  }

  /** Called after RenderPass, including on the first frame of a resized shadow map. */
  override update(renderer?: WebGLRenderer, input?: WebGLRenderTarget): void {
    const sun = this.sun
    if (!sun) return
    const depth = sun.shadow.map?.depthTexture
    const ready = sun.castShadow && depth && depth.compareFunction === null && (!renderer || this.air?.depth.value)
    this.uniforms.get('volumeReady')!.value = ready ? 1 : 0
    this.uniforms.get('volumeDepth')!.value = ready ? depth : null
    if (ready) this.uniforms.get('volumeSun')!.value.subVectors(sun.position, sun.target.position).normalize()
    if (ready && renderer && input && this.uniforms.get('shaftStrength')!.value > 0.001) this.air?.draw(renderer, input.width, input.height)
  }

  /** Haze settings: how thick at most (0…1), from how far beyond the focus (blocks), over how deep. */
  set(amount: number, start: number, range: number): void {
    this.uniforms.get('amount')!.value = amount
    this.uniforms.get('start')!.value = start
    this.uniforms.get('range')!.value = range
  }

  /** The colour of the air (linear radiance, the horizon's). */
  setColor(r: number, g: number, b: number): void {
    ;(this.uniforms.get('hazeColor')!.value as Vector3).set(r, g, b)
  }

  /** Directional sun shafts: linear sun colour, screen-space sun direction, intensity (0 indoors/night), time. */
  setSunShafts(r: number, g: number, b: number, dx: number, dy: number, strength: number, time: number): void {
    ;(this.uniforms.get('sunColor')!.value as Vector3).set(r, g, b)
    ;(this.uniforms.get('sunDir2D')!.value as Vector2).set(dx, dy)
    this.uniforms.get('shaftStrength')!.value = strength
    this.uniforms.get('shaftTime')!.value = time
  }

  /** Ground mist 0…1 (none indoors: `on` is false there) and how it lies. */
  setMist(amount: number, look: MistLook, on: boolean): void {
    this.uniforms.get('mist')!.value = on ? amount : 0
    ;(this.uniforms.get('mistLook')!.value as Vector4).set(look.top, look.falloff, look.near, look.range)
    this.uniforms.get('mistMost')!.value = look.most
  }

  /** Mist pooling where `map` says (a texture over the island at `at`: origin x, z and size x, z, blocks), `amount` (0…1) of it; none indoors. */
  setPools(map: Texture | null, amount: number, at: Vector4, on: boolean): void {
    this.uniforms.get('mistPools')!.value = on && map ? amount : 0
    this.uniforms.get('mistPool')!.value = map
    ;(this.uniforms.get('mistPoolAt')!.value as Vector4).copy(at)
  }

  /** The mist's air: how it mutes colours, how light it is (× the horizon), how uneven and how broad its banks are, how far they drifted. */
  setMistAir(mute: number, light: number, layers: number, scale: number, drift: number): void {
    this.uniforms.get('mistMute')!.value = mute
    this.uniforms.get('mistLight')!.value = light
    this.uniforms.get('mistLayers')!.value = layers
    this.uniforms.get('mistScale')!.value = scale
    ;(this.uniforms.get('mistDrift')!.value as Vector2).set(drift, drift * 0.35)
  }

  private clear = 0
  private full = 0

  /** The camera this near the focus (blocks) shows no air before it, this far all of it (see `airInFront`). */
  setFront(clear: number, full: number): void {
    this.clear = clear
    this.full = full
  }

  /** The focus: its distance from the camera along its view (view-space −z), its height; and the way back from the depth to the world. */
  setFocus(z: number, y: number, camera: PerspectiveCamera): void {
    this.uniforms.get('focusZ')!.value = z
    this.uniforms.get('volumeFront')!.value = airInFront(z, this.clear, this.full)
    this.uniforms.get('focusY')!.value = y
    this.air?.clip.set(camera.near, camera.far)
    if (this.sun) this.uniforms.get('volumeEye')!.value.setFromMatrixPosition(camera.matrixWorld)
    ;(this.uniforms.get('seaEye')!.value as Vector3).setFromMatrixPosition(camera.matrixWorld)
    ;(this.uniforms.get('toWorld')!.value as Matrix4).multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse)
  }

  /** The sea round the island: Y of its face (null: none here) and how the world rolls away (after `setFocus`: from the camera set there). */
  setSea(level: number | null, roll?: Pick<SceneUniforms['style'], 'uCurve' | 'uCurveCenter' | 'uCurveDir'>): void {
    const sea = this.uniforms.get('seaRoll')!.value as Vector4
    sea.w = 0
    if (level === null || !roll) return
    const eye = this.uniforms.get('seaEye')!.value as Vector3
    const crest = roll.uCurveCenter.value
    const ahead = roll.uCurveDir.value
    const curve = roll.uCurve.value
    const along = (eye.x - crest.x) * ahead.x + (eye.z - crest.z) * ahead.y
    const over = eye.y - level + curve * along * along
    ;(this.uniforms.get('seaAhead')!.value as Vector2).copy(ahead)
    if (over > 0) sea.set(over, along, curve, 1)
  }
}
