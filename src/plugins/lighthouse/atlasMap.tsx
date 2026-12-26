/** The island on a page of the atlas: its picture, the lighthouse, what is found (a pin) and where to look for the rest (a dashed circle). */
import { useEffect, useRef, type PluginApi, type Signal } from '@sdk'
import { hintCircles, type FindDef, type Opens, type Saved } from './defs'

export interface MapProps {
  api: PluginApi
  cfg: { hintRadius: number }
  state: Signal<Saved>
  opened: (what: Opens) => boolean
  /** The finds of the page. */
  here: readonly FindDef[]
}

/** Across, px of the picture: it is shown as large as its frame. */
const SIZE = 720
const SEA = '#7fcde6'

/** The island's picture with the page's pins over it, in the canvas: the whole island, also from the phone in a room. */
export function drawMap(c: HTMLCanvasElement, { api, cfg, state, opened, here }: MapProps): void {
  const saved = state.value
  const island = api.services.find('minimap:island')
  if (!island) return
  const g = c.getContext('2d')!
  const W = c.width
  const sx = api.placement.sizeX
  const sz = api.placement.sizeZ
  /** Lines and pins as they would be on a map 260 px across. */
  const u = W / 260
  const k = W / Math.max(sx, sz)
  g.fillStyle = SEA
  g.fillRect(0, 0, W, W)
  g.imageSmoothingEnabled = true
  g.drawImage(island.picture(), 0, 0, sx * k, sz * k)
  // an old map's tint
  g.fillStyle = 'rgba(240, 222, 180, 0.16)'
  g.fillRect(0, 0, W, W)
  const dot = (x: number, z: number, r: number, fill: string) => {
    g.beginPath()
    g.arc(x * k, z * k, r, 0, Math.PI * 2)
    g.fillStyle = fill
    g.fill()
    g.lineWidth = 2 * u
    g.strokeStyle = '#fffaf0'
    g.stroke()
  }
  const lh = saved.sites.lighthouse
  if (lh) dot(lh.x + 0.5, lh.z + 0.5, 6 * u, '#e46a5c')
  const ids = new Set(here.map((f) => f.id))
  for (const f of here) {
    const p = saved.sites.finds[f.id]
    if (p && saved.story.finds.includes(f.id)) dot(p.x + 0.5, p.z + 0.5, 5 * u, '#5a7a9a')
  }
  if (opened('hints')) {
    g.setLineDash([5 * u, 4 * u])
    g.lineWidth = 2 * u
    g.strokeStyle = '#5a7a9a'
    const only: Saved = { ...saved, sites: { ...saved.sites, finds: Object.fromEntries(Object.entries(saved.sites.finds).filter(([id]) => ids.has(id))) } }
    for (const h of hintCircles(only, cfg.hintRadius)) {
      g.beginPath()
      g.arc(h.x * k, h.z * k, h.ring * k, 0, Math.PI * 2)
      g.stroke()
    }
    g.setLineDash([])
  }
}

export function PageMap(props: MapProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const saved = props.state.value
  useEffect(() => {
    const c = ref.current
    if (!c) return
    drawMap(c, props)
    // (the sea goes on to the edges of a frame that is no square)
    const [r, g, b] = c.getContext('2d')!.getImageData(1, 1, 1, 1).data
    c.style.background = `rgb(${r} ${g} ${b})`
  }, [props.here[0]?.page, saved])
  return <canvas ref={ref} width={SIZE} height={SIZE} style={{ flex: 1, minHeight: 0, width: '100%', objectFit: 'contain' }} />
}
