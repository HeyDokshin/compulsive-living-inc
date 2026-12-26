import type { ComponentChildren } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import { useDrop } from './drop'

/** Which ends of a row of `inner` px, seen through `outer` px and scrolled by `at`, go on out of sight. */
export function moreOf(at: number, outer: number, inner: number): string {
  return `${at > 1 ? 'left' : ''} ${at < inner - outer - 1 ? 'right' : ''}`.trim()
}

/**
 * A row of a window's tabs (`<ui.Button tab>`), on one line, a drop of light gliding to the open one: in a narrow
 * window it scrolls sideways, the edge it goes on past fading out, and the open tab is brought into sight.
 */
export function Tabs({ label, children }: { label?: string; children: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null)
  useDrop(ref, '[aria-selected="true"]')
  useEffect(() => {
    const row = ref.current!
    const look = () => void (row.dataset.more = moreOf(row.scrollLeft, row.clientWidth, row.scrollWidth))
    const sized = new ResizeObserver(look)
    sized.observe(row)
    row.addEventListener('scroll', look, { passive: true })
    return () => {
      sized.disconnect()
      row.removeEventListener('scroll', look)
    }
  }, [])
  // (after every render: the open tab is known only by its button)
  const open = useRef<Element | null>(null)
  useEffect(() => {
    const now = ref.current!.querySelector('[aria-selected="true"]')
    if (now !== open.current) now?.scrollIntoView({ block: 'nearest', inline: 'center' })
    open.current = now
  })
  return (
    <div class="cl-tabs" ref={ref} role="tablist" aria-label={label}>
      {children}
    </div>
  )
}
