/** The whole place on a sheet of glass: the map, and the list of what is on it. */
import { t, tn, ui, useEffect, useRef, useState, type PluginApi, type z } from '@sdk'
import { uiZoom } from '@shared/uiZoom'
import type { Config, Maps } from './maps'
import { paint, wholeRadius } from './paint'

type Cfg = z.infer<typeof Config>
interface At {
  x: number
  z: number
}

/** The map filling its frame: a ring round the chosen place, gliding to it and back (`closer`). */
function Picture({ maps, cfg, at, closer }: { maps: Maps; cfg: Cfg; at: At | null; closer: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const want = useRef({ at, closer })
  want.current = { at, closer }
  useEffect(() => {
    const c = ref.current!
    const g = c.getContext('2d')!
    let css = 1
    const fit = () => {
      const ratio = Math.min(2, (window.devicePixelRatio || 1) * uiZoom())
      css = Math.max(1, Math.min(c.clientWidth, c.clientHeight))
      c.width = Math.max(1, Math.round(c.clientWidth * ratio))
      c.height = Math.max(1, Math.round(c.clientHeight * ratio))
    }
    const watch = new ResizeObserver(fit)
    watch.observe(c)
    fit()
    const center = { x: 0, z: 0 }
    const opts = { radius: null as number | null, center, turn: 0, unit: 1, icon: 0, round: false, labels: true }
    let raf = 0
    let last = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const view = maps.look(true)
      if (!view) return
      const { at, closer } = want.current
      const land = view.data.land
      const near = closer && at
      const x = near ? at.x : land.x + land.w / 2
      const z = near ? at.z : land.z + land.d / 2
      const radius = near ? Math.min(cfg.closer, wholeRadius(view.data)) : wholeRadius(view.data)
      const k = last ? 1 - Math.exp((-4 * (now - last)) / 1000 / cfg.glide) : 1
      last = now
      center.x += (x - center.x) * k
      center.z += (z - center.z) * k
      opts.radius = opts.radius === null ? radius : opts.radius + (radius - opts.radius) * k
      opts.unit = Math.min(c.width, c.height) / css
      opts.icon = Math.min(cfg.iconFull, css * cfg.iconFullShare)
      paint(g, view, opts)
      if (!at) return
      const scale = Math.min(c.width, c.height) / 2 / opts.radius
      const beat = 0.5 + 0.5 * Math.sin(now / 260)
      g.beginPath()
      g.arc(c.width / 2 + (at.x - center.x) * scale, c.height / 2 + (at.z - center.z) * scale, (opts.icon * 0.72 + 3 * beat) * opts.unit, 0, Math.PI * 2)
      g.lineWidth = 3.5 * opts.unit
      g.strokeStyle = `rgba(240, 58, 62, ${0.95 - 0.35 * beat})`
      g.stroke()
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      watch.disconnect()
    }
  }, [])
  return <canvas ref={ref} class="cl-map-canvas" />
}

export function FullMap({ api, maps, cfg }: { api: PluginApi; maps: Maps; cfg: Cfg }) {
  const [now] = useState(() => maps.places())
  const [chosen, setChosen] = useState(-1)
  const [closer, setCloser] = useState(false)
  const me: At | null = now.inside ? api.interiors.back : (api.entities.player()?.transform ?? null)
  const at = chosen < 0 ? me : now.places[chosen]!
  const use = () => setCloser((on) => !on)
  const away = (p: At) => {
    const n = me ? Math.round(Math.hypot(p.x - me.x, p.z - me.z)) : 0
    return n < 4 ? t('map.near') : tn('map.steps', n)
  }
  ui.useActions([{ button: 'go', label: t(closer ? 'map.whole' : 'map.closer') }])
  return (
    <>
      <ui.Frame flush grow={1.45}>
        <Picture maps={maps} cfg={cfg} at={at} closer={closer} />
      </ui.Frame>
      <ui.Frame sunk>
        <ui.List label={t('map.title')}>
          <ui.Row
            icon={
              <span class="cl-map-chip me">
                <ui.Icon name="me" size={26} />
              </span>
            }
            name={t(now.inside ? 'map.youInside' : 'map.you')}
            chosen={chosen < 0}
            onChoose={() => setChosen(-1)}
            onUse={use}
          />
          {now.places.map((p, i) => (
            <ui.Row
              key={i}
              icon={
                <span class="cl-map-chip" style={{ borderColor: p.mark.color }}>
                  {p.mark.icon ? <ui.AnyIcon value={p.mark.icon} size={28} /> : '●'}
                </span>
              }
              name={p.name}
              note={away(p)}
              chosen={chosen === i}
              onChoose={() => setChosen(i)}
              onUse={use}
            />
          ))}
          {now.foggy && <h3>{t('map.fog')}</h3>}
        </ui.List>
      </ui.Frame>
    </>
  )
}
