/** A plugin's saver as tests take it from `api.save.register`, and old data brought up to its version the way the game does. */
import { migrateData, type Migrations } from '../../src/engine/save/versions'

export type Saver = { version: number; save(): unknown; load(d: unknown): void; migrations?: Migrations }

/** Data of version `from` (the first, unless said) as the saver reads it now: through every step in turn. */
export function upgrade<T = unknown>(saver: { version: number; migrations?: Migrations }, data: unknown, from = 1): T {
  return migrateData('test', data, from, saver.version, saver.migrations) as T
}
