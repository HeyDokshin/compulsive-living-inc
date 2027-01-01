/** The GLSL of a tree: its crown in the season's colours, its bark, and the single leaves on it seen close up. */
import { CROWN_BEND, WIND_DELAY, WIND_DIR } from '../render/wind'
import { SNOW_LIES_GLSL } from '../render/surfaceWeather'
import { SIGHT_GLSL } from '../render/lodTransition'
import { NOISE_TEXTURE_GLSL } from '../render/ground/noise'

/** The crown under the single leaves is dark this share of their reach, then less and less so. */
export const FULL_WITHIN = 0.6
/** A leaf comes out in this share of the time all of them take, each in its turn: hardly any is ever seen half out. */
export const LEAF_OUT = 0.12
/** How high snow lies on a crown (voxels). */
export const SNOW_HIGH = 0.75

/** Noise in the tree's own space, with its slope: value, and how it changes along x, y, z. */
const NOISE = `
float leafHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec4 leafNoise(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
  vec2 o = vec2(0.0, 1.0);
  float a = leafHash(i), b = leafHash(i + o.yxx), c = leafHash(i + o.xyx), d = leafHash(i + o.yyx);
  float e = leafHash(i + o.xxy), g = leafHash(i + o.yxy), h = leafHash(i + o.xyy), k = leafHash(i + o.yyy);
  float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + h, k6 = a - b - e + g, k7 = -a + b + c - d + e - g - h + k;
  return vec4(
    a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z,
    du * vec3(k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z, k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x, k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y));
}
`

/**
 * Clumps of a crown: a soft field of lumps a few voxels across, 0…1, with a finer one over it for a ragged rim; and
 * the level of it a crown of this `fill` keeps what lies under (the field is bell-shaped round 0.5).
 */
const CLUMPS = `
float leafClump(vec3 at) { return leafNoise(at / 3.4).x * 0.9 + leafNoise(at / 1.1 + 11.3).x * 0.1; }
float leafKeep(float fill) { return mix(0.3, 0.7, fill); }
`

/**
 * The colour of the leaves at a place on the crown, and how thin they are there (`a`). `soft`: a coarse level of the
 * picture (the light and dark of the leaves, not the lines and rings painted on them); `kin`: which of the leaves it is;
 * `patchy`: broad patches of older and younger ones; `lies`: how far out on its lobe it is, and how high (crown.ts).
 */
const LOOK = `
uniform vec3 uLeaf, uLeafDeep, uLeafHigh, uLeafOwn;
uniform vec2 uLeafTone;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
float leafHueOf(vec3 c) {
  float most = max(max(c.r, c.g), max(c.b, 1e-4));
  return max(smoothstep(0.04, 0.14, (c.g - c.r) / most), smoothstep(0.02, 0.1, (min(c.r, c.b) - c.g) / most));
}
vec4 leafLook(vec3 soft, float kin, float patchy, vec2 lies) {
  float tone = clamp(dot(soft, LUMA) / uLeafTone.x, 0.6, 1.3);
  vec3 plain = mix(uLeafOwn * tone, soft, leafHueOf(soft) * 0.6);
  // no two leaves are of one colour: most the season's, some younger, some older
  vec3 season = mix(uLeaf, uLeafDeep, smoothstep(0.42, 0.1, kin * 0.6 + patchy * 0.4) * 0.85);
  season = mix(season, uLeafHigh, smoothstep(0.6, 0.9, kin * 0.7 + patchy * 0.3) * 0.8);
  vec3 leaves = mix(plain * mix(0.82, 1.16, kin), season * tone, uLeafTone.y);
  // deep between the lobes it is dark, at their ends and up in the sun it is light
  leaves *= mix(0.62, 1.16, smoothstep(0.25, 0.85, lies.x)) * mix(0.8, 1.05, lies.y);
  // (fresher than the picture, whose light and dark were painted over with grey)
  return vec4(max(vec3(0.0), mix(vec3(dot(leaves, LUMA)), leaves, 1.18)), smoothstep(0.6, 1.3, tone));
}
`

export const TREE_VERTEX_DECLS = `
attribute vec4 crown;
#ifdef LEAF_CARDS
attribute vec3 leafRoot;
attribute vec4 leafUv;
varying vec3 vLeafUv;
varying vec4 vLeafLook;
uniform vec3 diffuse;
uniform float uLeafFill;
#ifdef USE_MAP
uniform sampler2D map;
#endif
${NOISE}${CLUMPS}${LOOK}
#endif
#if defined(USE_INSTANCING_COLOR) && (defined(LEAF_CARDS) || defined(SIGHT_WINDOW))
#define CROWN_OPENS
${SIGHT_GLSL}
#endif
uniform vec2 uNoon;
uniform vec2 uLeafCards;
varying vec3 vLeafAt;
varying vec4 vCrown;
varying float vMossSide;
varying float vLeafNear;
varying float vPatchy;
${NOISE_TEXTURE_GLSL}
${SNOW_LIES_GLSL}
`

/** After `begin_vertex` (world-turned normals are ready by then). */
export const TREE_VERTEX = `
{
  vCrown = crown;
  vec3 stands = vec3(0.0);
  #ifdef USE_INSTANCING
    stands = (modelMatrix * instanceMatrix[3]).xyz;
    vec3 fromFoot = (modelMatrix * instanceMatrix * vec4(position, 0.0)).xyz;
  #else
    stands = modelMatrix[3].xyz;
    vec3 fromFoot = (modelMatrix * vec4(position, 0.0)).xyz;
  #endif
  // (which side of the trunk it is by where it lies round it: the faces of a trunk of few would show, each its own)
  vMossSide = dot(fromFoot.xz / max(1e-4, length(fromFoot.xz)), uNoon);
  // (the crown is darker under its single leaves: there are some as the camera comes near, none farther off)
  vLeafNear = uLeafCards.x * (1.0 - smoothstep(uLeafCards.y * ${FULL_WITHIN}, uLeafCards.y, distance(stands.xz, uCurveCenter.xz)));
  vec3 root = position;
  float lies = uWeatherOn > 0.5 && uSnow > 0.0 ? snowLies(crown.y * 2.0 - 1.0, stands.xz) * crown.x : 0.0;
  #ifdef LEAF_CARDS
    root = leafRoot;
    vLeafUv = vec3(leafUv.x * 2.0 - 1.0, leafUv.y, leafUv.z);
    vLeafNear = 1.0;
  #endif
  #ifdef CROWN_OPENS
    // where the crown opens round someone behind it, its leaves go whole, one after another, and only there
    vec4 rootSeen = modelMatrix * instanceMatrix * vec4(root, 1.0);
    float rootOff = dot(rootSeen.xz - uCurveCenter.xz, uCurveDir);
    rootSeen.y -= uCurve * rootOff * rootOff;
    float opens = instanceColor.x * sightOpen(projectionMatrix * viewMatrix * rootSeen);
    #ifdef LEAF_CARDS
      float left = (1.0 - opens) * instanceColor.y;
      vLeafNear = smoothstep(0.0, ${LEAF_OUT}, left * (1.0 + ${LEAF_OUT}) - fract(leafUv.z * 13.7));
    #else
      vLeafNear *= 1.0 - opens;
    #endif
  #endif
  // (broad patches: a corner of the crown is near enough to the next)
  vPatchy = noise3(root * 0.21 + 3.1);
  #ifdef LEAF_CARDS
    // A leaf is of one colour: worked out here and not in each of its pixels, where leaves lie many over each other.
    // (level 3 as on the crown: with no slope to go by, a bias of 3 gave 3 or 0, as the GPU pleased)
    vec3 soft = diffuse;
    #ifdef USE_MAP
      soft *= textureLod(map, vMapUv, 3.0).rgb;
    #endif
    vLeafLook = leafLook(soft, leafUv.z, vPatchy, crown.zw);
    // (one whose clump has fallen goes whole: no pixel of it is asked, and what is hidden behind others stays cheap)
    if (uLeafFill < 1.0 && leafClump(root) > leafKeep(uLeafFill)) vLeafNear = 0.0;
    // (where the snow is deep they lie pressed under it: it is lumpy with them)
    transformed = root + (transformed - root) * vLeafNear * (1.0 - 0.42 * lies);
  #endif
  vLeafAt = root;
  // snow has a thickness: what it lies on is lifted by it, so its edge is a soft step and not a line
  transformed.y += lies * ${SNOW_HIGH};
  #ifdef USE_INSTANCING
  {
    // The island's gusts lean the crowns (see render/wind.ts, and crownLean for the same on the CPU): the front
    // reaches each tree in its turn, the top a moment before the lower boughs. The boughs are heavy (they swing
    // back past their rest as a gust dies away), the lower ones stiff and the twigs at the top giving and
    // fluttering faster (boughLean). Undo instance rotation for the common wind direction.
    vec2 anchor = stands.xz;
    float delay = ${WIND_DELAY.crowns.toFixed(2)} + 0.5 - root.y * 0.03;
    float gust = windGust(anchor, delay);
    float tier = smoothstep(6.0, 26.0, root.y);
    float lean = boughLean(gust, windGust(anchor, delay + BOUGH_LAG), tier);
    float flutter = sin(uTime * (2.3 + 1.6 * tier) + anchor.x * 0.7 + anchor.y * 0.5 + root.y * 0.16);
    float bend = max(root.y, 0.0) * smoothstep(0.0, 12.0, root.y);
    float size = max(length(instanceMatrix[1].xyz), 1e-5);
    vec3 wind = vec3(${WIND_DIR[0].toFixed(4)}, 0.0, ${WIND_DIR[1].toFixed(4)}) * mat3(instanceMatrix) / size;
    transformed += wind * bend * (${CROWN_BEND.still} + uGust.w * ${CROWN_BEND.gust} * lean + 0.006 * flutter * (0.3 + gust) * (0.6 + 0.8 * tier)) * uWind;
    // Leaning (shaken, struck), a tree bends: its foot stays in the ground and the crown goes the whole way. One
    // that falls (leaning far) does so stiff, as it is.
    vec3 up = instanceMatrix[1].xyz / size;
    float leans = length(up.xz);
    vec3 over = vec3(up.x, 0.0, up.z) * mat3(instanceMatrix) / size;
    float stiff = smoothstep(0.14, 0.4, leans);
    transformed -= over * root.y * (1.0 - smoothstep(1.0, 13.0, root.y)) * (1.0 - stiff);
    #ifdef LEAF_CARDS
      // each leaf trembles about its stalk, all of them hard while the tree is shaken
      float own = leafUv.z * 6.2832;
      float shiver = (0.05 + 0.22 * gust) * uWind + min(0.5, leans * 6.0);
      transformed += objectNormal * (leafUv.y * vLeafNear * shiver * sin(uTime * (4.0 + 5.0 * leafUv.z) + own + root.x));
    #endif
  }
  #endif
}
`

export const TREE_FRAGMENT_DECLS = `
uniform float uFoliageLight, uLeafThickness;
uniform float uLeafFill;
uniform float uTrunkMoss;
varying vec3 vLeafAt;
varying vec4 vCrown;
varying float vMossSide;
varying float vLeafNear;
varying float vPatchy;
#ifdef LEAF_CARDS
varying vec3 vLeafUv;
varying vec4 vLeafLook;
#endif
${NOISE_TEXTURE_GLSL}${NOISE}${CLUMPS}${LOOK}
/** Bark: ridges running up the trunk, breaking and joining, finer ones between. How high it stands (0…1), and its slope. */
vec4 barkRelief(vec3 p) {
  vec4 bent = leafNoise(p * vec3(0.5, 0.35, 0.5) + 7.0);
  vec3 s1 = vec3(1.9, 0.3, 1.9), s2 = vec3(5.2, 0.9, 5.2);
  vec4 a = leafNoise(p * s1 + bent.x * 1.6), b = leafNoise(p * s2 + bent.x * 2.0);
  float ra = 1.0 - abs(a.x * 2.0 - 1.0), rb = 1.0 - abs(b.x * 2.0 - 1.0);
  // (smooth tops, sharp cracks)
  vec3 slope = -2.0 * sign(a.x - 0.5) * a.yzw * s1 * 0.68 - 2.0 * sign(b.x - 0.5) * b.yzw * s2 * 0.32;
  return vec4(1.0 - (ra * 0.68 + rb * 0.32), -slope);
}
/** The normal of a surface that also rises by rise (view units) a pixel right and a pixel up. */
vec3 treeBump(vec3 at, vec3 n, vec2 rise) {
  vec3 dx = dFdx(at), dy = dFdy(at);
  vec3 r1 = cross(dy, n), r2 = cross(n, dx);
  float det = dot(dx, r1);
  return normalize(abs(det) * n - sign(det) * (rise.x * r1 + rise.y * r2));
}
`

/** After `map_fragment`: `fill` thins the leaves out; the same cut for the shadow. */
export const TREE_CUT = `
if (uLeafFill < 1.0 && vCrown.x > 0.5 && leafClump(vLeafAt) > leafKeep(uLeafFill)) discard;
`

/** Then the colour: leaves and bark. */
export const TREE_COLOR = `
float leafMask = vCrown.x, leafThinness = 0.5;
// how many voxels a pixel covers: fine relief is drawn only where it can be seen
vec3 treeDx = dFdx(vLeafAt), treeDy = dFdy(vLeafAt);
float treeFine = 1.0 - smoothstep(0.05, 0.22, max(length(treeDx), length(treeDy)));
vec4 bark = vec4(0.5, 0.0, 0.0, 0.0);
{
  vec3 own = diffuseColor.rgb;
  vec3 leaves = own;
  if (leafMask > 0.0) {
    vec3 soft = own;
    #ifdef USE_MAP
      soft = texture2D(map, vMapUv, 3.0).rgb * diffuse;
    #endif
    vec4 look = leafLook(soft, noise3(vLeafAt * 0.55), vPatchy, vCrown.zw);
    leafThinness = look.a;
    // what is seen between the single leaves lies under them
    leaves = look.rgb * (1.0 - 0.38 * vLeafNear * leafMask);
  }
  if (leafMask < 1.0) {
   if (vCrown.z > 0.9 && leafMask <= 0.0) {
    // sawn through (cutMesh.ts): fresh wood with its rings
    #ifdef USE_MAP
      float ring = 0.5 + 0.5 * sin(length(vMapUv) * 13.0 + leafNoise(vLeafAt * 1.3).x * 4.0);
      own = mix(vec3(0.32, 0.17, 0.075), vec3(0.6, 0.39, 0.2), 0.35 + 0.65 * ring);
    #endif
   } else {
    // bark: cracks darker, ridges lighter (a pale bark is smoother)
    float pale = smoothstep(0.12, 0.4, dot(own, LUMA));
    if (treeFine > 0.0) {
      bark = barkRelief(vLeafAt) * vec4(1.0, vec3(treeFine * (1.0 - 0.7 * pale)));
      own *= mix(1.0, mix(0.6, 1.28, smoothstep(0.1, 0.85, bark.x)), treeFine * (1.0 - 0.75 * pale));
    }
    // the foot is dark with earth
    own *= mix(vec3(0.5, 0.46, 0.4), vec3(1.0), smoothstep(-0.2, 1.8, vLeafAt.y + bark.x * 0.8));
    // moss low on it: first in the cracks, then in tufts; more of it on the side the midday sun misses, with no line
    // where that side begins (the side says only how much, the tufts where)
    float low = 1.0 - smoothstep(0.5, 9.5, vLeafAt.y);
    if (uTrunkMoss * low > 0.0) {
      vec3 at = vLeafAt + 1.6 * leafNoise(vLeafAt * 0.9 + 3.7).yzw;
      float tufts = leafNoise(at * 0.5).x * 0.45 + leafNoise(at * 1.7 + 5.0).x * 0.33 + leafNoise(vLeafAt * 5.3 + 9.0).x * 0.22;
      tufts = smoothstep(0.24, 0.76, tufts) * 0.7 + bark.x * 0.3;
      float moss = smoothstep(-0.06, 0.4, low * (0.42 + 0.5 * smoothstep(-1.0, 1.0, -vMossSide)) * uTrunkMoss * 1.25 - tufts * 0.8);
      vec3 green = mix(vec3(0.12, 0.19, 0.05), vec3(0.3, 0.4, 0.13), leafNoise(vLeafAt * 5.5).x);
      // (the bark's light and dark go on under it)
      own = mix(own, green * mix(0.6, 1.2, smoothstep(0.1, 0.85, bark.x)), moss * 0.85);
    }
   }
  }
  diffuseColor.rgb = mix(own, leaves, leafMask);
}
`

/** The same of a single leaf, instead of the picture: it brings its colour with it. */
export const CARD_COLOR = `
float leafMask = 1.0, leafThinness = vLeafLook.a;
{
  float treeFine = 1.0 - smoothstep(0.05, 0.16, length(vec2(dFdx(vLeafUv.y), dFdy(vLeafUv.y))));
  // darker at the stalk; close up, a light rib down the middle and veins from it to the edge
  float across = abs(vLeafUv.x), vein = abs(fract((vLeafUv.y - across * 0.22) * 5.5) - 0.5);
  float veins = max(1.0 - smoothstep(0.03, 0.13, across), 0.55 * (1.0 - smoothstep(0.05, 0.2, vein)) * (1.0 - smoothstep(0.5, 1.0, across)));
  diffuseColor.rgb = vLeafLook.rgb * mix(0.7, 1.08, smoothstep(0.0, 0.55, vLeafUv.y)) * (1.0 + 0.3 * veins * treeFine);
}
`

/** Instead of `normal_fragment_begin`: a single leaf is lit the way it was turned when it grew, whichever side is seen. */
export const CARD_NORMAL = `
float faceDirection = 1.0;
vec3 normal = normalize(vNormal);
vec3 nonPerturbedNormal = normal;
`

/** After `normal_fragment_maps`: the relief. */
export const TREE_NORMAL = `
{
  #ifdef LEAF_CARDS
    // folded along the rib
    vec2 fold = vec2(dFdx(vLeafUv.x), dFdy(vLeafUv.x)) * sign(vLeafUv.x);
    normal = treeBump(-vViewPosition, normal, fold * 0.03 * vLeafNear);
  #else
    // the dents pressed into the crown by the model's relief look like clay: leaves keep little of them
    normal = normalize(mix(normal, nonPerturbedNormal, leafMask * 0.65));
    if (treeFine > 0.0 && leafMask < 1.0) {
      // (not over the rings of a cut end, which looks up)
      float side = 1.0 - smoothstep(0.55, 0.85, abs(inverseTransformDirection(normal, viewMatrix).y));
      vec2 rise = vec2(dot(bark.yzw, treeDx), dot(bark.yzw, treeDy));
      normal = treeBump(-vViewPosition, normal, rise * (0.03 * side * (1.0 - leafMask)));
    }
  #endif
}
`

/** After `lights_fragment_end`: the sun through the leaves. */
export const TREE_THROUGH = `
#if NUM_DIR_LIGHTS > 0
if (leafMask > 0.0) {
  // a leaf turned from the sun is lit through (where the sun reaches it at all: the light is already in shadow here)
  float turned = dot(normal, directLight.direction);
  float glow = 0.34 * max(0.0, -turned) + 0.12 * (1.0 - abs(turned));
  reflectedLight.directDiffuse += directLight.color * BRDF_Lambert(diffuseColor.rgb * vec3(1.06, 1.1, 0.72)) * (glow * leafMask * mix(0.4, 1.0, vLeafNear));
}
#endif
#if NUM_DIR_LIGHTS > 0
if (uFoliageLight > 0.0 && leafMask > 0.0) {
  vec3 towardSun = directionalLights[0].direction;
  float through = max(0.0, -dot(normal, towardSun));
  float rim = 1.0 - abs(dot(normal, geometryViewDir));
  float back = smoothstep(-0.2, 0.95, -dot(geometryViewDir, towardSun));
  vec3 scatterTint = sqrt(max(diffuseColor.rgb,vec3(0.0))) * vec3(1.0,0.98,0.55);
  float path = uLeafThickness * mix(1.28,0.68,leafThinness) / max(0.44,through);
  vec3 transmitted = exp(-path * vec3(0.55,0.75,1.28));
  reflectedLight.indirectDiffuse += transmitted * scatterTint * directionalLights[0].color * clSunLight * leafMask * uFoliageLight
    * (0.05+back*0.32) * (through*0.75+rim*rim*0.65);
}
#endif
`
