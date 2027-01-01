/** Who stands in the `cast-*` scenes of tools/shots.mjs, and in what light: the characters with a trade, always between two neighbours. */

/** The measure of the others: one stands at each end of every row. @type {readonly [string, string]} */
export const NEIGHBOURS = ['villagers:bublik', 'villagers:pugovka']

/** From the middle of one to the middle of the next (blocks): the widest of them, antlers and all, clear each other. */
export const STEP = 1.15

/** The guests of the festivals, and those who keep a room. */
const GUESTS = ['events:bruno', 'events:pip', 'events:myata', 'events:plyos', 'events:koritsa']
const MENTORS = ['workshops:iya', 'workshops:runa', 'workshops:lukyan', 'museum:mira']

/**
 * `yaw`: the side the camera looks from; the row stands across it and faces it (`turn`: turned from it by so many degrees).
 * The sun is at 105° at dawn, 135° at noon, 165° at dusk (`light.sunAzimuth`, `sunSweep`). `lamp`: a street lamp beside the row.
 */
const LIGHTS = {
  '': { hour: '09:00', month: 6, yaw: 60 },
  back: { hour: '09:00', month: 6, yaw: 60, turn: 180 },
  lamp: { hour: '22:00', month: 6, yaw: 45, lamp: true },
  'against-sun': { hour: '16:45', month: 6, yaw: 339 },
  rain: { hour: '13:00', month: 6, yaw: 45, weather: 'rain' },
  snow: { hour: '13:00', month: 1, yaw: 45, weather: 'snow' },
}
/** `cast-guests` and `cast-mentors` by day, and each in every other light: `cast-guests-rain`. */
export const ROWS = Object.fromEntries(
  Object.entries({ guests: GUESTS, mentors: MENTORS }).flatMap(([who, cast]) =>
    Object.entries(LIGHTS).map(([light, how]) => [['cast', who, light].filter(Boolean).join('-'), { cast, ...how }]),
  ),
)

/** So far from its middle the longest row reaches, lamp and elbows included (cells): as much open lawn is looked for. */
export const ROW_REACH = Math.ceil(Math.max(...Object.values(ROWS).map((r) => ((r.cast.length + 1) / 2 + ('lamp' in r ? 1 : 0)) * STEP)) + 0.7)

/**
 * The row for a build that has the character models `known` (ids). Whoever it has none for is not in it, but named in `missing`.
 * @param {readonly string[]} cast
 * @param {ReadonlySet<string>} known
 */
export function castRow(cast, known) {
  const row = [NEIGHBOURS[0], ...cast, NEIGHBOURS[1]]
  return { figures: row.filter((id) => known.has(id)), missing: row.filter((id) => !known.has(id)) }
}
