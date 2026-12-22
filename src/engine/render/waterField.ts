import type { Texture } from 'three'

/** All values in world blocks. A single active float can deform the water's normals. */
export interface WaterContact {
  x: number
  y: number
  z: number
  radius: number
  strength: number
}

export const createWaterFieldUniforms = () => ({
  uWaterMap: { value: null as Texture | null },
  uWaterMapOn: { value: 0 },
  uWaterMapOrigin: { value: [0, 0] as [number, number] },
  uWaterMapSize: { value: [1, 1] as [number, number] },
  uShoreMap: { value: null as Texture | null },
  uHasShore: { value: 0 },
  uContactMap: { value: null as Texture | null },
  uHasContact: { value: 0 },
  uContactTexel: { value: [1, 1] as [number, number] },
  uBobberContact: { value: [0, 0, 0, 0.09] as [number, number, number, number] },
  uBobberContactStrength: { value: 0 },
})

export const WATER_FIELD_GLSL = `
uniform sampler2D uWaterMap, uShoreMap, uContactMap;
uniform float uWaterMapOn,uHasShore,uHasContact,uWind;
uniform vec2 uWaterMapOrigin,uWaterMapSize,uContactTexel;
uniform vec4 uBobberContact;
uniform float uBobberContactStrength;
vec2 waterUV(vec2 xz) { return (xz-uWaterMapOrigin)/uWaterMapSize; }
bool islandWater(vec2 uv) { return uWaterMapOn>.5 && all(greaterThanEqual(uv,vec2(0.))) && all(lessThanEqual(uv,vec2(1.))); }
vec2 shoreInfo(vec2 uv) {
  if(!islandWater(uv) || uHasShore<.5) return vec2(0.,1.);
  vec2 b=texture2D(uShoreMap,uv).rg;
  return vec2(b.x*255.-.125,b.y);
}
vec2 waterVelocity(vec4 m) {
  return (m.gb*255.-128.)/127.;
}
// These levels are also used in the shoreline shader. Ponds have capillary
// movement, but no sea surf. A river's shorter wash follows its current.
float seaSurf(float kind) { return step(.83,kind); }
float riverSurf(float kind) { return step(.5,kind)*(1.-seaSurf(kind)); }
float washAmplitude(float kind) {
  return mix(.018,mix(.048,.15,seaSurf(kind)),step(.5,kind)) * mix(.68,1.18,clamp(uWind/1.8,0.,1.));
}
float washPhase(vec2 phase) { return phase.x+.48*sin(phase.y); }
float washHeight(vec2 phase, float kind) {
  return washAmplitude(kind)*cos(washPhase(phase))*(1.-uIce);
}
`

/** The last crest that could reach this height, reconstructed from the integrated wave phase.
 * Between crests the remaining wetness decays faster in sun and slower during rain.
 * It never depends on frame count or on a save's real-world time. */
export const SHORE_MEMORY_GLSL = `
float shoreMemory(vec2 phase,float kind,float h) {
  float amp=washAmplitude(kind)*(1.-uIce);
  float reach=.018+amp;
  float cover=1.-smoothstep(reach-.015,reach+.006,h);
  float threshold=clamp((h-.018)/max(.001,amp),-1.,1.);
  float phi=mod(washPhase(phase),6.283185307);
  float endAngle=acos(threshold);
  float age=max(0.,6.283185307-endAngle-phi);
  if(cos(phi)>=threshold) age=0.;
  float rate=(.72+.56*clamp(uWind/1.8,0.,1.))*(.96+.48*.63*cos(phase.y));
  float tau=mix(2.9,1.05,uDaylight*(1.-uRain))*(1.+.8*uWetOpen+.7*uRain);
  return cover*exp(-age/max(.1,rate*tau))*(1.-uIce);
}
`

export const MENISCUS_GLSL = `
float contactDistance(vec2 uv) { return texture2D(uContactMap,uv).r-.25; }
float contactEdge(float d, float width) {
  return smoothstep(-.15,-.025,d)*(1.-smoothstep(.025,width,d));
}
// The capillary ridge only bends the normal around the contact. It is lit
// by the same reflections and roughness as the surrounding water, never emissive.
vec3 waterMeniscus(vec3 p,vec2 uv) {
  vec2 slope=vec2(0.);
  float band=0.;
  if(islandWater(uv) && uHasContact>.5) {
    float d=contactDistance(uv);
    if(d>-.16 && d<.31) {
      vec2 grad=vec2(contactDistance(uv+vec2(uContactTexel.x,0.))-contactDistance(uv-vec2(uContactTexel.x,0.)),
                     contactDistance(uv+vec2(0.,uContactTexel.y))-contactDistance(uv-vec2(0.,uContactTexel.y)));
      grad/=max(length(grad),.003);
      float edge=contactEdge(d,.23);
      slope-=grad*edge*.28;
      band=max(band,edge);
    }
  }
  if(uBobberContactStrength>.001 && abs(p.y-uBobberContact.y)<.22) {
    vec2 v=p.xz-uBobberContact.xz;
    float r=length(v);
    float bw=max(fwidth(r),.018);
    float d=r-uBobberContact.w;
    float edge=smoothstep(-bw,0.,d)*(1.-smoothstep(.018,.095+bw,d))*uBobberContactStrength;
    slope-=v/max(r,.001)*edge*.32;
    band=max(band,edge);
  }
  return vec3(slope,band);
}
`
