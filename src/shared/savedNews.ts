/**
 * Scenes a plugin keeps in its save until they have been told: each is told once and then leaves the list. `tell` gives
 * one over to whoever tells it (`scenes:play.tell`; undefined: there is nobody to), `told`: a list is to be saved without it.
 */
export function savedNews<News extends { script: string }>(tell: (news: News) => Promise<unknown> | undefined, told: () => void) {
  const telling = new Set<string>()
  /** Tell what is in the list and isn't being told yet (asked every frame: an empty list costs nothing). */
  return (list: () => string[], newsOf: (script: string) => News): void => {
    const drop = (script: string) => {
      telling.delete(script)
      const i = list().indexOf(script)
      if (i >= 0) list().splice(i, 1)
      told()
    }
    for (let i = 0; i < list().length; i++) {
      const script = list()[i]!
      if (telling.has(script)) continue
      telling.add(script)
      const heard = tell(newsOf(script))
      if (heard) void heard.finally(() => drop(script))
      else {
        drop(script)
        i--
      }
    }
  }
}
