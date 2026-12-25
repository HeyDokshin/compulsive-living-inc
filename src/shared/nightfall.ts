/**
 * How dark it is for things that glow (lanterns, fires, glowing bugs): 0 while the sun is up, 1 from an hour and a
 * half after it is down. `sunHour` is the hour of light (`api.time.sunHour`: the sun up at 6, down at 18), so they
 * all follow the sunrise and sunset the weather gives, never the clock.
 */
export const nightfall = (sunHour: number): number => Math.min(1, Math.max(0, (Math.abs(sunHour - 12.5) - 5.5) / 1.5))
