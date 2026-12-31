/** The names of the pictures `tools/shots.mjs` takes, as far as its source tells: a slip in `--only` is said at once, not passed over. */

const literal = (/** @type {string} */ s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Those of `only` that no name in the source can be: names are written there whole ('coast') or with a part filled in
 * (`windows-${i}-night`). A word written there for something else passes: what nobody asked for is told when all is done.
 * @param {Iterable<string>} only @param {string} source
 */
export function unknownNames(only, source) {
  /** @type {RegExp[]} */
  const forms = []
  for (const [, plain, filled] of source.matchAll(/'([\w-]+)'|`((?:[\w-]|\$\{[^{}`]*\})+)`/g)) {
    const parts = (plain ?? filled ?? '').split(/\$\{[^{}`]*\}/)
    if (/[a-z]{3}/.test(parts.join(' '))) forms.push(new RegExp(`^${parts.map(literal).join('[\\w-]+')}$`))
  }
  return [...only].filter((name) => !forms.some((form) => form.test(name)))
}
