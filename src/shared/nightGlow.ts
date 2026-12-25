/** Middle of the day; hours from it to where the glow begins; hours from there to its full strength. */
const MIDDAY = 12.5
const LIGHT = 5.5
const DUSK = 1.5

/** How much small lights of the night show at an hour (fireflies, the glow of lamps): 0 by day, 1 at night. */
export const nightGlow = (hour: number): number => Math.min(1, Math.max(0, (Math.abs(hour - MIDDAY) - LIGHT) / DUSK))
