import { Color, RepeatWrapping, TextureLoader, type Material, type Texture } from 'three'
import type { Finish } from '../items/finish'
import { patternUrl, type Pattern } from '../ui/patterns'
import { disposeWeathered } from '../render/surfaceWeather'

/** Shared by held items, placed instances and garment parts. Retain the underlying shader and lighting. */
export class FinishMaterials {
  private variants = new Map<string, Material>()
  private tiles = new Map<Pattern, Texture>()
  private coming = new Set<Promise<void>>()

  /** The patterns asked for so far have come: what is drawn now is drawn with them. */
  async ready(): Promise<void> {
    await Promise.all(this.coming)
  }

  clear() {
    for (const m of this.variants.values()) {
      disposeWeathered(m)
      m.dispose()
    }
    for (const t of this.tiles.values()) t.dispose()
    this.variants.clear()
    this.tiles.clear()
  }
  get(base: Material, f?: Finish) {
    if (!f) return base
    const key = base.uuid + JSON.stringify(f)
    const existing = this.variants.get(key)
    if (existing) return existing
    const m = base.clone()
    // (three does not copy them for every kind of material)
    if (base.defines) m.defines = { ...base.defines }
    const color = new Color(f.color)
    let tile: Texture | undefined
    if (f.quality === 'patterned') {
      tile = this.tiles.get(f.pattern)
      if (!tile) {
        const url = patternUrl(f.pattern, 'white').slice(5, -2)
        let come = () => {}
        const coming = new Promise<void>((done) => (come = done)).then(() => void this.coming.delete(coming))
        this.coming.add(coming)
        // (one that does not come is not waited for: the thing is drawn plain in its colour)
        tile = new TextureLoader().load(url, come, undefined, come)
        tile.wrapS = tile.wrapT = RepeatWrapping
        this.tiles.set(f.pattern, tile)
      }
    }
    // (a made thing says which of its colours take the dye: `withDyed`)
    const some = base.userData.dyed === true
    m.customProgramCacheKey = () => base.customProgramCacheKey() + '|finish:' + f.quality + (f.weave ?? '') + (some ? '|some' : '')
    m.onBeforeCompile = (s, r) => {
      base.onBeforeCompile(s, r)
      s.uniforms.uDye = { value: color }
      if (tile) s.uniforms.uTileMask = { value: tile }
      s.vertexShader =
        'varying vec3 vDyePos; varying vec3 vDyeNormal;\n' +
        s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDyePos=position; vDyeNormal=normal;')
      s.fragmentShader =
        'uniform vec3 uDye; varying vec3 vDyePos; varying vec3 vDyeNormal;' +
        (tile ? 'uniform sampler2D uTileMask;' : '') +
        '\n' +
        s.fragmentShader.replace(
          '#include <opaque_fragment>',
          // (snow lying on it keeps its own colour: surfaceWeather.ts says where, if weather reaches the thing)
          `
 #ifndef THING_SNOW
 #define THING_SNOW 0.
 #endif
 {
 vec3 nDye=abs(normalize(vDyeNormal));
 #define ON_CLOTH(v) (nDye.y>max(nDye.x,nDye.z)?(v).xz:(nDye.x>nDye.z?(v).zy:(v).xy))
 vec2 cloth=ON_CLOTH(vDyePos);
 vec3 dye=uDye;
 float takes=${some ? 'step(.5,vDyed)*' : ''}(1.-THING_SNOW);
 ${
   f.weave
     ? `vec2 yarn=cloth*6.2831853;
 vec2 phase=${{ rib: 'vec2(2.*yarn.x,0.)', twill: 'vec2(2.*(yarn.x-yarn.y),0.)', basket: '1.5*yarn' }[f.weave]};
 float contrast=1.-smoothstep(.85,2.85,max(fwidth(phase.x),fwidth(phase.y)));
 float thread=cos(phase.x)*cos(phase.y);
 dye*=1.+.23*contrast*thread;`
     : ''
 }
 ${
   // (how fast the cloth goes by is taken from the place itself: where it turns a side `cloth` jumps, and a line of grey was seen there)
   f.quality === 'patterned'
     ? 'vec3 wayX=dFdx(vDyePos), wayY=dFdy(vDyePos); dye=mix(dye,vec3(1.),textureGrad(uTileMask,cloth/4.,ON_CLOTH(wayX)/4.,ON_CLOTH(wayY)/4.).a*.67);'
     : ''
 }
 float sheen=1.-abs(dot(normalize(vViewPosition),normal));
 ${f.quality === 'mythical' ? 'dye=mix(dye,mix(vec3(.32,.92,.89),vec3(.94,.47,.96),.5+.5*sin(vDyePos.y*.65+sheen*4.)),.46);' : ''}
 float valueDye=dot(outgoingLight,vec3(.2126,.7152,.0722));
 outgoingLight=mix(outgoingLight,dye*(.16+1.55*valueDye),.84*takes);
 ${f.quality === 'whimsical' ? 'outgoingLight+=(vec3(.38)*pow(clamp(sheen,0.,1.),3.)+vec3(.24)*pow(max(0.,sin(cloth.x*.64+cloth.y*.46)),18.))*takes;' : ''}
 }
 #include <opaque_fragment>`,
        )
    }
    this.variants.set(key, m)
    return m
  }
}
