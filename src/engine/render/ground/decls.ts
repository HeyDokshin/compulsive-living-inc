import { WATER_FIELD_GLSL, SHORE_MEMORY_GLSL } from '../waterField'
import { CAUSTIC_GLSL } from '../waterLight'
import { NOISE_TEXTURE_GLSL } from './noise'
import { PUDDLE_GLSL } from '../puddles'
import { SNOW_NOISE_GLSL } from '../snowCover'
import { PRINTS_GLSL } from './prints'
import { LAMP_DECLS } from '../surfaceWeather'

/** Detail slots the shader knows (same as BlockAtlas.MAX_DETAIL_SLOTS). */
export const MAX_SLOTS = 24

/** What every part of the ground's fragment shader shares: uniforms, varyings, the materials' pictures. */
export const GROUND_DECLS = `
#define MAX_SLOTS ${MAX_SLOTS}
uniform vec2 uVariants[MAX_SLOTS];
uniform vec4 uVariantLooks[MAX_SLOTS];
uniform float uVarietyScale;
uniform float uVarietyTint;
uniform float uVarietySoft;
uniform vec3 uSnowColor;
uniform float uSnowRimShadow;
uniform float uSnowRim;
uniform float uBankLean;
uniform vec2 uSnowLip;
uniform vec2 uSnowCap;
uniform float uSnowNeutral;
uniform vec2 uSoilSpill;
uniform float uSnowGlint;
uniform float uSnowBreak;
uniform float uSnowRelief;
uniform vec3 uLawnTint;
uniform float uDetailBump;
uniform float uLitter;
uniform vec3 uLitterA;
uniform vec3 uLitterB;
uniform float uLitterMask[MAX_SLOTS];
uniform float uSoaks[MAX_SLOTS];
uniform float uLaid[MAX_SLOTS];
/** How neatly a material is laid: paving keeps its border and has no finer layer, lying turned, over its joints. */
float laidOf(float slot) { return slot < -0.5 ? 0.0 : uLaid[int(floor(slot + 0.5))]; }
float soakOf(float slot) { return slot < -0.5 ? 0.0 : uSoaks[int(floor(slot + 0.5))]; }
${SNOW_NOISE_GLSL}${PUDDLE_GLSL}${NOISE_TEXTURE_GLSL}${PRINTS_GLSL}
/** Wind-blown ripples and drifts on the snow: analytical (d/dx, d/dz) slope in 3 texture fetches (was 9). */
vec2 snowWavesGrad(vec2 p) {
  vec2 w = vec2(p.x * 0.8 + p.y * 0.6, p.y * 0.8 - p.x * 0.6);
  vec2 gw = tNoiseGrad(w * 0.42 + 2.0).yz * (0.85 * 0.42) + tNoiseGrad(w * 3.3).yz * (0.05 * 3.3);
  vec2 gp = tNoiseGrad(p * vec2(0.8, 1.15) + 7.0).yz * vec2(0.8, 1.15) * 0.28;
  return vec2(gw.x * 0.8 - gw.y * 0.6, gw.x * 0.6 + gw.y * 0.8) + gp;
}
uniform float uRain;
uniform vec3 uPuddleSky;
uniform float uWetSheen;
uniform float uSoaked;
uniform vec2 uShelter;
uniform float uShelterDark;
${LAMP_DECLS}
uniform float uFrost;
uniform float uFrostWhite;
uniform highp sampler2DArray uDetailAtlas;
uniform highp sampler2DArray uDetailNormals;
uniform float uDetailNormalsOn;
uniform float uEdgeHeight;
uniform float uMacro;
uniform float uMudSlot;
uniform float uCrustSlot;
uniform float uDetailStrength;
uniform float uDetailScale;
uniform float uDetailFine;
uniform float uDetailFineScale;
uniform float uDetailSharp;
uniform float uDetailContrast;
uniform float uEdgeRagged;
uniform vec3 uWearColor;
uniform float uWearSlot;
uniform float uWearMask[MAX_SLOTS];
uniform float uLip;
uniform float uUnderLip;
uniform float uStrata;
uniform vec4 uPaving;
uniform float uTime;
uniform float uCaustics;
uniform float uCausticScale;
uniform float uCausticFade;
uniform float uWetDark;
uniform vec2 uWetRim;
uniform float uBedTint,uWaterCapture;
uniform vec3 uWaterShallow;
uniform float uIce;
varying vec2 vWet;
varying float vBank;
varying float vDetail;
varying vec3 vColor2;
varying vec2 vMat2;
varying vec3 vWPos;
varying vec3 vWNormal;
${CAUSTIC_GLSL}
${WATER_FIELD_GLSL}
${SHORE_MEMORY_GLSL}
/** 0…1 along a bank: how long the tongues hanging over it are there, rounded. */
float tongue(vec2 xz) {
  float n = tNoise(xz * 1.2 + 5.0) * 0.55 + tNoise(xz * 2.7 + 9.0) * 0.45;
  return smoothstep(0.25, 0.85, n);
}
/** Is what hangs this long still there, so far down? (a line a pixel wide) */
float spill(float down, float hang) {
  float l = hang - down;
  float w = max(fwidth(l) * 0.75, 1e-4);
  return smoothstep(-w, w, l);
}
/** How far inside the edge of the snow a spot of a bank is, where it hangs in caps over that edge, round below, no two of one
 * length, shorter towards where it ends: \`inside\` is how far it would be without them, \`down\` how far down the bank, \`lumps\`
 * two noises (-1…1). Leaves how long the caps are by each noise, how near their ends are, and how much of the spot is cap. */
float snowCapped(float inside, float down, vec2 lumps, out vec2 longs, out float ends, out float k) {
  longs = sqrt(lumps * lumps + 0.012);
  ends = clamp(inside / max(uSnowCap.x, 0.01), 0.0, 1.0);
  ends *= 2.0 - ends;
  float hang = (uSnowCap.x + uSnowCap.y * (longs.x * 0.95 + longs.y * 0.5)) * ends - down;
  // (the nearer edge of the two, one running softly into the other)
  float soft = 0.02 + 0.34 * smoothstep(0.0, 0.3, down);
  k = clamp(0.5 + (inside - hang) / soft, 0.0, 1.0);
  return mix(inside, hang, k) - 0.5 * soft * k * (1.0 - k);
}
/** A spot of ground: its color over the ground's own, how high it stands (0…1), which way it leans (world), how open it is. */
struct Ground { vec3 col; float h; vec3 bump; float ao; };
/** How fast the materials' coordinates run over the screen (set once, before any branch). */
vec3 groundDx;
vec3 groundDy;
/** The finer layer lies turned against the coarse one: no tiles to see. */
const mat2 FINE_TURN = mat2(0.799, 0.602, -0.602, 0.799);
/** The mip a picture is read at when it is read without anisotropy: between the long and the short side of the pixel's footprint. */
float groundLod(vec2 dx, vec2 dy) {
  return 0.25 * log2(max(dot(dx, dx) * dot(dy, dy), 1e-16)) + log2(float(textureSize(uDetailAtlas, 0).x));
}
void groundFace(inout Ground g, float slot, vec2 p, vec2 dx, vec2 dy, float w, vec3 ax, vec3 ay) {
  vec4 c = textureGrad(uDetailAtlas, vec3(p, slot), dx, dy);
  // the finer layer and the normals at one mip, no anisotropy: they model the light, their own sharpness at a slant is not seen,
  // and an anisotropic read costs as much again as all the rest of the ground
  float lod = groundLod(dx, dy);
  float finer = uDetailFine * (1.0 - uLaid[int(slot)]);
  vec4 f = vec4(0.5, 0.5, 0.5, c.a);
  if (finer > 0.0) {
    vec2 q = FINE_TURN * p * uDetailFineScale + vec2(0.37, 0.73);
    f = textureLod(uDetailAtlas, vec3(q, slot), lod + log2(uDetailFineScale));
  }
  g.col += w * c.rgb * 2.0 * mix(vec3(1.0), f.rgb * 2.0, finer);
  g.h += w * mix(c.a, f.a, 0.4 * finer);
  if (uDetailNormalsOn > 0.5) {
    vec3 n = textureLod(uDetailNormals, vec3(p, slot), lod).xyz;
    vec2 t = (n.xy - 0.502) * 2.0;
    g.bump += w * (ax * t.x + ay * t.y);
    g.ao += w * n.z;
  } else g.ao += w * (0.82 + 0.36 * c.a);
}
Ground bareGround() { return Ground(vec3(1.0), 0.5, vec3(0.0), 1.0); }
/** A material round the spot, seen from three sides: from above alone where the ground lies flat. */
Ground groundOf(float slot, vec3 p, vec3 w) {
  if (slot < -0.5 || uDetailStrength <= 0.0) return bareGround();
  float s = floor(slot + 0.5);
  Ground g = Ground(vec3(0.0), 0.0, vec3(0.0), 0.0);
  #ifdef GROUND_PLAIN
  groundFace(g, s, p.xz, groundDx.xz, groundDy.xz, 1.0, vec3(1.0, 0.0, 0.0), vec3(0.0, 0.0, 1.0));
  #else
  if (w.y > 0.0) groundFace(g, s, p.xz, groundDx.xz, groundDy.xz, w.y, vec3(1.0, 0.0, 0.0), vec3(0.0, 0.0, 1.0));
  if (w.x > 0.0) groundFace(g, s, p.zy, groundDx.zy, groundDy.zy, w.x, vec3(0.0, 0.0, 1.0), vec3(0.0, 1.0, 0.0));
  if (w.z > 0.0) groundFace(g, s, p.xy, groundDx.xy, groundDy.xy, w.z, vec3(1.0, 0.0, 0.0), vec3(0.0, 1.0, 0.0));
  #endif
  g.col = mix(vec3(1.0), max(vec3(0.0), 1.0 + (g.col - 1.0) * uDetailContrast), uDetailStrength);
  g.ao = mix(1.0, g.ao, uDetailStrength);
  return g;
}
Ground mixGround(Ground a, Ground b, float k) {
  return Ground(mix(a.col, b.col, k), mix(a.h, b.h, k), mix(a.bump, b.bump, k), mix(a.ao, b.ao, k));
}
/** The ground of a slot: its material, patches of others over it (clover, a meadow, dry grass), the season's tint. */
Ground groundAt(float slot, vec3 p, vec3 w) {
  Ground g = groundOf(slot, p, w);
  if (slot < -0.5) return g;
  int s = int(floor(slot + 0.5));
  vec2 vr = uVariants[s];
  for (int k = 0; k < 3; k++) {
    if (float(k) >= vr.y) break;
    float vs = vr.x + float(k);
    vec4 look = uVariantLooks[int(vs)];
    vec2 q = vWPos.xz * uVarietyScale * (1.0 + 0.31 * float(k)) + float(k) * 17.3;
    // (they thin out blade by blade)
    float m = smoothstep(1.0 - look.w - uVarietySoft, 1.0 - look.w + uVarietySoft, tPatch(q) + (g.h - 0.5) * 0.14);
    if (m <= 0.0) continue;
    Ground v = groundOf(vs, p, w);
    v.col *= mix(vec3(1.0), look.rgb, uVarietyTint);
    g = mixGround(g, v, m);
  }
  if (uLitterMask[s] > 0.5) g.col *= uLawnTint;
  return g;
}
`
