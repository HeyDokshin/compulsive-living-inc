import type { Material } from 'three'

// Distances to the four *exterior* edges in voxel units, interpolated over the quad.
// Surface gradients in view space also work with scaled instances and animated vertices.
export const microWidth = { value: 0 }
export function addMicroBevel(shader: Parameters<Material['onBeforeCompile']>[0]) {
  shader.uniforms.uMicroWidth = microWidth
  shader.vertexShader =
    'attribute vec4 rimDistance; varying vec4 vRimDistance;\n' +
    shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRimDistance=rimDistance;')
  shader.fragmentShader =
    'uniform float uMicroWidth; varying vec4 vRimDistance;\n' +
    shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
 if (uMicroWidth >= 0.001) {
   vec4 dx=dFdx(vRimDistance), dy=dFdy(vRimDistance);
   vec4 footprint=abs(dx)+abs(dy);
   vec4 weight=(1.0-smoothstep(vec4(0.),vec4(max(uMicroWidth,0.001)),vRimDistance))
     *(1.0-smoothstep(vec4(uMicroWidth),vec4(3.*uMicroWidth+0.001),footprint));
   vec3 sx=-dFdx(vViewPosition), sy=-dFdy(vViewPosition);
   vec3 rx=cross(sy,normal), ry=cross(normal,sx);
   float det=dot(sx,rx);
   vec3 outward=-sign(det)*(dot(dx,weight)*rx+dot(dy,weight)*ry);
   float amount=min(1.,length(weight));
   normal=normalize(normal+0.62*amount*outward/max(length(outward),1e-8));
 }`,
    )
}
