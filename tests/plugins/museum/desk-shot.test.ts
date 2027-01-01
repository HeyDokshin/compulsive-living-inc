/** The close-up of a talk at the museum's desk. */
import { expect, it } from 'vitest'
import { deskWindow, type CuratorDeps } from '../../../src/plugins/museum/curator'
import { fakeGame } from '../../helpers/fakeApi'
import type { PluginApi } from '../../../src/sdk'

it('is aimed higher on an upright screen, so that the ears of who sits behind it are in the picture; a wide one is left as it is', () => {
  const g = fakeGame()
  let frame: ((shot: { y: number }, aspect: number) => void) | null = null
  g.services['cutscene:talk'] = { conversation: (_id: string, _who: unknown, given: typeof frame) => void (frame = given) }
  g.load({ id: 'museum:museum', setup: (api: PluginApi) => deskWindow({ api, curator: () => null } as unknown as CuratorDeps) })
  const aimed = (aspect: number) => {
    const shot = { y: 9 }
    frame?.(shot, aspect)
    return shot.y
  }
  expect(aimed(390 / 844)).toBeGreaterThan(9.1)
  expect(aimed(1280 / 760)).toBe(9)
})
