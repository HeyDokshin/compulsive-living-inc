/**
 * A small page for the real UI: enough of a DOM for Preact to render components with their effects, a focus,
 * and events that go down and up through it, `window` included. Use it with fake timers (`vi.useFakeTimers()`):
 * effects that wait for the paint come a frame after a render, as in a browser, so what is on the page after
 * `wait(0)` is what the next frame shows.
 */
import { options, render } from 'preact'
import { onTestFinished, vi } from 'vitest'

interface Listener {
  fn: (this: unknown, e: Sent) => void
  capture: boolean
}
/** An event on its way: what the listeners read of it, and what they did to it. */
export interface Sent extends Record<string, unknown> {
  type: string
  defaultPrevented: boolean
}

class Target {
  private listeners = new Map<string, Listener[]>()
  addEventListener(type: string, fn: Listener['fn'], o?: boolean | { capture?: boolean }): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), { fn, capture: typeof o === 'object' ? !!o.capture : !!o }])
  }
  removeEventListener(type: string, fn: Listener['fn']): void {
    this.listeners.set(
      type,
      (this.listeners.get(type) ?? []).filter((l) => l.fn !== fn),
    )
  }
  hear(e: Sent, capture: boolean, stopped: () => boolean): void {
    for (const l of this.listeners.get(e.type) ?? []) if (l.capture === capture && !stopped()) l.fn.call(this, e)
  }
}

export class El extends Target {
  nodeType = 1
  childNodes: El[] = []
  parentNode: El | null = null
  attrs: Record<string, string> = {}
  style = { setProperty() {} }
  dataset: Record<string, string> = {}
  data = ''
  type = ''
  inert = false
  namespaceURI = 'http://www.w3.org/1999/xhtml'
  constructor(
    public localName: string,
    private page: { activeElement: El | null; press?(target: El): void },
  ) {
    super()
  }
  get tagName() {
    return this.localName.toUpperCase()
  }
  get className() {
    return this.attrs.class ?? ''
  }
  set className(v: string) {
    this.attrs.class = v
  }
  get firstChild(): El | null {
    return this.childNodes[0] ?? null
  }
  get nextSibling(): El | null {
    const all = this.parentNode?.childNodes ?? []
    return all[all.indexOf(this) + 1] ?? null
  }
  get parentElement(): El | null {
    return this.parentNode
  }
  get children(): El[] {
    return this.childNodes.filter((c) => c.nodeType === 1)
  }
  get classList() {
    return { contains: (name: string) => this.className.split(' ').includes(name) }
  }
  get ownerDocument() {
    return this.page
  }
  insertBefore(n: El, ref: El | null): El {
    n.parentNode?.removeChild(n)
    const at = ref ? this.childNodes.indexOf(ref) : this.childNodes.length
    this.childNodes.splice(at, 0, n)
    n.parentNode = this
    return n
  }
  appendChild(n: El): El {
    return this.insertBefore(n, null)
  }
  removeChild(n: El): El {
    this.childNodes = this.childNodes.filter((c) => c !== n)
    n.parentNode = null
    if (this.page.activeElement && n.contains(this.page.activeElement)) this.page.activeElement = null
    return n
  }
  remove(): void {
    this.parentNode?.removeChild(this)
  }
  contains(n: El | null): boolean {
    for (let x = n; x; x = x.parentNode) if (x === this) return true
    return false
  }
  setAttribute(k: string, v: string): void {
    this.attrs[k] = String(v)
  }
  removeAttribute(k: string): void {
    delete this.attrs[k]
  }
  getAttribute(k: string): string | null {
    return this.attrs[k] ?? null
  }
  /** A tag, a class or an attribute, one or several with commas (nothing deeper). */
  matches(selector: string): boolean {
    return selector.split(',').some((one) => {
      const s = one.trim()
      if (s.startsWith('.')) return this.className.split(' ').includes(s.slice(1))
      const attr = /^\[([\w-]+)="(.*)"\]$/.exec(s)
      return attr ? this.attrs[attr[1]!] === attr[2] : this.localName === s
    })
  }
  closest(selector: string): El | null {
    return this.matches(selector) ? this : (this.parentNode?.closest(selector) ?? null)
  }
  /** The first inside that matches, by a selector `matches` knows; any other finds nothing (it is looked for in a browser). */
  querySelector(selector: string): El | null {
    return this.children.flatMap((c) => c.all(selector))[0] ?? null
  }
  // (what the gamepad chooses among, too)
  querySelectorAll(): El[] {
    return []
  }
  focus(): void {
    this.page.activeElement = this
  }
  scrollIntoView(): void {}
  click(): void {
    this.page.press?.(this)
  }
  blur(): void {
    if (this.page.activeElement === this) this.page.activeElement = null
  }
  /** All it says, its children's words included. */
  get text(): string {
    return this.nodeType === 3 ? this.data : this.childNodes.map((c) => c.text).join('')
  }
  /** Itself and all inside it that match. */
  all(selector: string): El[] {
    const inside = this.childNodes.flatMap((c) => c.all(selector))
    return this.nodeType === 1 && this.matches(selector) ? [this, ...inside] : inside
  }
}

class Page extends Target {
  setTimeout = (fn: () => void, ms?: number) => setTimeout(fn, ms)
  clearTimeout = (t: never) => clearTimeout(t)
  setInterval = (fn: () => void, ms?: number) => setInterval(fn, ms)
  clearInterval = (t: never) => clearInterval(t)
}

/** What a component asks of the layout when it is put on the page (its glass, its row's drop): nothing is laid out here. */
export function stubLayout(): void {
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }))
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
}

/** What was drawn on it leaves: the files share workers, and a component left there would be drawn again with no page around it. */
function clear(at: El): void {
  if ('__k' in at) render(null, at as unknown as HTMLElement)
  for (const child of [...at.childNodes]) clear(child)
}

/** A page for one test: it closes with it. */
export function openPage() {
  const win = new Page()
  const doc = Object.assign(new Target(), {
    activeElement: null as El | null,
    press: (target: El): void => void page.send('click', target),
    hidden: false,
    getElementById: () => null,
    createElement: (name: string): El => new El(name, doc),
    createElementNS: (_ns: string, name: string): El => new El(name, doc),
    createTextNode: (text: string): El => Object.assign(new El('#text', doc), { nodeType: 3, data: text }),
  })
  const body = new El('body', doc)
  onTestFinished(() => clear(body))
  vi.stubGlobal('window', win)
  vi.stubGlobal('document', Object.assign(doc, { body, head: new El('head', doc), documentElement: new El('html', doc) }))
  vi.stubGlobal(
    'MutationObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  stubLayout()
  const page = {
    win,
    doc,
    body,
    /** `body` as components are given it. */
    parent: body as unknown as HTMLElement,
    /** An event to `target` (nowhere in particular: to the page): down from `window`, then up. */
    send(type: string, target: El | null, props: object = {}): Sent {
      let stop = false
      const e: Sent = {
        ...props,
        type,
        target: target ?? body,
        defaultPrevented: false,
        preventDefault: () => void (e.defaultPrevented = true),
        stopPropagation: () => void (stop = true),
        stopImmediatePropagation: () => void (stop = true),
      }
      const way: Target[] = []
      for (let x: El | null = target ?? body; x; x = x.parentNode) way.push(x)
      way.push(win)
      for (const t of [...way].reverse()) t.hear(e, true, () => stop)
      for (const t of way) t.hear(e, false, () => stop)
      return e
    },
    key: (code: string, key: string, target: El | null = null, props: object = {}) =>
      page.send('keydown', target, { code, key, metaKey: false, ctrlKey: false, altKey: false, repeat: false, ...props }),
    /** So many milliseconds go by, frames, timers and effects included. */
    wait: (ms: number) => vi.advanceTimersByTimeAsync(ms),
  }
  const steps = options as unknown as { requestAnimationFrame?: (effects: () => void) => void }
  const before = steps.requestAnimationFrame
  steps.requestAnimationFrame = (effects) => void setTimeout(effects, 16)
  onTestFinished(() => void (steps.requestAnimationFrame = before))
  return page
}
