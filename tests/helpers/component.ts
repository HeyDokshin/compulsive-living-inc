/**
 * A Preact component called as a function, with its hooks working: what it returns is a tree of vnodes whose
 * props (styles, click handlers) a test can read and call. Children that are components are not rendered.
 * No DOM: effects (`useEffect`) are not run.
 */
import { options, type ComponentChildren, type VNode } from 'preact'

/** Preact's own render steps (named as in its build): the one that makes `useState` belong to a component. */
type Steps = { __b?(v: object): void; __r?(v: object): void; diffed?(v: object): void }

export function mount<P extends object>(fn: (props: P) => ComponentChildren, props: P) {
  const self = { props, context: {}, __h: [] as unknown[], setState: () => {} }
  const steps = options as unknown as Steps
  // (another build of Preact may name its steps otherwise: then hooks would have no component, so say it here)
  if (typeof steps.__b !== 'function' || typeof steps.__r !== 'function' || typeof steps.diffed !== 'function')
    throw new Error('mount: Preact has no render steps `__b`, `__r`, `diffed` to call (its hooks are not loaded, or their names changed)')
  /** The component again, with the state its hooks have now. */
  const render = (): ComponentChildren => {
    const vnode = { type: fn, props, __c: self }
    steps.__b?.(vnode)
    steps.__r?.(vnode)
    try {
      return fn(props)
    } finally {
      // no DOM to run effects on: forgotten, not queued
      const hooks = (self as { __H?: { __h: unknown[] } }).__H
      if (hooks) hooks.__h = []
      steps.diffed?.(vnode)
    }
  }
  return { render }
}

/** Every vnode in a tree (components' own output not included), depth first. */
export function* walk(node: ComponentChildren): Generator<VNode<Record<string, unknown>>> {
  if (Array.isArray(node)) for (const n of node) yield* walk(n as ComponentChildren)
  else if (node && typeof node === 'object' && 'props' in node) {
    const v = node as VNode<Record<string, unknown>>
    yield v
    yield* walk(v.props.children as ComponentChildren)
  }
}

/** The text a vnode's children say (numbers included), not that of components inside it. */
export function text(node: ComponentChildren): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map((n) => text(n as ComponentChildren)).join('')
  if (typeof node === 'object' && 'props' in node) return text((node as VNode<{ children?: ComponentChildren }>).props.children)
  return ''
}

/** The first vnode in the tree that can be clicked and whose text (or title) has `label` in it. */
export function button(tree: ComponentChildren, label: string): () => void {
  for (const v of walk(tree))
    if (typeof v.props.onClick === 'function' && (text(v).includes(label) || String(v.props.title ?? '').includes(label))) return v.props.onClick as () => void
  throw new Error(`no button "${label}"`)
}

/**
 * All a tree says once its components are rendered too: its texts, titles, labels and placeholders. No effects are run,
 * so what a component is given to show is counted whether it shows it yet or not (a dialogue's choices wait for its text).
 */
export function said(node: ComponentChildren): string[] {
  const out: string[] = []
  const visit = (n: unknown): void => {
    if (Array.isArray(n)) n.forEach(visit)
    else if (typeof n === 'string' || typeof n === 'number') out.push(String(n))
    else if (n && typeof n === 'object' && 'props' in n) {
      const v = n as VNode<Record<string, unknown>>
      for (const k of ['title', 'aria-label', 'placeholder', 'alt']) if (typeof v.props[k] === 'string' && typeof v.type !== 'function') out.push(v.props[k])
      if (typeof v.type === 'function') visit(mount(v.type as (p: object) => ComponentChildren, v.props).render())
      visit(v.props.children)
    }
  }
  visit(node)
  return out
}
