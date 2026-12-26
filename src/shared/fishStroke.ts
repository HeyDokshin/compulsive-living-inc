export function fishGait(id: string) {
  const species = id.split(':')[1]
  switch (species) {
    case 'ray':
    case 'flounder':
    case 'fog_flounder':
      return 'wings'
    case 'eel':
    case 'river_lamprey':
    case 'loach':
    case 'jade_loach':
      return 'ribbon'
    case 'octopus':
      return 'arms'
    case 'squid':
      return 'jet'
    case 'seahorse':
    case 'ocean_sunfish':
    case 'pufferfish':
      return 'hover'
    default:
      return 'tail'
  }
}

// Coordinates are voxel units with the origin on the belly, nose at +X.
// The wave travels from the shoulders to the tail. Keep the head still at the hook.
export const FISH_STROKES = {
  tail: 'transformed.z += span * tail * tail * (power * sin(beat - 3.7 * tail) + fishBend);',
  ribbon: 'transformed.z += span * smoothstep(.04, .64, tail) * (.74 * power * sin(beat - 8.5 * tail) + fishBend * tail);',
  wings: 'transformed.y += span * power * .48 * wing * wing * sin(beat - tail * 2.4 - wing * 1.7);',
  arms: 'transformed.xz *= 1. + power * (1. - heightRatio) * sin(beat - 2.6 * (1. - heightRatio) + position.z * .22);',
  jet: 'transformed.yz += vec2(position.y - fishSize.y * .5, position.z) * power * smoothstep(.12,.6,tail) * sin(beat - tail * 3.);',
  hover: 'transformed.y += span * power * .35 * wing * sin(beat * 2.);',
}

export const fishStroke = (id: string) => FISH_STROKES[fishGait(id)]
