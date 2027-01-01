/** The one picture all drawings on made things lie in (`drawings.ts`), and how it is painted on them. */
import { CanvasTexture, SRGBColorSpace, Vector3, type Material, type Texture } from 'three'
import { locale, t } from '../i18n/i18n'
import type { Registry } from '../registry/Registry'
import { Shelves, type DrawingDef } from './drawings'
import type { FaceRect } from './made'

const FONT = '800 20px Nunito'

export class FaceAtlas {
  readonly uniforms = { uFaces: { value: null as Texture | null }, uFacesSize: { value: new Vector3(1, 1, 1) } }
  private shelves = new Shelves()
  private readonly at = new Map<string, FaceRect | null>()
  private canvas: HTMLCanvasElement | null = null
  /** The files of photos by their address, and those still on their way. */
  private readonly files = new Map<string, HTMLImageElement>()
  private readonly coming = new Map<string, Promise<void>>()
  private readonly stop: () => void

  constructor(
    private readonly registry: Pick<Registry<DrawingDef>, 'get'> | undefined,
    /** Whoever waits for a place to be whole waits for its photos too. */
    private readonly track: (load: Promise<void>) => void = () => {},
  ) {
    let first = true
    this.stop = locale.subscribe(() => {
      if (!first) this.redraw()
      first = false
    })
    // (words drawn before the font has come are drawn again with it)
    if (typeof document !== 'undefined') void Promise.resolve(document.fonts?.load(FONT)).then(() => this.redraw())
  }

  /** Where a picture is; drawn when it is first asked for. */
  place = (id: string): FaceRect | null => {
    const known = this.at.get(id)
    if (known !== undefined) return known
    const def = this.registry?.get(id)
    const at = def ? this.shelves.place(...def.size) : null
    this.at.set(id, at)
    if (def && at) {
      if (def.url) this.fetch(def.url)
      if (this.canvas && this.canvas.height === this.shelves.height) this.draw(def, at)
      else this.redraw()
    }
    return at
  }

  /** Done when the photos asked for so far have come (or failed to). */
  async ready(): Promise<void> {
    await Promise.all(this.coming.values())
  }

  /** A photo's file, once; where it belongs is drawn again with it. One that cannot be read leaves the paper bare. */
  private fetch(url: string): void {
    if (typeof Image === 'undefined' || this.files.has(url) || this.coming.has(url)) return
    const image = new Image()
    image.src = url
    const load = image.decode().then(
      () => {
        this.coming.delete(url)
        this.files.set(url, image)
        for (const [id, at] of this.at) {
          const def = at && this.registry?.get(id)
          if (def && def.url === url) this.draw(def, at)
        }
      },
      () => void this.coming.delete(url),
    )
    this.coming.set(url, load)
    this.track(load)
  }

  /** All of them again (the picture has grown, the language changed). */
  private redraw(): void {
    if (typeof document === 'undefined' || !this.at.size) return
    this.canvas ??= document.createElement('canvas')
    this.canvas.width = this.shelves.width
    this.canvas.height = this.shelves.height
    this.uniforms.uFacesSize.value.set(1 / this.canvas.width, 1 / this.canvas.height, 1)
    // (its size may be another now: a picture on the graphics card keeps the one it was made with)
    this.uniforms.uFaces.value?.dispose()
    const texture = new CanvasTexture(this.canvas)
    texture.colorSpace = SRGBColorSpace
    texture.premultiplyAlpha = true
    texture.flipY = false
    texture.anisotropy = 8
    this.uniforms.uFaces.value = texture
    for (const [id, at] of this.at) {
      const def = at && this.registry?.get(id)
      if (def) this.draw(def, at)
    }
  }

  private draw(def: DrawingDef, [x, y, w, h]: FaceRect): void {
    const g = this.canvas?.getContext('2d')
    if (!g) return
    g.save()
    g.beginPath()
    g.rect(x, y, w, h)
    g.clip()
    g.lineCap = g.lineJoin = 'round'
    const photo = def.url && this.files.get(def.url)
    if (photo) g.drawImage(photo, x, y, w, h)
    for (const ink of def.ink) {
      g.save()
      g.translate(x + ink.at[0], y + ink.at[1])
      g.rotate((ink.turn * Math.PI) / 180)
      if ('text' in ink) {
        g.font = `800 ${ink.size}px Nunito, ui-rounded, system-ui, sans-serif`
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.fillStyle = ink.color
        g.fillText(t(ink.text), 0, 0)
      } else {
        g.scale(ink.scale, ink.scale)
        const path = new Path2D(ink.d)
        if (ink.fill) {
          g.fillStyle = ink.fill
          // oxlint-disable-next-line unicorn/no-array-fill-with-reference-type -- a canvas, not an array
          g.fill(path)
        }
        if (ink.line) {
          g.strokeStyle = ink.line
          g.lineWidth = ink.width
          g.stroke(path)
        }
      }
      g.restore()
    }
    g.restore()
    if (this.uniforms.uFaces.value) this.uniforms.uFaces.value.needsUpdate = true
  }

  /** Forget them all (content changed). */
  clear(): void {
    this.at.clear()
    this.files.clear()
    this.shelves = new Shelves()
    this.canvas = null
    this.uniforms.uFaces.value?.dispose()
    this.uniforms.uFaces.value = null
  }

  dispose(): void {
    this.stop()
    this.clear()
  }
}

/**
 * Pictures on a thing (attribute `face`: the pixel of the shared picture, and how much of it shows). They are painted on
 * what it is made of: put on a material after `withHardSurface`, so its grain and its wear run through them.
 */
export function withFaces<T extends Material>(atlas: FaceAtlas, material: T): T {
  const prepare = material.onBeforeCompile.bind(material)
  const key = material.customProgramCacheKey.bind(material)
  material.onBeforeCompile = (shader, renderer) => {
    prepare(shader, renderer)
    Object.assign(shader.uniforms, atlas.uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 face; varying vec3 vFace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = face;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uFaces; uniform vec3 uFacesSize; varying vec3 vFace;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          // (its colours come multiplied by how much they cover)
          vec4 drawn = texture2D(uFaces, vFace.xy * uFacesSize.xy) * smoothstep(0.5, 1.0, vFace.z);
          diffuseColor.rgb = diffuseColor.rgb * (1.0 - drawn.a) + drawn.rgb;
        }`,
      )
  }
  material.customProgramCacheKey = () => `${key()}|faces`
  return material
}
