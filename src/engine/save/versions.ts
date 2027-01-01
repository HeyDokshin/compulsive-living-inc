/**
 * Saved data moves up a version at a time: `migrations[n]` turns data of version n into data of version n + 1.
 * The same rule for a plugin's own save and for a component of an entity, whose step is given all of the entity's
 * components too (`beside`). Pure.
 */
export type Migrations = Record<number, (data: unknown, beside?: Readonly<Record<string, unknown>>) => unknown>

/** Every version below `version` must have its step: said when the saver or the component is declared, not when an old save turns up. */
export function checkMigrations(what: string, version: number, migrations: Migrations | undefined): void {
  if (!Number.isInteger(version) || version < 1) throw new Error(`${what}: version must be a whole number from 1, got ${version}`)
  const missing: number[] = []
  for (let v = 1; v < version; v++) if (typeof migrations?.[v] !== 'function') missing.push(v)
  if (missing.length)
    throw new Error(
      `${what} is version ${version} but has no migration from ${missing.join(', ')}: migrations: { ${missing.map((v) => `${v}: (data) => …`).join(', ')} }`,
    )
}

/** Data written as version `from`, brought up to `version`. Throws when it is newer than the code that reads it. */
export function migrateData(
  what: string,
  data: unknown,
  from: number,
  version: number,
  migrations: Migrations | undefined,
  beside?: Readonly<Record<string, unknown>>,
): unknown {
  if (from > version) throw new Error(`${what} was saved by a newer version (${from}) than this one reads (${version})`)
  let d = data
  for (let v = from; v < version; v++) {
    const step = migrations?.[v]
    if (!step) throw new Error(`${what}: no migration from version ${v}`)
    d = step(d, beside)
  }
  return d
}
