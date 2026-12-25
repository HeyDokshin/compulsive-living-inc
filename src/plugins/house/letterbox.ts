/** The mailbox outside moves: its flag is up while a letter is unread, its door hangs open while it is looked into. */
import type { PluginApi } from '@sdk'
import { swing, type Swing } from '@shared/swing'
import type { HouseConfig } from './config'

/** Lying back along the tin (radians; it is drawn standing). */
const DOWN = -Math.PI / 2
/** What the mailbox opens on. */
const WINDOWS = new Set<string | null>(['mail:letters', 'house:mailbox'])

export function setupLetterbox(api: PluginApi, cfg: HouseConfig): { open(window: string): void } {
  const flag: Swing = { x: DOWN, v: 0 }
  const door: Swing = { x: 0, v: 0 }
  const boxes = api.entities.query('mailbox', 'transform')
  let open = false
  /** The island has just been entered: all is as it was left, nothing moves. */
  let fresh = true
  api.events.on('session:started', () => void (fresh = true))
  api.systems.add({
    id: 'letterbox',
    phase: 'frame',
    run: ({ dt }) => {
      open &&= WINDOWS.has(api.ui.openId.value)
      const unread = api.services.find('mail:box')?.letters.value.some(isUnread)
      const up = unread ? 0 : DOWN
      const wide = open ? cfg.boxDoor : 0
      let moved = fresh
      if (fresh) {
        flag.x = up
        door.x = wide
        flag.v = door.v = 0
        fresh = false
      } else {
        moved = swing(flag, up, cfg.flagBeats, cfg.flagRings, dt) || moved
        // (tin on tin: it stops where it shuts)
        const swung = swing(door, wide, cfg.boxDoorBeats, cfg.boxDoorRings, dt)
        if (door.x < 0) {
          door.x = 0
          door.v = Math.max(0, -door.v * cfg.boxDoorRings)
        }
        moved = swung || moved
      }
      if (!moved) return
      for (const e of boxes) {
        api.render.views.turn(e, 'flag', flag.x)
        api.render.views.turn(e, 'door', door.x)
      }
    },
  })
  return {
    open: (window) => {
      api.ui.open(window)
      open = true
    },
  }
}

const isUnread = (l: { read?: boolean }): boolean => !l.read
