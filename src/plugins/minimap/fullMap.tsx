/** The whole place on a sheet of glass: the map, and the list of what is on it. */
import { signal, t, tn, ui, useEffect, useRef, useState, type PluginApi, type z } from '@sdk'
import { uiZoom } from '@shared/uiZoom'
import { atEdge, fitRadius } from './mapData'
import type { Config, Maps, NamedPlace } from './maps'
import { paint } from './paint'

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
    const opts = { radius: 0, center, turn: 0, unit: 1, icon: 0, round: false, labels: true }
    let raf = 0
    let last = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const view = maps.look(true)
      // (css of 1: it has no size yet)
      if (!view || css <= 1) return
      const { at, closer } = want.current
      const land = maps.known() ?? view.data.land
      const near = closer && at
      const x = near ? at.x : land.x + land.w / 2
      const z = near ? at.z : land.z + land.d / 2
      const whole = fitRadius(land, c.width, c.height, cfg.margin, cfg.least)
      const radius = near ? Math.min(cfg.closer, whole) : whole
      const k = last ? 1 - Math.exp((-4 * (now - last)) / 1000 / cfg.glide) : 1
      last = now
      center.x += (x - center.x) * k
      center.z += (z - center.z) * k
      opts.radius += (radius - opts.radius) * k
      opts.unit = Math.min(c.width, c.height) / css
      opts.icon = Math.min(cfg.iconFull, css * cfg.iconFullShare)
      paint(g, view, opts)
      if (!at) return
      const scale = Math.min(c.width, c.height) / 2 / opts.radius
      const beat = 0.5 + 0.5 * Math.sin(now / 260)
      let ringX = c.width / 2 + (at.x - center.x) * scale
      let ringY = c.height / 2 + (at.z - center.z) * scale
      // (what lies past the picture waits at its edge: so does its ring)
      const edge = atEdge(ringX, ringY, c.width, c.height, opts.icon * opts.unit)
      if (edge) {
        ringX = edge.x
        ringY = edge.y
      }
      g.beginPath()
      g.arc(ringX, ringY, (opts.icon * 0.72 + 3 * beat) * opts.unit, 0, Math.PI * 2)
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

export function setupFullMap(api: PluginApi, maps: Maps, cfg: Cfg, key: string): void {
  /** The rescue service asks whether to come. */
  const asking = signal(false)
  api.ui.window({
    id: 'minimap:full',
    key,
    title: 'map.title',
    sheet: 'full',
    component: () => <FullMap api={api} maps={maps} cfg={cfg} asking={asking} />,
    onBack: () => asking.value && !(asking.value = false),
  })
}

function FullMap({ api, maps, cfg, asking }: { api: PluginApi; maps: Maps; cfg: Cfg; asking: { value: boolean } }) {
  const liked = maps.liked.value
  const [now] = useState(() => {
    const found = maps.places()
    // (with a heart first; one given now goes up the next time)
    const mine = (p: NamedPlace) => maps.liked.value.includes(p.key)
    return { ...found, places: [...found.places.filter(mine), ...found.places.filter((p) => !mine(p))] }
  })
  const [chosen, setChosen] = useState(-1)
  const [closer, setCloser] = useState(false)
  useEffect(() => () => void (asking.value = false), [])
  const actor = api.entities.player()
  const me: At | null = now.inside ? api.interiors.back : (actor?.transform ?? null)
  const place = now.places[chosen]
  const at = place ?? me
  const use = () => setCloser((on) => !on)
  const away = (p: At) => {
    const n = me ? Math.round(Math.hypot(p.x - me.x, p.z - me.z)) : 0
    return n < 4 ? t('map.near') : tn('map.steps', n)
  }
  const rescue = api
    .registry('minimap:rescue')
    .all()
    .find((r) => r.when())
  const go = () => {
    api.ui.close()
    if (actor) rescue?.run(actor)
  }
  const like = () => {
    if (!place) return
    maps.liked.value = liked.includes(place.key) ? liked.filter((k) => k !== place.key) : [...liked, place.key]
  }
  ui.useActions(
    asking.value
      ? [
          { button: 'go', label: t('map.rescue.yes'), key: 'Enter', run: go },
          { button: 'y', label: t('map.rescue.no'), key: 'KeyR', run: () => (asking.value = false) },
        ]
      : [
          { button: 'go', label: t(closer ? 'map.whole' : 'map.closer') },
          !!rescue && { button: 'y', label: t('map.rescue'), key: 'KeyR', run: () => (asking.value = true) },
          !!place && { button: 'x', label: t(liked.includes(place.key) ? 'map.unlike' : 'map.like'), key: 'KeyF', run: like },
        ],
  )
  return (
    <>
      <ui.Frame flush grow={1.6}>
        <Picture maps={maps} cfg={cfg} at={asking.value ? me : at} closer={closer} />
      </ui.Frame>
      <ui.Frame sunk>
        {asking.value ? (
          <ui.Look picture={<ui.Icon name="lifebuoy" size={150} />} name={t('map.rescue.ask')} text={t('map.rescue.about')} />
        ) : (
          <ui.List label={t('map.title')}>
            <ui.Row
              icon={
                <span class="cl-map-chip me">
                  <ui.Icon name="me" size={26} />
                </span>
              }
              name={t(now.inside ? 'map.youInside' : 'map.you')}
              chosen={!place}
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
                mark={liked.includes(p.key) && <ui.Icon name="heart" size={22} />}
                chosen={chosen === i}
                onChoose={() => setChosen(i)}
                onUse={use}
              />
            ))}
            {now.foggy && <h3>{t('map.fog')}</h3>}
          </ui.List>
        )}
      </ui.Frame>
    </>
  )
}
