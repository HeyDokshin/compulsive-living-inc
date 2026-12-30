/** How many things an island has at so many per 1000 of the cells one can stand on (`api.placement.land`): a bigger island has more, as thick on the ground. */
export const onLand = (land: number, density: number): number => Math.round((land / 1000) * density)

/** What is known of an island's places (`terrain:zones`). */
interface Places {
  zoneAt(x: number, z: number): string | null
  landmarks(): ReadonlyArray<unknown>
}
/** Is a cell out on a rock in the sea, where nobody comes? (An island from before its places were known has none.) */
export const outAtSea = (places: Places | null | undefined): ((x: number, z: number) => boolean) =>
  places?.landmarks().length ? (x, z) => !places.zoneAt(x, z) : () => false
