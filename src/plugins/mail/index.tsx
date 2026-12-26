/**
 * Mail: letters in the mailbox by the house. Neighbours (and anyone else — any plugin through the
 * `mail:box` service) write: thanks for a gift, news of a friendship, a chat, a goodbye; sometimes
 * with something tucked into the envelope. The box opens on its own window; letters are kept with
 * the island.
 */
import { registerStrings, definePlugin, t, signal, z, type ReadonlySignal } from '@sdk'
import { meantItem } from '@shared/lostItems'
import { pending, withLetter, type Letter } from './box'
import { Letters } from './letters'

registerStrings('en', {
  'Письмо от': 'Letter from',
  Письма: 'Letters',
  'Почтовый ящик': 'Mailbox',
  новых: 'new',
  новое: 'new',
  'В почтовом ящике письмо.': 'You have a letter.',
  'В почтовом ящике писем': 'Letters in your mailbox',
  'Писем пока нет. Соседи пишут тем, с кем дружат.': 'No letters yet. Neighbours write to their friends.',
  'Карманы полны.': 'Your pockets are full.',
  'Забрать из письма': 'Collect',
  Забрать: 'Collect',
  'В конверте': 'In the envelope',
  'Уже у вас': 'You have it already',
  Остановить: 'Stop',
  Прослушать: 'Listen',
})

export type { Letter } from './box'

export interface MailBox {
  /** Put a letter in the box (it's there now; the player hears about it). */
  send(letter: { from: string; fromId?: string; text: string; gift?: { item: string; count: number } }): void
  readonly letters: ReadonlySignal<readonly Letter[]>
  /** Letters still wanting attention (unread, or a gift left inside). */
  waiting(): number
}

declare module '@sdk' {
  interface Services {
    'mail:box': MailBox
  }
  interface GameEvents {
    'mail:received': { from: string }
  }
}

const Config = z.object({
  /** Letters kept once read and emptied (pending ones stay, up to twice as many). */
  keep: z.number().int().min(5).max(200).default(40).meta({ step: 1 }),
})

interface MailState {
  letters: Letter[]
  next: number
}

export default definePlugin({
  id: 'mail',
  version: '0.1.0',
  description: 'Почта: письма в почтовом ящике, подарки в конвертах',
  dependsOn: ['items'],
  optionalDependsOn: ['daily', 'villagers', 'voices'],

  setup(api) {
    const cfg = api.config.define(Config)
    const fresh = (): MailState => ({ letters: [], next: 1 })
    const state = signal<MailState>(fresh())
    const letters = signal<readonly Letter[]>([])
    const commit = (s: MailState) => {
      state.value = s
      letters.value = s.letters
    }
    api.save.register<MailState>({
      version: 2,
      save: () => state.value,
      load: (d) => commit({ ...fresh(), ...d }),
      // 1 → 2: presents sent under an id that never was are the things that were meant
      migrations: {
        1: (d) => {
          const old = d as MailState
          return { ...old, letters: old.letters?.map((l) => (l.gift ? { ...l, gift: { ...l.gift, item: meantItem(l.gift.item) } } : l)) ?? [] }
        },
      },
    })
    api.events.on('session:started', () => void (letters.value = state.value.letters))

    const box: MailBox = {
      send(l) {
        const s = state.value
        const letter: Letter = { id: s.next, from: l.from, text: l.text, day: api.time.dayIndex, read: false, taken: false }
        if (l.fromId) letter.fromId = l.fromId
        if (l.gift) letter.gift = { ...l.gift }
        commit({ letters: withLetter(s.letters, letter, cfg.keep), next: s.next + 1 })
        api.events.emit('mail:received', { from: l.from })
        api.ui.notify(`${t('Письмо от')}: ${t(l.from)}`, { icon: '✉️' })
      },
      letters,
      waiting: () => state.value.letters.filter(pending).length,
    }
    api.services.provide('mail:box', box)
    const update = (id: number, patch: Partial<Letter>) =>
      commit({ ...state.value, letters: state.value.letters.map((l) => (l.id === id ? { ...l, ...patch } : l)) })

    api.ui.window({
      id: 'mail:letters',
      get title() {
        return t('Письма')
      },
      // (an empty box is a line on a card; letters are read on a whole sheet)
      get sheet() {
        return letters.value.length ? 'full' : 'card'
      },
      component: () => <Letters api={api} letters={letters} update={update} />,
    })

    api.findRegistry('daily:sections')?.register({
      id: 'mail:today',
      order: 38,
      line: () => {
        const n = box.waiting()
        return n ? { icon: '✉️', text: n === 1 ? t('В почтовом ящике письмо.') : `${t('В почтовом ящике писем')}: ${n}.`, today: true } : null
      },
    })

    api.commands.register({
      name: 'mail',
      description: 'Почта: mail (список) · mail test (письмо себе) · mail open',
      usage: '[test | open]',
      run: ([what]) => {
        if (what === 'test') box.send({ from: 'Почтальон', text: 'Проверка связи! Почта работает.', gift: { item: 'core:apple', count: 2 } })
        if (what === 'open') api.ui.open('mail:letters')
        return (
          state.value.letters.map((l) => `${l.read ? ' ' : '•'} ${l.from}: ${l.text.slice(0, 50)}${l.gift && !l.taken ? ' 🎁' : ''}`).join('\n') || 'писем нет'
        )
      },
    })
  },
})
