/**
 * What the characters do in the `act-*` scenes of tools/shots.mjs, on the open lawn: who is there, how the camera looks at
 * them, what they do and at which moments a picture is taken. `castStage.mjs` puts them there; the rows that only stand are in `castRows.mjs`.
 */

/**
 * @typedef {object} Figure
 * @property {string} id a character model; `villager:<name>`: a neighbour in their own colours and things
 * @property {readonly [number, number]} at blocks to the right in the picture, and towards the camera
 * @property {number} [turn] degrees from facing the camera (90: to the right in the picture)
 * @property {object} [model] more of the entity's `model`: `wear`, `palette`, `head`, `build`, `marks`…
 * @property {string} [seat] a piece of furniture they sit on
 * @property {'seated' | 'rowing' | 'writing'} [pose]
 * @property {number} [walks] blocks a second, the way they face
 * @property {string} [holds] an item in the hand
 * @property {string} [does] a gesture or a clip, begun at 0
 *
 * @typedef {object} Scene
 * @property {readonly Figure[]} who
 * @property {number} zoom
 * @property {number} [yaw]
 * @property {number} [pitch] 16 without
 * @property {number} [up] the middle of the picture is so high over the grass (blocks)
 * @property {string} [hour]
 * @property {number} [month]
 * @property {string} [weather]
 * @property {number} [before] seconds they stand there first
 * @property {readonly number[]} [moments] seconds after what they do began; a picture of each: `<scene>-1`…
 * @property {boolean} [follows] the camera goes with the first of them
 */

/** @param {readonly string[]} ids @param {number} step @param {Partial<Figure>} [more] @returns {Figure[]} */
const row = (ids, step, more = {}) => ids.map((id, i) => ({ id, at: [(i - (ids.length - 1) / 2) * step, 0], ...more }))
/** Rows one behind another, the last nearest. @param {readonly (readonly string[])[]} rows @param {number} step @param {number} deep @param {Partial<Figure>} [more] */
const rows = (rows, step, deep, more = {}) =>
  rows.flatMap((ids, k) => row(ids, step, more).map((f) => ({ ...f, at: /** @type {const} */ ([f.at[0], (k - (rows.length - 1) / 2) * deep]) })))

const HEROES = ['player:boy', 'player:professor', 'player:maggie', 'player:sailor', 'player:curly']
const STORY = ['onboarding:kapa', 'onboarding:osya', 'shop:tosha', 'player:curly']
const MODELS = ['bublik', 'iriska', 'kolyuchka', 'zefirka', 'gvozdik', 'klever', 'klyaksa', 'pugovka', 'kuvshinka', 'khlyastik', 'ryabinka', 'ponchik'].map(
  (id) => `villagers:${id}`,
)
const KEEPERS = [
  'events:bruno',
  'events:pip',
  'events:myata',
  'events:plyos',
  'events:koritsa',
  'workshops:iya',
  'workshops:runa',
  'workshops:lukyan',
  'museum:mira',
]
const NEW = ['pryg', 'kryak', 'murka', 'kudryashka', 'syrok', 'plombir', 'shishka', 'pyatnyshko', 'pirozhok', 'ugu', 'tuchka'].map((id) => `villager:${id}`)
const EVERYBODY = [
  MODELS,
  [...KEEPERS, ...HEROES.slice(0, 3)],
  [...HEROES.slice(3), ...STORY.slice(0, 3), 'villager:kudryashka', 'villager:shishka', 'villager:pirozhok'],
]

/** A hero with a thing on. @param {string} id @param {Record<string, string>} wear @param {object} [model] */
const with_ = (id, wear, model = {}) => ({ id, model: { wear, ...model } })
const CAPE = { back: 'worn:cape' }
const SATCHEL = { bag: 'worn:satchel' }
const BACKPACK = { bag: 'worn:backpack' }
/** The things that came with the atelier, by who has them on. */
const THINGS = [
  { hat: 'worn:straw_hat', ...CAPE },
  { hat: 'worn:wreath', ears: 'worn:earrings', ...SATCHEL },
  { hat: 'worn:headphones', glasses: 'worn:star_glasses' },
  { hat: 'worn:ears_headband', glasses: 'worn:dark_glasses' },
]
const dressed = ['player:boy', 'villagers:gvozdik', 'villagers:zefirka'].flatMap((id, k) =>
  THINGS.filter((t) => k === 0 || t.hat !== 'worn:ears_headband').map((wear, i, all) => ({
    ...with_(id, wear),
    at: /** @type {const} */ ([(i - (all.length - 1) / 2) * 1.35, (k - 1) * 1.7]),
  })),
)

/** At both ends of the sliders, with something on the face, and with another's head. */
const TALL = { build: { height: 1.12, girth: 1.12 }, marks: [{ id: 'core:heart', side: 'both' }] }
const SHORT = { build: { height: 0.88, girth: 0.9 }, marks: [{ id: 'core:freckles' }] }
const MIXED = [
  { id: 'player:boy', model: { head: 'player:curly' } },
  { id: 'player:sailor', model: { head: 'player:professor', ...TALL } },
  { id: 'player:curly', model: { head: 'player:boy', ...SHORT } },
  { id: 'villagers:iriska', model: { head: 'villagers:bublik' } },
  { id: 'villagers:zefirka', model: { head: 'villagers:gvozdik' } },
]

/** @param {readonly Partial<Figure>[]} who @param {number} step @param {Partial<Figure>} [more] @returns {Figure[]} */
const line = (who, step, more = {}) => who.map((f, i) => ({ id: '', at: [(i - (who.length - 1) / 2) * step, 0], ...f, ...more }))

/** On benches: a backpack, a satchel and capes. */
const SEATED = line(
  [
    with_('player:boy', BACKPACK),
    with_('player:curly', SATCHEL),
    with_('player:maggie', CAPE),
    { id: 'villager:tuchka' },
    { id: 'villager:shishka' },
    { id: 'villager:pryg' },
  ],
  1.4,
  { seat: 'decor:bench', pose: 'seated' },
)

/** @type {Record<string, Scene>} */
export const SCENES = {
  // who was not in a picture of the game yet, from both sides
  'act-story': { who: row(STORY, 1.25), zoom: 7.5 },
  'act-story-back': { who: row(STORY, 1.25, { turn: 180 }), zoom: 7.5 },
  'act-story-against-sun': { who: row(STORY, 1.25), zoom: 7.5, hour: '16:45', yaw: 339 },
  'act-models': { who: rows([MODELS.slice(0, 6), MODELS.slice(6)], 1.3, 2.2), zoom: 5.4 },
  'act-models-back': { who: rows([MODELS.slice(0, 6), MODELS.slice(6)], 1.3, 2.2, { turn: 180 }), zoom: 5.4 },
  'act-neighbours': { who: rows([NEW.slice(0, 6), NEW.slice(6)], 1.3, 2.2), zoom: 5.4 },
  'act-neighbours-back': { who: rows([NEW.slice(0, 6), NEW.slice(6)], 1.3, 2.2, { turn: 180 }), zoom: 5.4 },
  // everybody claps: the hands meet before the coat, and come apart
  'act-claps': { who: rows(EVERYBODY, 1.25, 2.2, { does: 'clap' }), zoom: 3.4, moments: [0.3, 0.6, 0.9] },
  // a gesture made on the way, side by side with one who only walks: the legs go on, and how the arms do is seen
  'act-on-the-way': {
    who: [
      { id: 'villagers:bublik', at: [0, -2], turn: 30, walks: 2.2, does: 'nod' },
      { id: 'villagers:bublik', at: [-1.4, -2], turn: 30, walks: 2.2 },
      { id: 'villager:murka', at: [1.3, -2], turn: 30, walks: 2.2, does: 'wave' },
      { id: 'villagers:zefirka', at: [2.5, -2], turn: 30, walks: 2.2, does: 'clap' },
    ],
    zoom: 5.4,
    before: 0.8,
    moments: [0.15, 0.3, 0.45, 0.6, 0.8],
    follows: true,
  },
  // the ferrywoman on foot: on the island she is mostly seen in her boat
  'act-osya-walks': {
    who: [{ id: 'onboarding:osya', at: [-1.5, -1], turn: 50, walks: 2.2 }],
    zoom: 10,
    before: 0.8,
    moments: [0, 0.15, 0.3, 0.45],
    follows: true,
  },
  // one step, seen level with the boots: the shade goes with the foot that is up
  'act-step': {
    who: [{ id: 'player:boy', at: [-2.5, 0], turn: 90, walks: 2.4 }],
    zoom: 17,
    pitch: 10,
    up: 0.55,
    before: 0.8,
    moments: [0, 0.12, 0.24, 0.36],
    follows: true,
  },
  // hands before the face, not in it, in the weather they are for
  'act-warm': {
    who: row(['villagers:bublik', 'events:pip', 'events:bruno', 'workshops:runa', 'player:boy'], 1.3, { does: 'warm' }),
    zoom: 7,
    month: 1,
    weather: 'snow',
    moments: [0.5, 1, 1.6],
  },
  'act-wipe': {
    who: row(['villagers:bublik', 'events:pip', 'events:bruno', 'workshops:runa', 'player:boy'], 1.3, { does: 'wipe' }),
    zoom: 7,
    weather: 'rain',
    moments: [0.4, 0.8, 1.2],
  },
  // fur, scarves and ears in no wind, a breeze and a storm
  ...Object.fromEntries(
    ['clear', 'windy', 'storm'].map((weather) => [
      `act-wind-${weather}`,
      {
        who: line([{ id: 'events:bruno' }, { id: 'workshops:runa' }, with_('villagers:iriska', { ...CAPE })], 1.3),
        zoom: 11,
        up: 0.85,
        weather,
        before: 9,
        moments: [0, 0.4, 0.8],
      },
    ]),
  ),
  'act-deep-snow': {
    who: row(['player:boy', 'villagers:bublik', 'events:pip', 'events:bruno'], 1.25),
    zoom: 9,
    up: 0.5,
    month: 1,
    weather: 'snowfall',
    before: 6,
  },
  // seated: what is on the back, how long the legs are
  'act-seated': { who: SEATED, zoom: 6 },
  'act-seated-back': { who: SEATED.map((f) => ({ ...f, turn: 155 })), zoom: 6 },
  'act-seated-build': {
    who: line([{ id: 'player:sailor', model: TALL }, { id: 'player:curly', model: SHORT }, ...MIXED.slice(0, 2), { id: 'events:pip' }], 1.4, {
      seat: 'decor:chair',
      pose: 'seated',
    }),
    zoom: 6.6,
  },
  // the things of the atelier, on a person, a bear and a rabbit
  'act-things': { who: dressed, zoom: 5.2 },
  'act-things-back': { who: dressed.map((f) => ({ ...f, turn: 180 })), zoom: 5.2 },
  // work with a cape and with a bag on
  ...Object.fromEntries(
    [
      ['chop', 'core:axe'],
      ['dig', 'core:shovel'],
      ['water', 'core:watering_can'],
    ].map(([does, holds]) => [
      `act-${does}`,
      {
        who: line([with_('player:boy', CAPE), with_('player:curly', SATCHEL), with_('villagers:gvozdik', CAPE)], 1.7, { does, holds, turn: 40 }),
        zoom: 7.5,
        moments: [0.12, 0.25, 0.4],
      },
    ]),
  ),
  'act-rowing': {
    who: line([with_('player:boy', CAPE), with_('player:curly', SATCHEL), with_('villagers:gvozdik', CAPE)], 1.7, {
      pose: 'rowing',
      seat: 'decor:bench',
      turn: 40,
    }),
    zoom: 7.5,
    moments: [0.4, 1, 1.6],
  },
  // a neighbour's can over a dry flower
  'act-watering': {
    who: [{ id: 'villager:pugovka', at: [-0.5, 0], turn: 90, holds: 'core:watering_can', does: 'water' }],
    zoom: 11,
    moments: [0.12, 0.25, 0.4, 0.7],
  },
  // one head on another's body: the seam, from behind too, and on the way
  'act-mixed': { who: line(MIXED, 1.35), zoom: 7 },
  'act-mixed-back': { who: line(MIXED, 1.35, { turn: 180 }), zoom: 7 },
  'act-mixed-walk': { who: line(MIXED, 1.35, { turn: 150, walks: 2.2 }), zoom: 7, before: 0.6, moments: [0, 0.2], follows: true },
}

/** So long to settle, if a scene does not say it (seconds). */
export const BEFORE = 1.2

/** The names of its pictures (`ends`: said one by one). @param {string} name @param {{ moments?: readonly number[], ends?: readonly string[] }} scene */
export const picturesOf = (name, { moments, ends }) => (ends ?? moments?.map((_, i) => String(i + 1)))?.map((end) => `${name}-${end}`) ?? [name]
