/** The box of a scene: while a line types itself out the use key shows the whole of it, whichever line of the scene it is. */
import { signal } from '@preact/signals'
import { h, render } from 'preact'
import { expect, it, vi } from 'vitest'
import { Overlay, type Line } from '../../../src/plugins/scenes/overlay'
import type { PluginApi } from '../../../src/sdk'
import { openPage } from '../../helpers/page'

it('says that a line is being typed out for every line, not only the first', async () => {
  vi.useFakeTimers()
  const page = openPage()
  const api = {
    ui: { modalOpen: signal(false) },
    services: { find: () => undefined },
    audio: { note: () => {} },
    input: { device: signal('keys') },
  } as unknown as PluginApi
  const line = signal<Line | null>(null)
  let typing = false
  const props = {
    api,
    line,
    hint: signal(null),
    current: signal('test:scene'),
    skippable: signal(true),
    skip: () => {},
    onTyping: (on: boolean) => (typing = on),
  }
  render(h(Overlay, props), page.parent)
  const say = (text: string) => (line.value = { who: undefined, speaker: 'S', text, cast: { name: 'S', voice: 300, speed: 0.01 }, ask: [], answer: () => {} })
  for (const text of ['The first of the lines', 'The second of the lines', 'The third of the lines']) {
    say(text)
    await page.wait(60)
    expect(typing, text).toBe(true)
    await page.wait(600)
    expect(typing, text).toBe(false)
    // (a line answered is gone before the next one comes)
    line.value = null
    await page.wait(0)
  }
  render(null, page.parent)
  vi.useRealTimers()
})
