import type { Material } from 'three'

// Distances to the four *exterior* edges in voxel units, interpolated over the quad.
// Surface gradients in view space also work with scaled instances and animated vertices.
export const microWidth = { value: 0 }
/** Narrower than this there is no bevel. */
export const LEAST_WIDTH = 0.001
/** A pixel this many widths wide sees none of it. */
export const LOST_AT = 3
/** How far the normal leans over at the very edge. */
export const EDGE_LEAN = 0.62
/** The same as nodes: nodes/microBevel.ts. */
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
 if (uMicroWidth >= ${LEAST_WIDTH}) {
   vec4 dx=dFdx(vRimDistance), dy=dFdy(vRimDistance);
   vec4 footprint=abs(dx)+abs(dy);
   vec4 weight=(1.0-smoothstep(vec4(0.),vec4(max(uMicroWidth,${LEAST_WIDTH})),vRimDistance))
     *(1.0-smoothstep(vec4(uMicroWidth),vec4(${LOST_AT}.*uMicroWidth+${LEAST_WIDTH}),footprint));
   vec3 sx=-dFdx(vViewPosition), sy=-dFdy(vViewPosition);
   vec3 rx=cross(sy,normal), ry=cross(normal,sx);
   float det=dot(sx,rx);
   vec3 outward=-sign(det)*(dot(dx,weight)*rx+dot(dy,weight)*ry);
   float amount=min(1.,length(weight));
   normal=normalize(normal+${EDGE_LEAN}*amount*outward/max(length(outward),1e-8));
 }`,
    )
}
