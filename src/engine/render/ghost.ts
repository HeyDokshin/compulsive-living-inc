/** Display values are about linear light to this power. */
const GAMMA = 2.2

/**
 * Opacity for the see-through silhouette of someone hidden. It is given as it should look in display values;
 * blended in linear light (the HDR picture) the same share of white would glare, so less of it goes in.
 */
export function ghostOpacity(opacity: number, linear: boolean): number {
  return linear ? opacity ** GAMMA : opacity
}
