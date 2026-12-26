/**
 * Answers anything with more of itself: called, read, written to or built with `new`, it does nothing and gives
 * itself back; as a number it is 0, as a list it is empty, awaited it brings nothing (`undefined`). It stands in for what a game without a screen has not got.
 */
/** Awaited, it has nothing to bring. */
const settle = (done?: (value: undefined) => unknown) => Promise.resolve(undefined).then(done)

export const quiet: never = new Proxy(function () {}, {
  get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? () => [][Symbol.iterator]() : k === 'then' ? settle : quiet),
  set: () => true,
  apply: () => quiet,
  construct: () => quiet,
}) as never

/** `real`, and `quiet` for whatever it has not got. */
export function orQuiet<T extends object>(real: T): T {
  return new Proxy(real, { get: (o, k, self) => (k in o ? Reflect.get(o, k, self) : quiet) })
}

/**
 * Plugins draw pictures and listen to the page while they set up. Where there is no page (Node), give them one that
 * takes it all and shows nothing. A real page is left alone.
 */
export function quietPage(): void {
  const g = globalThis as Record<string, unknown>
  for (const name of ['document', 'window', 'Image', 'ImageData', 'Path2D', 'OffscreenCanvas', 'requestAnimationFrame', 'cancelAnimationFrame'])
    g[name] ??= quiet
}
