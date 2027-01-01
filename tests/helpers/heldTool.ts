/** A tool in the hand of one of the cast (`cast.ts`), as the game has it there. */
import { Group, Quaternion, Vector3 } from 'three'
import { ModelDefSchema } from '../../src/engine/models/defs'
import { SECOND } from '../../src/engine/models/reach'
import { wristLag } from '../../src/plugins/items/held'
import { CAST, type Actor } from './cast'
import { repoJson5 } from './content'
import { madeCorners } from './made'

/** Those who hold tools: not who keeps a room or a boat. */
export const holds = (a: Actor) => CAST.includes(a.id)
/** Whom the player can be: they climb, and dig with both hands. */
export const PLAYED = repoJson5<Array<{ kind: string; skin: string }>>('content/wardrobe/wardrobe.options.json5').flatMap((o) =>
  o.kind === 'look' ? [o.skin] : [],
)
export const socket = (a: Actor, name: string) => a.view.getObjectByName(name)!
/** What is found worst of all, and how bad it is. */
export const worst = (list: readonly (readonly [string, number])[]) => [...list].sort((x, y) => y[1] - x[1])[0]!

/** A thing is so many times larger in the hand. */
export const HELD = 1.2
export const toolModels = new Map(
  ['items', 'balloons']
    .flatMap((p) => repoJson5<unknown[]>(`content/${p}/models.json5`))
    .map((d) => {
      const m = ModelDefSchema.parse(d)
      return [m.id, m]
    }),
)

/** A held thing as `heldView.ts` puts it into the fist: turned as it is carried or worked with, late behind the wrist. */
export class Tool {
  readonly thing = new Group()
  readonly second = new Group()
  /** Its corners, from its grip (the socket's units). */
  private readonly body: Vector3[] = []
  private tilt: number
  private lag = 0
  private readonly was = new Quaternion()
  private readonly held: { anim?: string; grip: number[]; tilt?: number; turn?: number; use?: number; lag?: number; second?: number }

  constructor(
    private readonly a: Actor,
    id: string,
  ) {
    const item = repoJson5<{ entries: { id: string; model: string; held: Tool['held'] }[] }>('content/items/items.json5').entries.find((i) => i.id === id)!
    this.held = item.held
    this.tilt = item.held.tilt ?? 0
    const model = toolModels.get(item.model)!
    const { corners, min } = madeCorners(model)
    const [gx, gy, gz] = this.held.grip as [number, number, number]
    const size = model.scale * 16
    for (const [x, y, z] of corners)
      this.body.push(new Vector3((x - min[0]) * size - gx, (y - min[1]) * size - gy, (z - min[2]) * size - gz).multiplyScalar((HELD * 12) / 16))
    this.thing.position.set(0, -3.4, 0.4)
    this.thing.rotation.set(this.tilt, this.held.turn ?? 0, 0)
    this.second.name = SECOND
    this.second.position.y = ((this.held.second ?? 0) * HELD * 12) / 16
    if (this.held.second !== undefined) this.thing.add(this.second)
    socket(a, 'armR').add(this.thing)
    a.view.updateMatrixWorld(true)
    socket(a, 'armR').getWorldQuaternion(this.was)
  }

  /** A frame of the game: the character's, then the thing's in its hand. */
  step(move: string): void {
    this.a.play(1 / 60)
    const { anim = 'swing', tilt = 0, use = tilt, lag = 0 } = this.held
    this.tilt += ((move === anim ? use : tilt) - this.tilt) * (1 - Math.exp(-1 / 60 / 0.12))
    const now = socket(this.a, 'armR').getWorldQuaternion(new Quaternion())
    const by = this.was.invert().multiply(now)
    this.lag = wristLag(2 * Math.atan2(by.x * Math.sign(by.w), Math.abs(by.w)) * 60, lag, this.lag, 1 / 60)
    this.was.copy(now)
    this.thing.rotation.x = this.tilt + this.lag
    this.thing.updateMatrixWorld(true)
  }

  points = () => this.body.map((p) => this.thing.localToWorld(p.clone()))
}
