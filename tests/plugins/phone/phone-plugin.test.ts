/**
 * The phone as a plugin: its key takes it out and puts it away, not over another window; the HUD shows its
 * quiet parts while it is out; the apps of content/phone pass the plugin's own schema.
 */
import { describe, expect, it } from 'vitest'
import phone from '../../../src/plugins/phone'
import { repoJson5 } from '../../helpers/content'
import { fakeGame } from '../../helpers/fakeApi'

const APPS = repoJson5<Array<{ id: string; screen?: string; color?: string }>>('content/phone/phone.apps.json5')

function withPhone() {
  const g = fakeGame()
  const handlers: Array<() => void> = []
  const ui = {
    modalOpen: { value: false },
    openId: { value: null as string | null },
    peek: { value: false },
    notices: { value: [] },
    window: () => {},
    slot: () => {},
    open: (id: string) => {
      ui.openId.value = id
      ui.modalOpen.value = true
      g.events.emit('ui:opened', { id } as never)
    },
    close: () => {
      const id = ui.openId.value
      ui.openId.value = null
      ui.modalOpen.value = false
      g.events.emit('ui:closed', { id } as never)
    },
  }
  Object.assign(g.api, {
    ui,
    input: { action: () => 'phone:open', on: (_k: string, fn: () => void) => void handlers.push(fn), keyLabel: () => 'Q' },
  })
  g.load(phone)
  const press = () => handlers.forEach((h) => h())
  return { ...g, ui, press }
}

describe('phone plugin', () => {
  it('Q takes the phone out and puts it away; the HUD peeks while it is out', () => {
    const g = withPhone()
    g.press()
    expect(g.ui.openId.value).toBe('phone:phone')
    expect(g.ui.peek.value).toBe(true)
    g.press()
    expect(g.ui.openId.value).toBe(null)
    expect(g.ui.peek.value).toBe(false)
  })

  it('does not come out over another window', () => {
    const g = withPhone()
    g.ui.open('items:pockets')
    g.press()
    expect(g.ui.openId.value).toBe('items:pockets')
    expect(g.ui.peek.value).toBe(false)
  })

  it('takes the apps of its content, with defaults, and refuses a screen it doesn’t have', () => {
    const g = withPhone()
    const apps = g.registry('phone:apps')
    for (const a of APPS) apps.register(a as never, 'test')
    expect(apps.all().length).toBe(APPS.length)
    // an app of the content keeps what the content says of it
    const milestones = APPS.find((a) => a.id === 'phone:milestones')!
    expect(milestones.color).toMatch(/^#/)
    expect(apps.get('phone:milestones')).toMatchObject({ window: 'quests:milestones', color: milestones.color })
    expect(apps.register({ id: 'test:app', name: 'App', icon: '★', window: 'test:window' } as never, 'test')).toMatchObject({ color: '#e8e2d6', order: 100 })
    expect(() => apps.register({ id: 'test:bad', name: 'Bad', icon: '?', screen: 'nowhere' } as never, 'test')).toThrow('invalid entry "test:bad"')
  })
})
