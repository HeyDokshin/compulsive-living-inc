/** A line of dialogue types itself out from its first letter, whatever was said before it. */
import { h, render } from 'preact'
import { useState } from 'preact/hooks'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Dialogue } from '../../../src/engine/ui/components'
import { openPage } from '../../helpers/page'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

function talk(first: string) {
  const page = openPage()
  const heard: string[] = []
  let say!: (line: { text: string }) => void
  const Talk = () => {
    const [line, set] = useState({ text: first })
    say = set
    return h(Dialogue, { speaker: 'S:', text: line.text, said: line, typeSpeed: 0.01, onLine: (t: string) => void heard.push(t) }, h('button', null, 'ANSWER'))
  }
  render(h(Talk, null), page.parent)
  return { page, heard, say: (text: string) => say({ text }), end: () => render(null, page.parent) }
}

describe('a line of dialogue', () => {
  it('types itself out, then shows the answers', async () => {
    const { page, end } = talk('Hello there')
    await page.wait(60)
    expect(page.body.text).toMatch(/^S:Hel?/)
    expect(page.body.text).not.toContain('ANSWER')
    await page.wait(300)
    expect(page.body.text).toBe('S:Hello thereANSWER')
    end()
  })

  it('is never painted whole, with its answers, before it is typed', async () => {
    const { page, say, end } = talk('Hello there')
    await page.wait(400)
    say('Second')
    await page.wait(0)
    expect(page.body.text).toBe('S:▍')
    end()
  })

  it('is said again when the next one has the same words', async () => {
    const { page, say, heard, end } = talk('Hello there')
    await page.wait(400)
    say('Hello there')
    await page.wait(20)
    expect(heard).toHaveLength(2)
    expect(page.body.text).not.toContain('ANSWER')
    await page.wait(400)
    expect(page.body.text).toBe('S:Hello thereANSWER')
    end()
  })
})
