/** Names said one after another: «a», «a and b», «a, b and c» (`and`: the word before the last, in the player's language). */
export const listOf = (names: readonly string[], and: string): string =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} ${and} ${names.at(-1)}`
