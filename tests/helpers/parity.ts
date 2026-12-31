/**
 * What a character of the cast has not that the others have, each with its reason. Whoever is not named here has it all:
 * a new character either comes with it, or gets a line that says why not.
 */

const STILL_PAINTED = 'its picture still has the mouth painted: it is taken out with the pictures of the shop, the guests and the museum'

/** Mouths that do not change with the mood while they are shut. */
export const STILL_MOUTHS: Readonly<Record<string, string>> = {
  'onboarding:osya': STILL_PAINTED,
  'shop:tosha': STILL_PAINTED,
  'events:bruno': STILL_PAINTED,
  'events:pip': STILL_PAINTED,
  'events:myata': STILL_PAINTED,
  'events:plyos': STILL_PAINTED,
  'events:koritsa': STILL_PAINTED,
  'museum:mira': STILL_PAINTED,
}
