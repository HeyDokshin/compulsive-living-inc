/** Letters to the player. */

/** A text that may begin with a name or a word put in: with a capital. */
export const capital = (s: string): string => s.slice(0, 1).toUpperCase() + s.slice(1)
