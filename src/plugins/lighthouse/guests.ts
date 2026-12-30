/**
 * Calling the neighbours to the night of the lighthouse (a quest with `track: 'invite'`): one more thing to say in a talk
 * with them. Each answers in their own words and brings a thing of their own (content/lighthouse/lighthouse.guests.json5;
 * a neighbour who isn't there, a mod's, has a word for anybody). Close friends who have moved away write a letter instead.
 *
 * An island may have fewer neighbours than the quest asks for: then it is enough that all of them are called.
 */
import { t, z, type PluginApi, type RegistryEntry } from '@sdk'
import type { Guests } from './defs'
import { sayOne } from './sayOne'

export interface GuestDef extends RegistryEntry {
  villager: string
  /** Text keys: what they bring (as in “I send …”), and their answer. */
  brings: string
  say: string
  /** What they say to Efim on that night, giving it to him, and what he answers, if it is something of his own. */
  gives?: string
  thanks?: string
  /** They have a word with Efim before the others: what they keep is his. */
  first?: boolean
}

declare module '@sdk' {
  interface Registries {
    'lighthouse:guests': GuestDef
  }
}

/** Friends who left don't all write in the same words. */
const LETTERS = ['lh.g.letter.1', 'lh.g.letter.2', 'lh.g.letter.3']

interface Deps {
  /** Hearts from which a neighbour counts as a close friend. */
  hearts(): number
  guests(): Readonly<Guests>
  put(id: string, how: Guests[string]): void
  /** Is it time to call them: the quest is the one to do now, or done (the others may still be asked)? */
  calling(): boolean
  /** The night has been. */
  been(): boolean
  /** Look whether the quest is met now. */
  settle(): void
}

export function loadGuests(raw: unknown): Guests {
  const out: Guests = {}
  for (const [id, how] of Object.entries((raw ?? {}) as object)) if (how === 'comes' || how === 'writes') out[id] = how
  return out
}

export function setupGuests(api: PluginApi, d: Deps) {
  const defs = api.createRegistry<GuestDef>(
    'lighthouse:guests',
    z.looseObject({
      id: z.string(),
      villager: z.string(),
      brings: z.string(),
      say: z.string(),
      gives: z.string().optional(),
      thanks: z.string().optional(),
      first: z.boolean().optional(),
    }),
  )
  const bond = () => api.services.find('villagers:bond')
  const guestOf = (id: string) => defs.all().find((g) => g.villager === id)

  /** Their answer, as a scene of one line in their own voice. */
  const answer = async (id: string) => {
    const b = bond()
    const name = b?.def(id)?.name
    if (!b || !name) return
    b.hold(id, true)
    try {
      await sayOne(api, `lighthouse:guest_${id.replace(':', '_')}`, { name, ...b.voice(id) }, guestOf(id)?.say ?? 'lh.g.any', b.body(id))
    } finally {
      b.hold(id, false)
    }
  }
  const invite = (id: string) => {
    if (d.guests()[id] === 'comes') return
    api.ui.close()
    void answer(id)
    d.put(id, 'comes')
    d.settle()
  }
  // (one who wrote from afar and has come back since is called like the rest)
  api.hooks.tap('villagers:choices', (list, { id }) =>
    d.calling() && d.guests()[id] !== 'comes' ? [...list, [`🗼 ${t('lh.invite')}`, () => invite(id)]] : list,
  )
  // those who come speak of it now and then, before it and after (content/lighthouse/villagers.lines.json5)
  api.hooks.tap('villagers:flags', (flags, { id }) => (d.guests()[id] === 'comes' ? [...flags, d.been() ? 'lighthouse:was' : 'lighthouse:comes'] : flags))
  // …and do not move away before it
  api.hooks.tap('villagers:mayLeave', (may, { id }) => may && (d.been() || d.guests()[id] !== 'comes'))

  /** Close friends who live elsewhere now, and have not written yet, do. */
  const write = () => {
    const mail = api.services.find('mail:box')
    const b = bond()
    if (!mail || !b) return
    for (const { id, hearts } of b.away()) {
      const name = b.def(id)?.name
      if (!name || hearts < d.hearts() || d.guests()[id]) continue
      const nth = Object.values(d.guests()).filter((how) => how === 'writes').length
      const brings = t(guestOf(id)?.brings ?? 'lh.g.any.brings')
      mail.send({ from: name, fromId: id, text: t(LETTERS[nth % LETTERS.length]!, { player: api.session.player || t('друг'), brings }) })
      d.put(id, 'writes')
    }
  }
  return {
    /** How many of the `goal` asked for are called: all of it, too, when nobody is left to call. */
    called(goal: number): number {
      write()
      const here = bond()?.ids() ?? []
      const come = here.filter((id) => d.guests()[id] === 'comes').length
      return come === here.length ? goal : come
    },
  }
}
