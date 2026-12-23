import { MeshPhysicalMaterial, type BufferGeometry } from 'three'
import type { ModelDef } from '../models/defs'
import type { SceneUniforms } from './SceneUniforms'
import { probeShader, reflectsRoom } from './RoomReflections'
import { stylize } from './style'

type OpticalFinish = NonNullable<ModelDef['opticalFinish']>

export function setScratchCoordinates(geometry: BufferGeometry): void {
  // Static batches move vertex positions into world space. Keep the scratches in the model's frame.
  geometry.setAttribute('scratchPosition', geometry.getAttribute('position'))
}

export function opticalMaterial(uniforms: SceneUniforms, finish: OpticalFinish): MeshPhysicalMaterial {
  const material = new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.48 })
  if (finish.kind === 'glaze') {
    material.clearcoat = 0.95
    material.clearcoatRoughness = 0.105
    material.onBeforeCompile = (shader) => probeShader(uniforms.probe, shader)
  } else if (finish.kind === 'glass') {
    material.transparent = true
    material.depthWrite = false
    material.roughness = 0.14
    material.ior = 1.48
    material.onBeforeCompile = (shader) => {
      probeShader(uniforms.probe, shader)
      shader.uniforms.uGlassThickness = { value: finish.thickness }
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGlassThickness;').replace(
        '#include <opaque_fragment>',
        `{
            float facing = abs(dot(normal, normalize(vViewPosition)));
            float rim = pow(1.0 - facing, 3.0);
            float path = uGlassThickness / max(0.20, facing);
            vec3 tint = pow(max(diffuseColor.rgb, vec3(0.035)), vec3(0.44));
            float absorption = 1.0 - exp(-path * (1.3 - 0.55 * dot(tint, vec3(0.333))));
            diffuseColor.a = clamp(absorption + 0.22 * rim, 0.0, 0.86);
            // What the glass mirrors lies on it whole: only the glass's own colour is thinned by its clearness.
            vec3 body = 0.70 * (outgoingLight - totalSpecular) + tint * (0.23 + 0.24 * rim) + vec3(0.14 * rim);
            float mirrored = clamp(max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b)), 0.0, 1.0);
            float clear = diffuseColor.a;
            diffuseColor.a = clear + (1.0 - clear) * mirrored;
            outgoingLight = (body * clear + totalSpecular) / max(diffuseColor.a, 1e-3);
          }
          #include <opaque_fragment>`,
      )
    }
  } else {
    material.metalness = 0.52
    material.roughness = 0.35
    material.onBeforeCompile = (shader) => {
      probeShader(uniforms.probe, shader)
      const axes = { x: 'yzx', y: 'xzy', z: 'xyz' } as const
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 scratchPosition; varying vec3 vScratch;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvScratch = scratchPosition.${axes[finish.axis]};`)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vScratch;')
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          // Long scratches run along vScratch.z; their phase changes across the brushing.
          float phase = dot(vScratch.xy, vec2(18.1, 12.7)) + 2.1 * sin(dot(vScratch.xy, vec2(3.9, 5.1)));
          float resolved = 1.0 - smoothstep(0.7, 2.8, fwidth(phase));
          float strand = pow(0.5 + 0.5 * cos(phase), 7.0);
          float broken = smoothstep(-0.60, 0.71, sin(vScratch.z * 1.34 + floor(phase / 6.28318) * 2.41));
          float scratch = strand * resolved * broken;
          roughnessFactor = clamp(roughnessFactor + 0.24 * scratch, 0.0, 1.0);
          diffuseColor.rgb *= 1.0 - 0.16 * scratch;`,
        )
        .replace(
          '#include <opaque_fragment>',
          `// Broad reflection of the room or sky in the absence of a local probe.
          #if NUM_HEMI_LIGHTS > 0
            outgoingLight += (1.0 - uProbeOn) * 0.42 * diffuseColor.rgb * getHemisphereLightIrradiance(hemisphereLights[0], normal);
          #endif
          #include <opaque_fragment>`,
        )
    }
  }
  material.customProgramCacheKey = () => 'optical-finish:probe:' + (finish.kind === 'metal' ? finish.kind + ':' + finish.axis : finish.kind)
  reflectsRoom(uniforms.probe, material)
  return stylize(uniforms, material)
}
