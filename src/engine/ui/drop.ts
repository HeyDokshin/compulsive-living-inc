/** The drop of light under the chosen one of a row (tabs, ways to use a thing): it glides there from the one before. */
import { useEffect } from 'preact/hooks'

/** After every render: `row`'s drop (`::before`, controlsCss.ts) lies under its child that matches `chosen`. */
export function useDrop(row: { current: HTMLElement | null }, chosen: string): void {
  const place = () => {
    const el = row.current
    const to = el?.querySelector<HTMLElement>(chosen)
    if (!el) return
    if (!to?.offsetWidth) return void delete el.dataset.drop
    el.style.setProperty('--cl-drop-x', `${to.offsetLeft}px`)
    el.style.setProperty('--cl-drop-y', `${to.offsetTop}px`)
    el.style.setProperty('--cl-drop-w', `${to.offsetWidth}px`)
    el.style.setProperty('--cl-drop-h', `${to.offsetHeight}px`)
    // the first time it is simply there
    if (el.dataset.drop === undefined) {
      el.dataset.drop = 'still'
      requestAnimationFrame(() => el.dataset.drop && (el.dataset.drop = 'moves'))
    }
  }
  useEffect(place)
  // (another font, another width: the buttons are elsewhere)
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined' || !row.current) return
    const sized = new ResizeObserver(place)
    sized.observe(row.current)
    for (const b of row.current.children) sized.observe(b)
    return () => sized.disconnect()
  }, [])
}
