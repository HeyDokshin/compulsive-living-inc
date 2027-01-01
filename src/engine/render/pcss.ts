/**
 * Soft shadows that harden at contact (PCSS): a shadow is sharp where a thing stands on the ground and
 * softens with the distance to what casts it, as under a real sun. The idea and the Vogel-disk / noise
 * sampling follow Drei's `pcss` (N8Programs) and three's PCSS example; Drei's own patch no longer fits
 * three r187, whose PCF shadows compare depths in hardware (`sampler2DShadow`) and so can't tell how
 * far the blocker is. This one goes into the plain (`BasicShadowMap`) branch, where the shadow map is
 * read as depth.
 *
 * The light's `shadow.radius` carries the penumbra scale: texels of blur per unit of depth difference
 * (in the shadow map's 0…1 depth), worked out on the CPU from the sun's size and the map's coverage
 * (`penumbraScale`).
 *
 * What is made of many small leaves or blades takes fewer samples (`PCSS_ROUGH`, `roughly` below): grain is lost among
 * them, and in a wood they are most of the picture. (Skipping where all is in the sun, or all in the shade, saves
 * nothing on an Apple M1: neighbouring pixels are worked out together, and one of them nearly always needs it all.)
 *
 * Pure string work on shader chunks: tested in Vitest against three's own chunk.
 */

/** The plain branch's depth test, replaced. */
const ANCHOR =
  /float depth = texture2D\( shadowMap, shadowCoord\.xy \)\.r;\s*#ifdef USE_REVERSED_DEPTH_BUFFER\s*shadow = step\( depth, shadowCoord\.z \);\s*#else\s*shadow = step\( shadowCoord\.z, depth \);\s*#endif/

/** Samples of the blocker search and of the filter. */
export const PCSS_SEARCH = 12
export const PCSS_FILTER = 20
/**
 * The same where nobody sees the grain. The search can spare little: with 6 samples a third of the pixels beside a
 * twig's shadow find nothing over them and stay lit, and the shadow comes out paler and thinner.
 */
export const PCSS_ROUGH_SEARCH = 10
export const PCSS_ROUGH_FILTER = 8
/** Every next sample lies this much farther round (radians): the golden angle. */
export const PCSS_STEP = Math.PI * (3 - Math.sqrt(5))
/** Penumbra limits (texels): never harder than one texel, never wider than this. */
export const PCSS_MAX_TEXELS = 24
/** The most a tap's own plane may move its depth (a share of the map's range, about a block): past that the slope is edge-on. */
export const PCSS_LEAN = 0.0025

const number = (v: number) => v.toFixed(8)

const BODY = `
				#ifdef PCSS_ROUGH
					#define PCSS_SEARCH ${PCSS_ROUGH_SEARCH}
					#define PCSS_FILTER ${PCSS_ROUGH_FILTER}
				#else
					#define PCSS_SEARCH ${PCSS_SEARCH}
					#define PCSS_FILTER ${PCSS_FILTER}
				#endif
				#ifdef PCSS_LOOPS
					#define PCSS_COUNT( n ) int( min( float( n ), shadowMapSize.x ) )
				#else
					#define PCSS_COUNT( n ) n
				#endif
				#ifdef USE_REVERSED_DEPTH_BUFFER
					float depth = texture2D( shadowMap, shadowCoord.xy ).r;
					shadow = step( depth, shadowCoord.z );
				#else
					// PCSS: how far the blockers are sets how wide the penumbra is
					vec2 pcssTexel = vec2( 1.0 ) / shadowMapSize;
					float pcssPhi = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * PI2;
					// how the lit surface itself leans in the map: on a slope the taps around are measured against its own
					// plane, or it would be its own shade (ribs across a roof, grain on what the sun only grazes)
					vec3 pcssDx = dFdx( shadowCoord.xyz );
					vec3 pcssDy = dFdy( shadowCoord.xyz );
					float pcssDet = pcssDx.x * pcssDy.y - pcssDx.y * pcssDy.x;
					vec2 pcssLean = abs( pcssDet ) > 1e-14
						? vec2( pcssDy.y * pcssDx.z - pcssDx.y * pcssDy.z, pcssDx.x * pcssDy.z - pcssDy.x * pcssDx.z ) / pcssDet
						: vec2( 0.0 );
					#define PCSS_PLANE( off ) ( shadowCoord.z + clamp( dot( pcssLean, off ), -${PCSS_LEAN}, ${PCSS_LEAN} ) )
					// (each sample's direction is the last one's, turned: a sine and a cosine for each cost more than reading the map)
					const mat2 pcssStep = mat2( ${number(Math.cos(PCSS_STEP))}, ${number(Math.sin(PCSS_STEP))}, ${number(-Math.sin(PCSS_STEP))}, ${number(Math.cos(PCSS_STEP))} );
					vec2 pcssFirst = vec2( cos( pcssPhi ), sin( pcssPhi ) );
					vec2 pcssDir = pcssFirst;
					float pcssBlockers = 0.0;
					float pcssCount = 0.0;
					for ( int i = 0; i < PCSS_COUNT( PCSS_SEARCH ); i ++ ) {
						// (the first right here and most of them near: a twig on the ground is narrower than the gaps between
						// taps spread evenly, and where all of them miss it the shade has a hole of light)
						float r = float( i ) / float( PCSS_SEARCH - 1 );
						vec2 off = pcssDir * r * r * ${PCSS_MAX_TEXELS}.0 * pcssTexel;
						pcssDir = pcssStep * pcssDir;
						float d = textureLod( shadowMap, shadowCoord.xy + off, 0.0 ).r;
						if ( d < PCSS_PLANE( off ) ) { pcssBlockers += d; pcssCount += 1.0; }
					}
					if ( pcssCount > 0.0 ) {
						float pcssPenumbra = clamp( ( shadowCoord.z - pcssBlockers / pcssCount ) * shadowRadius, 1.0, ${PCSS_MAX_TEXELS}.0 );
						// at contact the edge is a texel or two wide, and a texel is several pixels up close: read whole, with
						// smooth weights over the 4 x 4 round the spot, it has neither steps nor grain
						#ifdef PCSS_ROUGH
							const float pcssClose = 0.0;
						#else
							float pcssClose = 1.0 - smoothstep( 2.0, 3.0, pcssPenumbra );
						#endif
						float pcssNear = 0.0;
						float pcssFar = 0.0;
						if ( pcssClose > 0.0 ) {
							vec2 pcssAt = shadowCoord.xy * shadowMapSize - 0.5;
							vec2 f = fract( pcssAt );
							ivec2 pcssBase = ivec2( floor( pcssAt ) );
							ivec2 pcssMost = ivec2( shadowMapSize ) - 1;
							vec2 g = 1.0 - f;
							vec4 wx = vec4( g.x * g.x * g.x, 4.0 - 3.0 * f.x * f.x * ( 2.0 - f.x ), 4.0 - 3.0 * g.x * g.x * ( 2.0 - g.x ), f.x * f.x * f.x ) / 6.0;
							vec4 wy = vec4( g.y * g.y * g.y, 4.0 - 3.0 * f.y * f.y * ( 2.0 - f.y ), 4.0 - 3.0 * g.y * g.y * ( 2.0 - g.y ), f.y * f.y * f.y ) / 6.0;
							for ( int j = 0; j < 4; j ++ ) for ( int i = 0; i < 4; i ++ ) {
								vec2 off = ( vec2( float( i - 1 ), float( j - 1 ) ) - f ) * pcssTexel;
								pcssNear += wx[ i ] * wy[ j ] * step( PCSS_PLANE( off ), texelFetch( shadowMap, clamp( pcssBase + ivec2( i - 1, j - 1 ), ivec2( 0 ), pcssMost ), 0 ).r );
							}
						}
						if ( pcssClose < 1.0 ) {
							pcssDir = pcssFirst;
							for ( int i = 0; i < PCSS_COUNT( PCSS_FILTER ); i ++ ) {
								float r = sqrt( ( float( i ) + 0.5 ) / float( PCSS_FILTER ) );
								vec2 off = pcssDir * r * pcssPenumbra * pcssTexel;
								pcssDir = pcssStep * pcssDir;
								pcssFar += step( PCSS_PLANE( off ), textureLod( shadowMap, shadowCoord.xy + off, 0.0 ).r );
							}
							pcssFar /= float( PCSS_FILTER );
						}
						shadow = mix( pcssFar, pcssNear, pcssClose );
					}
				#endif`

/** A material's shader whose soft shadows are worked out roughly (before three puts its chunks in). */
export const roughly = (fragment: string): string => fragment.replace('#include <shadowmap_pars_fragment>', '#define PCSS_ROUGH\n$&')

/**
 * A material's shader whose loops over the samples stay loops. The compiler writes a loop of a known length out, sample by
 * sample, which is much faster (6 ms of a wood's frame on an M1) — but on one shader Metal's compiler breaks over that and
 * the whole picture is lost (an M5 Pro, macOS 27.3). There the count is read off the map's size, which is always more.
 */
export const keepingLoops = (fragment: string): string => fragment.replace('#include <shadowmap_pars_fragment>', '#define PCSS_LOOPS\n$&')

/** The shadow chunk with PCSS in its plain branch; null if three's chunk no longer has the expected shape. */
export function withPcss(chunk: string): string | null {
  // the only plain depth read in the chunk (VSM reads two moments, PCF compares in hardware)
  const found = chunk.match(new RegExp(ANCHOR.source, 'g'))
  if (found?.length !== 1) return null
  return chunk.replace(ANCHOR, () => BODY)
}

/**
 * Texels of penumbra per unit of shadow-map depth: the sun's angular size (radians) times the depth
 * range (world units), over the size of one texel (world units).
 */
export function penumbraScale(sunAngle: number, near: number, far: number, halfWidth: number, mapSize: number): number {
  const texel = (2 * halfWidth) / mapSize
  return (sunAngle * (far - near)) / texel
}
