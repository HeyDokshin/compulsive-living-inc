/** Who stands in the `cast-*` scenes of tools/shots.mjs, and in what light: the characters with a trade, always between two neighbours. */

/** The measure of the others: one stands at each end of every row. @type {readonly [string, string]} */
export const NEIGHBOURS = ['villagers:bublik', 'villagers:pugovka']

/** From the middle of one to the middle of the next (blocks): the widest of them, antlers and all, clear each other. */
export const STEP = 1.15

/** Guests who come made of voxels where a build has no skinned body for them: what the new one is compared with. */
const VOXEL_BEFORE = new Set(['events:bruno'])

/**
 * `yaw`: the side the camera looks from; the row stands across it and faces it. The sun is at 105° at dawn, 135° at
 * noon, 165° at dusk (`light.sunAzimuth`, `sunSweep`). `lamp`: a street lamp beside the row.
 */
export const ROWS = {
  'cast-guests': { cast: ['events:bruno', 'events:pip', 'events:myata', 'events:plyos', 'events:koritsa'], hour: '09:00', month: 6, yaw: 60 },
  'cast-mentors': { cast: ['workshops:iya', 'workshops:runa', 'workshops:lukyan', 'museum:mira'], hour: '09:00', month: 6, yaw: 60 },
  'cast-lamp': { cast: ['events:bruno', 'events:koritsa', 'museum:mira'], hour: '22:00', month: 6, yaw: 45, lamp: true },
  'cast-against-sun': { cast: ['events:bruno', 'events:myata', 'workshops:runa'], hour: '16:45', month: 6, yaw: 339 },
  'cast-rain': { cast: ['events:bruno', 'events:plyos', 'workshops:iya'], hour: '13:00', month: 6, yaw: 45, weather: 'rain' },
  'cast-snow': { cast: ['events:bruno', 'events:pip', 'events:myata', 'workshops:runa'], hour: '13:00', month: 1, yaw: 45, weather: 'snow' },
}

/** So far from its middle the longest row reaches, lamp and elbows included (cells): as much open lawn is looked for. */
export const ROW_REACH = Math.ceil(Math.max(...Object.values(ROWS).map((r) => ((r.cast.length + 1) / 2 + ('lamp' in r ? 1 : 0)) * STEP)) + 0.7)

/**
 * The row for a build where the models `skins` (ids) have a skinned body and `guests` are the guests of the fairs.
 * Whoever the build has no body for is not in it, but named in `missing`.
 * @param {readonly string[]} cast
 * @param {ReadonlySet<string>} skins
 * @param {readonly { id: string, head: string, parts?: Record<string, string>, colors: Record<string, string> }[]} guests
 */
export function castRow(cast, skins, guests) {
  /** @type {{ id: string, skin?: string, palette?: Record<string, string>, parts?: Record<string, string> }[]} */
  const figures = []
  /** @type {string[]} */
  const missing = []
  for (const id of [NEIGHBOURS[0], ...cast, NEIGHBOURS[1]]) {
    const guest = VOXEL_BEFORE.has(id) && guests.find((g) => g.id === id)
    if (skins.has(id)) figures.push({ id, skin: id })
    else if (guest) figures.push({ id, palette: guest.colors, parts: { ...guest.parts, head: guest.head } })
    else missing.push(id)
  }
  return { figures, missing }
}
