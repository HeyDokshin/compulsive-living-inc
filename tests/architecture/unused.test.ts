/**
 * What nobody uses is not kept (`noUnusedLocals` cannot see it: an exported name or a line of text looks used):
 * - every name a file exports is used in that file or named by another one;
 * - every text key is asked for: by its own name in the code or the content, or by a template with its beginning;
 * - so is every model and material of the content (a material also by its tag).
 */
import { readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { ROOT, walk } from './sources'

const read = (dir: string, name: RegExp) => walk(resolve(ROOT, dir), name).map((path) => ({ path: relative(ROOT, path), text: readFileSync(path, 'utf8') }))
const src = read('src', /\.tsx?$/)
const code = [...src, ...['tests', 'tools', 'mods'].flatMap((dir) => read(dir, /\.(tsx?|m?js)$/))]

/** Code without its comments: a name in a sentence is not a use. */
const bare = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const words = new Map(code.map(({ path, text }) => [path, bare(text).match(/[\w$]+/g) ?? []]))
const count = (path: string, word: string) => words.get(path)!.filter((w) => w === word).length

describe('exported names', () => {
  const DECLARED = /^export (?:declare |async |abstract )*(?:const|let|function\*?|class|type|interface|enum) ([\w$]+)/gm
  const exported = src.flatMap(({ path, text }) => [...text.matchAll(DECLARED)].map((m) => ({ path, name: m[1]! })))
  /** Files by the names in them, so that each name is looked up once. */
  const holders = new Map<string, Set<string>>()
  for (const [path, list] of words) for (const w of list) holders.set(w, (holders.get(w) ?? new Set()).add(path))
  const texts = new Map(code.map(({ path, text }) => [path, text]))
  /** Has the file a thing of its own by this name (not the one exported elsewhere; `type Name,` is a line of an import)? */
  const hasOwn = (path: string, name: string) =>
    new RegExp(`^\\s*(?:export )?(?:const|let|function|class|type|interface|enum) ${name.replaceAll('$', '\\$')}\\b(?!,)`, 'm').test(texts.get(path)!)

  it('found them', () => {
    expect(exported.length).toBeGreaterThan(500)
  })

  it('each is used somewhere', () => {
    const unused = exported
      .filter(({ path, name }) => count(path, name) === 1 && ![...holders.get(name)!].some((other) => other !== path && !hasOwn(other, name)))
      .map(({ path, name }) => `${name} (${path})`)
    expect(unused).toEqual([])
  })
})

describe('text keys', () => {
  /** Named by the thing itself: `farm.c.carrot` is the name of the crop `farm:carrot` that has none of its own. */
  const BUILT = [/^farm\.c\./]
  const ENTRY = /^\s*(['"])([\w-]+(?:[.:][\w-]+)+)\1\s*:\s*['"]/gm
  const keys = new Map<string, string>()
  for (const { path, text } of src)
    if (text.includes('registerStrings(') || path === 'src/engine/i18n/i18n.ts') for (const m of text.matchAll(ENTRY)) keys.set(m[2]!, path)
  // (the entries of the dictionaries are not uses)
  const asking = [...src, ...read('content', /\.json5$/), ...read('mods', /\.(m?js|json5)$/)].map(({ text }) => text.replace(ENTRY, '')).join('\n')
  const literals = new Set([...asking.matchAll(/['"`]([\w.:-]+)['"`]/g)].map((m) => m[1]!))
  const beginnings = [...new Set([...asking.matchAll(/`([\w-]+[.:][\w.:-]*)\$\{/g)].map((m) => m[1]!))]

  it('found them', () => {
    expect(keys.size).toBeGreaterThan(500)
    expect(literals.has('menu.continue')).toBe(true)
  })

  /** `tn('ec.wallet', n)` asks for `ec.wallet.one`, `.few` and so on. */
  const plural = (k: string) => literals.has(k.replace(/\.(one|few|many|other)$/, ''))

  it('each is asked for', () => {
    const unused = [...keys].filter(([k]) => !literals.has(k) && !plural(k) && !beginnings.some((b) => k.startsWith(b)) && !BUILT.some((re) => re.test(k)))
    expect(unused.map(([k, path]) => `${k} (${path})`)).toEqual([])
  })
})

describe('models and materials', () => {
  type Entry = { id: string; tags?: string[] }
  const content = read('content', /\.json5$/)
  const all = [...src, ...content, ...read('mods', /\.(m?js|json5)$/)].map(({ text }) => text).join('\n')
  const named = new Map<string, number>()
  for (const [, id] of all.matchAll(/['"`](#?[\w-]+:[\w./-]+)['"`]/g)) named.set(id!, (named.get(id!) ?? 0) + 1)
  const beginnings = [...new Set([...all.matchAll(/`([\w-]+:[\w./-]*)\$\{/g)].map((m) => m[1]!))]

  /** Pieces of people put together on the rig, which nobody is any more: they go with the rest of the voxel cast. */
  const leaving = [
    ...['onboarding:head_otter', 'onboarding:head_capybara', 'core:chibi_head_spiky', 'core:chibi_head_fringe'],
    ...['turtleneck', 'vest', 'striped', 'knit'].map((top) => `wardrobe:top_${top}`),
    ...['coat', 'cardigan', 'open_cardigan', 'apron', 'raincoat', 'overalls'].map((outer) => `wardrobe:outer_${outer}`),
    ...['wardrobe:arm_coat', 'wardrobe:shoes_boots', 'wardrobe:shoes_oxford', 'wardrobe:shoes_wellies', 'wardrobe:shoes_ugg', 'workshops:gilet'],
  ]

  it.each(['models', 'materials'])('each of the %s is used', (registry) => {
    const entries = content
      .filter(({ path }) => path.endsWith(`/${registry}.json5`))
      .flatMap(({ text }) => {
        const pack = JSON5.parse(text) as Entry[] | { entries: Entry[] }
        return Array.isArray(pack) ? pack : pack.entries
      })
    expect(entries.length).toBeGreaterThan(20)
    // (once: where it is defined)
    const unused = entries.filter(
      ({ id, tags = [] }) => (named.get(id) ?? 0) < 2 && !tags.some((tag) => named.has(`#${tag}`)) && !beginnings.some((b) => id.startsWith(b)),
    )
    expect(unused.map((e) => e.id)).toEqual(registry === 'models' ? leaving : [])
  })
})
