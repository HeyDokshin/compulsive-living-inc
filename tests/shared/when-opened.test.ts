/** A scene of a place begins when the place is shown, and not if one is shown another. */
import { expect, it, vi } from 'vitest'
import { whenOpened } from '../../src/shared/whenOpened'
import { fakeGame } from '../helpers/fakeApi'

it('begins once, with the place it is of', () => {
  const g = fakeGame()
  const opened = whenOpened(g.api as never)
  const show = (id: string | null) => g.events.emit('place:opened', { id })
  const [first, second] = [vi.fn(), vi.fn()]
  opened('a:islet', first)
  expect(first).not.toHaveBeenCalled()
  show('a:islet')
  show('a:islet')
  expect(first).toHaveBeenCalledOnce()
  // sent home before it was seen
  opened('a:islet', second)
  show(null)
  show('a:islet')
  expect(second).not.toHaveBeenCalled()
})
