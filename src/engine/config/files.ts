import JSON5 from 'json5'
import { createLogger } from '../util/log'
import { isPlainObject, type PlainObject } from '../util/objects'

const log = createLogger('config')

/** `config/<id>.json5` files as values by config id. A file that does not read is reported and left out. */
export function parseConfigFiles(files: Record<string, string>): Map<string, PlainObject> {
  const out = new Map<string, PlainObject>()
  for (const [path, raw] of Object.entries(files)) {
    const id = /config\/([a-z0-9_-]+)\.json5$/.exec(path)?.[1]
    if (!id) continue
    try {
      const data: unknown = JSON5.parse(raw)
      out.set(id, isPlainObject(data) ? data : {})
    } catch (e) {
      log.error(`${path}:`, e)
    }
  }
  return out
}
