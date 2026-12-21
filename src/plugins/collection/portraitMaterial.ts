import type { PluginApi } from '@sdk'
import { fishGait, fishStroke } from '@shared/fishStroke'
import { scaleSheen } from '@shared/scaleSheen'

export function portraitMaterial(api: PluginApi, id: string) {
  const T = api.render.three
  const mat = new T.MeshLambertMaterial({ vertexColors: true })
  const def = api.registry('models').get(id)
  const wet = { value: 0.9 }
  const sheen = def?.style === 'blocks' ? scaleSheen(T, id, def.palette, wet) : null
  mat.customProgramCacheKey = () => 'catch-portrait:' + fishGait(id) + (sheen ? ':pearl' : '')
  const beat = { value: 0 }
  const sizeUniform = { value: new T.Vector3(1, 1, 1) }
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.previewBeat = beat
    shader.uniforms.fishSize = sizeUniform
    shader.vertexShader =
      'uniform float previewBeat; uniform vec3 fishSize;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
     {
       float beat=previewBeat;
       float span=fishSize.x;
       float tail=clamp(.5-position.x/span,0.,1.);
       float wing=abs(position.z)*2./max(.01,fishSize.z);
       float heightRatio=position.y/max(.01,fishSize.y);
       float power=.045;
       float fishBend=0.;
       ${fishStroke(id)}
     }`,
      )
    sheen?.(shader)
  }
  return { mat, wet, beat, sizeUniform }
}
