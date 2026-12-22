/** Who has the player: holds from several plugins add up, and one ending does not switch another's off. */
import { describe, expect, it } from 'vitest'
import { Holds } from '../../../src/engine/control/Holds'

describe('holds on the player', () => {
  it('is free with no window, no hold and nothing waiting', () => {
    let modal = false
    const h = new Holds(() => modal)
    expect(h.free).toBe(true)
    modal = true
    expect(h.free).toBe(false)
    modal = false
    const end = h.hold('scenes:play', 'scenes')
    expect(h.free).toBe(false)
    expect(h.locked.value).toBe(false) // (a hold that takes nothing still has the moment)
    end()
    expect(h.free).toBe(true)
  })

  it('keeps the HUD hidden until the last hold that hides it ends', () => {
    const h = new Holds(() => false)
    const scene = h.hold('scenes:stage', 'scenes', { controls: true, hideHud: true })
    const editor = h.hold('wardrobe:editor', 'wardrobe', { hideHud: true })
    editor()
    expect(h.cinema.value).toBe(true)
    expect(h.locked.value).toBe(true)
    scene()
    expect(h.cinema.value).toBe(false)
    expect(h.locked.value).toBe(false)
  })

  it('a carried player has no controls either', () => {
    const h = new Holds(() => false)
    const end = h.hold('ladder:climb', 'ladder', { freeze: true })
    expect([h.frozen.value, h.locked.value]).toEqual([true, true])
    end()
    expect([h.frozen.value, h.locked.value]).toEqual([false, false])
  })

  it('a reason taken again is replaced, and the old way back does nothing', () => {
    const h = new Holds(() => false)
    const first = h.hold('scenes:stage', 'scenes', { controls: true })
    const second = h.hold('scenes:stage', 'scenes', { controls: true })
    first()
    expect(h.locked.value).toBe(true)
    second()
    second()
    expect(h.list()).toEqual([])
  })

  it('tells who listens of every hold, and waits on what was asked to', () => {
    const h = new Holds(() => false)
    const heard: string[] = []
    const off = h.onHeld((hold) => heard.push(`${hold.owner}/${hold.reason}`))
    h.hold('push:push', 'push', { freeze: true })()
    off()
    h.hold('push:push', 'push')()
    expect(heard).toEqual(['push/push:push'])
    let tutorial = true
    const stop = h.wait(() => tutorial)
    expect(h.free).toBe(false)
    tutorial = false
    expect(h.free).toBe(true)
    tutorial = true
    stop()
    expect(h.free).toBe(true)
  })
})
