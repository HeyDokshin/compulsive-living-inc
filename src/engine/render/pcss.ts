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
 * Pure string work on shader chunks: tested in Vitest against three's own chunk.
 */

/** The plain branch's depth test, replaced. */
const ANCHOR =
  /float depth = texture2D\( shadowMap, shadowCoord\.xy \)\.r;\s*#ifdef USE_REVERSED_DEPTH_BUFFER\s*shadow = step\( depth, shadowCoord\.z \);\s*#else\s*shadow = step\( shadowCoord\.z, depth \);\s*#endif/

/** Samples of the blocker search and of the filter. */
export const PCSS_SEARCH = 12
export const PCSS_FILTER = 20
/** Penumbra limits (texels): never harder than one texel, never wider than this. */
export const PCSS_MAX_TEXELS = 24

const BODY = `
				#ifdef USE_REVERSED_DEPTH_BUFFER
					float depth = texture2D( shadowMap, shadowCoord.xy ).r;
					shadow = step( depth, shadowCoord.z );
				#else
					// PCSS: how far the blockers are sets how wide the penumbra is
					vec2 pcssTexel = vec2( 1.0 ) / shadowMapSize;
					float pcssPhi = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * PI2;
					float pcssBlockers = 0.0;
					float pcssCount = 0.0;
					for ( int i = 0; i < ${PCSS_SEARCH}; i ++ ) {
						// (the first right here and most of them near: a twig on the ground is narrower than the gaps between
						// taps spread evenly, and where all of them miss it the shade has a hole of light)
						float r = float( i ) / ${PCSS_SEARCH - 1}.0;
						float a = float( i ) * 2.399963229728653 + pcssPhi;
						float d = texture2D( shadowMap, shadowCoord.xy + vec2( cos( a ), sin( a ) ) * r * r * ${PCSS_MAX_TEXELS}.0 * pcssTexel ).r;
						if ( d < shadowCoord.z ) { pcssBlockers += d; pcssCount += 1.0; }
					}
					if ( pcssCount > 0.0 ) {
						float pcssPenumbra = clamp( ( shadowCoord.z - pcssBlockers / pcssCount ) * shadowRadius, 1.0, ${PCSS_MAX_TEXELS}.0 );
						float lit = 0.0;
						for ( int i = 0; i < ${PCSS_FILTER}; i ++ ) {
							float r = sqrt( ( float( i ) + 0.5 ) / ${PCSS_FILTER}.0 );
							float a = float( i ) * 2.399963229728653 + pcssPhi;
							lit += step( shadowCoord.z, texture2D( shadowMap, shadowCoord.xy + vec2( cos( a ), sin( a ) ) * r * pcssPenumbra * pcssTexel ).r );
						}
						shadow = lit / ${PCSS_FILTER}.0;
					}
				#endif`

/** The shadow chunk with PCSS in its plain branch; null if three's chunk no longer has the expected shape. */
export function withPcss(chunk: string): string | null {
  // the only plain depth read in the chunk (VSM reads two moments, PCF compares in hardware)
  const found = chunk.match(new RegExp(ANCHOR.source, 'g'))
  if (found?.length !== 1) return null
  return chunk.replace(ANCHOR, BODY)
}

/**
 * Texels of penumbra per unit of shadow-map depth: the sun's angular size (radians) times the depth
 * range (world units), over the size of one texel (world units).
 */
export function penumbraScale(sunAngle: number, near: number, far: number, halfWidth: number, mapSize: number): number {
  const texel = (2 * halfWidth) / mapSize
  return (sunAngle * (far - near)) / texel
}
