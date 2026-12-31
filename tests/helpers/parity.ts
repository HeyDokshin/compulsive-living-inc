/**
 * Where a character differs from the rest on purpose, and why. The tests over all of them (tests/engine/models/parity.test.ts)
 * take nothing else for an excuse, and an excuse nobody needs any more is a failure too.
 */

export type MoveAspect = 'ears' | 'tail' | 'gait' | 'walk'
export type LookAspect = 'scarf' | 'dyes'
export type LightAspect = 'thinEars' | 'glossyNose' | 'boots'

const NO_TAIL = 'the model has no tail'
const NO_EARS = 'the model has no outer ears'
const PERSON = {
  ears: 'the ears of a person keep still',
  tail: 'a person',
  gait: 'walks as the player steers: a sway of its own would be felt as a slip',
}

/** How a character moves by itself: what it goes without. */
export const MOVES_APART: Record<string, Partial<Record<MoveAspect, string>>> = {
  'player:boy': { ...PERSON, walk: 'the clips everyone borrows are his' },
  'player:maggie': { ...PERSON, walk: 'a hero of the player: only the old professor is told by the step' },
  'player:sailor': { ...PERSON, walk: 'a hero of the player: only the old professor is told by the step' },
  'player:professor': PERSON,
  'player:curly': { ...PERSON, walk: 'a hero of the player: only the old professor is told by the step' },
  'villagers:bublik': { tail: NO_TAIL },
  'villagers:gvozdik': { tail: NO_TAIL },
  'villagers:iriska': { gait: 'a fox sets its feet in one line and carries itself level' },
  'villagers:klever': { tail: NO_TAIL },
  'villagers:klyaksa': { ears: NO_EARS, tail: NO_TAIL },
  'villagers:kolyuchka': { tail: NO_TAIL },
  'villagers:kuvshinka': { ears: NO_EARS, tail: NO_TAIL },
  'villagers:pugovka': { tail: NO_TAIL },
  'villagers:zefirka': { tail: NO_TAIL },
  'events:bruno': { tail: NO_TAIL },
  'events:pip': { ears: NO_EARS },
  'events:plyos': { tail: NO_TAIL },
  'onboarding:kapa': { tail: NO_TAIL },
  'onboarding:osya': { ears: NO_EARS, tail: NO_TAIL },
}

const HUMAN_NOSE = { glossyNose: 'a nose of skin' }
const BAREFOOT = 'goes barefoot'

/** How the light takes a character: what is not on it. */
export const LIGHT_APART: Record<string, Partial<Record<LightAspect, string>>> = {
  'player:boy': HUMAN_NOSE,
  'player:maggie': HUMAN_NOSE,
  'player:sailor': HUMAN_NOSE,
  'player:professor': HUMAN_NOSE,
  'player:curly': HUMAN_NOSE,
  'villagers:klyaksa': { thinEars: NO_EARS },
  'villagers:kolyuchka': { boots: BAREFOOT },
  'villagers:kuvshinka': { thinEars: NO_EARS, glossyNose: 'a frog: nostrils only' },
  'villagers:ponchik': { boots: BAREFOOT },
  'events:pip': { thinEars: NO_EARS },
  'onboarding:kapa': { glossyNose: 'nostrils in a muzzle of short hair, no bare nose' },
  'onboarding:osya': { thinEars: NO_EARS, boots: BAREFOOT },
  'shop:tosha': { boots: BAREFOOT },
}

/** What the game puts on somebody or changes the colours of: who cannot have it. */
export const LOOK_APART: Record<string, Partial<Record<LookAspect, string>>> = {
  'player:curly': { scarf: 'wears a scarf of her own' },
  'events:plyos': { scarf: 'the hood of the hoodie lies round the neck and its strings hang where a scarf would' },
  'onboarding:osya': { scarf: "a sailor's collar with a kerchief tied under the chin" },
}

/** What a spot is made of: stuff, colour in the picture, and its place (up, to the side, in front). */
export type Spot = [is: string, color: string, y: number, x: number, z: number]

/** Read from the files, each where two things run together or are of one colour: a boot by a trouser leg, a cuff on a paw. */
export const SPOTS: Record<string, Spot[]> = {
  'villagers:bublik': [
    ['leather', '#463125', 0.005, -0.27, 0.05],
    ['wool', '#4c453c', 0.533, -0.153, 0.122],
    ['cloth', '#796e64', 1.015, 0.01, 0.077],
    ['gloss', '#372923', 1.237, 0.031, 0.358],
    ['wool', '#5f4529', 0.713, -0.008, 0.201],
    ['fur', '#504745', 1.19, 0.01, -0.309],
  ],
  'villagers:iriska': [
    ['fur', '#834017', 1.036, 0.518, 0.079],
    ['fur', '#7d4018', 0.203, 0.114, -0.073],
    ['wool', '#db8353', 1.066, -0.291, 0.042],
    ['fur', '#bc8c68', 1.695, 0.297, 0.047],
  ],
  'onboarding:kapa': [
    ['cloth', '#845837', 0.308, 0.056, 0.016],
    ['cloth', '#845533', 0.227, -0.16, -0.224],
    ['leather', '#794c30', 0.048, -0.047, -0.138],
    ['wool', '#978b66', 0.848, 0.311, 0.009],
  ],
  'villagers:khlyastik': [
    ['cloth', '#5e5b57', 1.014, 0.164, -0.172],
    ['cloth', '#4f575d', 1.762, -0.066, -0.21],
    ['fur', '#42362c', 1.045, 0.76, 0.072],
    ['cloth', '#6a6357', 0.214, 0.157, 0.125],
    ['fur', '#33302a', 0.117, 0.42, -0.166],
    ['fur', '#312b26', 0.335, 0.242, -0.375],
    ['cloth', '#4f5359', 0.567, -0.316, 0.105],
    ['gloss', '#1e1c1a', 1.359, 0.005, 0.413],
  ],
  'villagers:klever': [
    ['leather', '#aa9079', 1.788, -0.189, -0.11],
    ['cloth', '#837d64', 0.935, 0.211, 0.216],
    ['leather', '#524233', 1.071, -0.773, 0.062],
    ['wool', '#bda791', 0.202, 0.231, -0.005],
    ['wool', '#b3ac94', 1.185, 0.193, -0.136],
    ['cloth', '#867f62', 0.679, -0.313, 0.072],
    ['wool', '#bcb197', 0.883, 0.23, 0.167],
  ],
  'villagers:klyaksa': [
    ['fur', '#756329', 1.644, 0.391, 0.109],
    ['leather', '#dd9628', 0.454, -0.372, -0.077],
  ],
  'villagers:kolyuchka': [
    ['fur', '#ae947d', 0.112, 0.174, 0.145],
    ['fur', '#6f5e4d', 1.508, 0.057, 0.326],
    ['fur', '#937663', 0.878, -0.84, 0.104],
    ['cloth', '#b9a17e', 0.322, 0.223, 0.347],
    ['fur', '#c8b199', 0.286, 0.348, 0.059],
    ['hair', '#ae9e8d', 1.6, 0.084, -0.096],
    ['hair', '#c9b39b', 0.261, 0.299, -0.031],
  ],
  'villagers:kuvshinka': [['leather', '#502a17', 0.082, 0.272, 0.123]],
  'player:maggie': [
    ['wool', '#c9b39b', 0.223, -0.197, 0.024],
    ['wool', '#cca68b', 0.992, -0.124, 0.066],
    ['wool', '#c7a18c', 0.615, 0.105, 0.254],
    ['hair', '#ab7351', 1.484, 0.293, -0.033],
  ],
  'onboarding:osya': [
    ['wool', '#7e858e', 1.02, 0.223, -0.344],
    ['wool', '#8b9197', 0.642, -0.376, -0.257],
    ['fur', '#cfc7b7', 0.834, -0.717, -0.005],
    ['wool', '#445063', 1.155, 0.209, -0.25],
    ['fur', '#d6c8b8', 0.457, -0.106, 0.392],
  ],
  'villagers:pugovka': [
    ['cloth', '#c1baa5', 1.068, 0.492, 0.043],
    ['leather', '#957f6b', 0.989, -0.803, 0.045],
    ['cloth', '#e2d3bf', 1.204, 0.121, 0.105],
    ['wool', '#c8b4a0', 0.115, 0.219, -0.116],
    ['fur', '#d7cab5', 0.949, 0.638, -0.069],
    ['cloth', '#827472', 0.227, 0.019, -0.067],
    ['fur', '#d8ccb7', 1.248, 0.127, -0.174],
    ['gloss', '#4d301f', 1.406, -0.001, 0.35],
  ],
  'villagers:ryabinka': [
    ['leather', '#4c3424', 0.042, -0.311, 0.15],
    ['wool', '#765542', 1.139, -0.678, 0.109],
    ['cloth', '#674029', 0.677, 0.267, 0.198],
    ['wool', '#cbb8a0', 0.23, 0.294, 0.113],
    ['wool', '#866752', 1.196, -0.515, 0.074],
    ['cloth', '#d5bc9e', 1.064, -0.344, 0.154],
    ['wool', '#c9b79d', 0.254, 0.06, -0.038],
    ['gloss', '#342926', 1.427, -0.009, 0.482],
  ],
  'player:sailor': [['wool', '#999499', 0.918, 0.056, 0.205]],
  'shop:tosha': [
    ['leather', '#6b3e24', 0.654, 0.344, -0.093],
    ['leather', '#653d20', 0.911, -0.217, 0.102],
    ['fur', '#c5a18d', 0.46, 0.601, -0.372],
    ['cloth', '#765b36', 0.639, -0.275, 0.184],
    ['gloss', '#4b3f37', 1.314, 0.009, 0.428],
  ],
  'workshops:runa': [
    ['gloss', '#e9ab97', 1.28, 0.02, 0.43],
    ['gloss', '#d9a78b', 1.271, -0.012, 0.422],
    ['fur', '#deb296', 1.292, -0.047, 0.416],
  ],
  'villagers:zefirka': [
    ['leather', '#d3af8a', 0.178, 0.083, -0.095],
    ['fur', '#e1d6c6', 0.254, -0.261, -0.004],
    ['fur', '#e9ddcc', 0.21, 0.229, 0.048],
    ['fur', '#ddc2a8', 0.847, -0.642, -0.09],
    ['cloth', '#d4a488', 0.377, -0.351, 0.126],
    ['cloth', '#dfa198', 0.31, 0.31, 0.2],
    ['gloss', '#e6cdba', 1.239, 0.004, 0.342],
  ],
}
