/** A style sheet of a plugin's own: what this returns puts it into the page, once a page, as its component is first drawn. */
export function pageStyle(css: string): () => void {
  let into: Document | null = null
  return () => {
    if (typeof document === 'undefined' || into === document) return
    into = document
    const style = document.createElement('style')
    style.textContent = css
    document.head.appendChild(style)
  }
}
