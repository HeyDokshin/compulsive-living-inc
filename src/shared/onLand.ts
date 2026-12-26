/** How many things an island has at so many per 1000 of the cells one can stand on (`api.placement.land`): a bigger island has more, as thick on the ground. */
export const onLand = (land: number, density: number): number => Math.round((land / 1000) * density)
