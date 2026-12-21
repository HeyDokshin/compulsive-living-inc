import type { Dispose } from '../../util/disposables'
import type { ReadonlySignal } from '@preact/signals'
import type { ApiContext } from './context'

/** Actions, keys, sticks, the pointer. */
export interface InputApi {
  input: {
    /** Declare an action with default keys (`KeyboardEvent.code`, `Pad0`, `Mouse0`). With a `label` the player can rebind it in the settings. Returns the namespaced id. */
    action(name: string, keys: string[], label?: string): string
    /** Text of the key cap for an action, following the player's bindings and device (use in components). */
    keyLabel(action: string): string
    isDown(action: string): boolean
    wasPressed(action: string): boolean
    on(action: string, fn: () => void): Dispose
    consumeWheel(): number
    /** Left stick of the first gamepad (x right, y down), deadzone applied. Live object. */
    readonly stick: { readonly x: number; readonly y: number }
    /** Right stick, likewise. Live object. */
    readonly look: { readonly x: number; readonly y: number }
    /** Mouse over the canvas: client pixels, `inside`, `movedAt` (performance.now()). Live object. A finger on a touch screen moves it too. */
    readonly pointer: { readonly x: number; readonly y: number; readonly inside: boolean; readonly movedAt: number }
    /** What the player plays with now: 'keyboard' (and mouse), 'gamepad' or 'touch'. */
    readonly device: ReadonlySignal<'keyboard' | 'gamepad' | 'touch'>
    /** An on-screen button holds an action down or lets it go (`isDown` meanwhile; listeners run on press). */
    hold(action: string, down: boolean): void
    /** Gamepad presses (`Pad0`, `StickUp`…) go to `fn` first — a mode of its own, like the photo mode. True = taken. */
    capturePad(fn: (code: string) => boolean): Dispose
    /** A press on a touch screen turned into a two-finger gesture (zoom, turn, tilt): call off what it began. */
    onGesture(fn: () => void): Dispose
  }
}

export function createInputApi(ctx: ApiContext): InputApi {
  const { game, owner, track, ns } = ctx
  return {
    input: {
      stick: game.input.stick,
      look: game.input.look,
      pointer: game.input.pointer,
      action: (name, keys, label) => {
        const id = ns(name)
        track(game.input.define(id, keys, owner, label))
        return id
      },
      keyLabel: (a) => game.input.keyLabel(a),
      isDown: (a) => game.input.isDown(a),
      wasPressed: (a) => game.input.wasPressed(a),
      on: (a, fn) => track(game.input.on(a, fn)),
      consumeWheel: () => game.input.consumeWheel(),
      device: game.input.device,
      hold: (a, down) => game.input.hold(a, down),
      capturePad: (fn) => track(game.input.capturePad(fn)),
      onGesture: (fn) => track(game.input.onGesture(fn)),
    },
  }
}
