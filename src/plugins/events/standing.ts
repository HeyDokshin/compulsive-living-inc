/** How a guest stands on the plaza (pure, tested in tests/plugins/events/guest-skin.test.ts). */
import type { Services } from '@sdk'

interface At {
  readonly x: number
  readonly z: number
}

/** Which way a guest at `from` turns to the player at `to` (rotY); in their own `talk` shown close, the way it turns them. */
export function guestTurn(from: At, to: At, talk: Services['cutscene:talk'] | undefined): number {
  const face = Math.atan2(to.x - from.x, to.z - from.z)
  return talk?.cheat(face) ?? face
}
