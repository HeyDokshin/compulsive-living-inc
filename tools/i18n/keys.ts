/**
 * Interface texts in the code: every `t('…')` with a plain string (Russian, the key). Used by the
 * test that keeps the English table complete (it lists what is missing).
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import JSON5 from 'json5'

const CALL = /\b(?:t|tr)\(\s*(['"`])((?:\\.|(?!\1).)*?)\1/g

/** Keys of `t('…')` calls in .ts/.tsx files under `dir` (template strings with ${…} are skipped). */
export function interfaceKeys(dir: string): Set<string> {
  const out = new Set<string>()
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name)
      if (statSync(p).isDirectory()) walk(p)
      else if (/\.tsx?$/.test(name)) {
        for (const m of readFileSync(p, 'utf8').matchAll(CALL)) {
          const key = m[2]!.replace(/\\(['"`\\])/g, '$1')
          if (m[1] === '`' && key.includes('${')) continue
          if (/[А-Яа-яЁё]/.test(key)) out.add(key)
        }
      }
    }
  }
  walk(dir)
  return out
}

const RUSSIAN = /[А-Яа-яЁё]/

/**
 * Content texts still in Russian under `locale`: for every entry of `content/<pack>/<registry>.json5`,
 * each Russian string (anywhere in it, but variant names — those are interface texts) needs a
 * replacement in `content/<pack>/lang/<locale>/<registry>.json5`. Lists `pack/file id.path = text`.
 */
export function untranslatedContent(root: string, locale: string): string[] {
  const out: string[] = []
  const walk = (orig: unknown, tr: unknown, where: string) => {
    if (typeof orig === 'string') {
      if (RUSSIAN.test(orig) && (tr === undefined || RUSSIAN.test(JSON.stringify(tr)))) out.push(`${where} = ${orig.slice(0, 60)}`)
    } else if (Array.isArray(orig)) {
      // a translated array replaces the whole of it
      if (tr === undefined) orig.forEach((x, i) => walk(x, undefined, `${where}[${i}]`))
    } else if (orig && typeof orig === 'object') {
      for (const [k, v] of Object.entries(orig)) if (k !== 'id' && k !== 'variants') walk(v, (tr as Record<string, unknown> | undefined)?.[k], `${where}.${k}`)
    }
  }
  for (const pack of readdirSync(root)) {
    if (!statSync(join(root, pack)).isDirectory()) continue
    for (const f of readdirSync(join(root, pack))) {
      if (!f.endsWith('.json5')) continue
      const data = JSON5.parse(readFileSync(join(root, pack, f), 'utf8')) as unknown
      const entries = (Array.isArray(data) ? data : ((data as { entries?: unknown[] }).entries ?? [])) as Array<{ id?: string }>
      const trPath = join(root, pack, 'lang', locale, f)
      const trData = (existsSync(trPath) ? JSON5.parse(readFileSync(trPath, 'utf8')) : {}) as Record<string, unknown>
      const tr = (trData.patch ?? trData) as Record<string, unknown>
      for (const e of entries) walk(e, e.id ? tr[e.id] : undefined, `${pack}/${f} ${e.id}`)
    }
  }
  return out
}
