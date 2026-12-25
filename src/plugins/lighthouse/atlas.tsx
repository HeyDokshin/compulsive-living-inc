/** The island atlas: the lighthouse story so far, and Efim's six pages — a map, the finds and his notes. */
import { t, ui, useEffect, useRef, useState, type PluginApi, type RegistryView, type Signal } from '@sdk'
import { hintCircles, type ChapterDef, type FindDef, type Opens, type PageDef, type QuestDef, type Reward, type Saved } from './defs'
import { FinalePanel, type LighthouseFinale } from './finaleSetup'
import { activeQuest, progressOf } from './story'

interface Props {
  api: PluginApi
  cfg: { hintRadius: number }
  state: Signal<Saved>
  order: () => readonly QuestDef[]
  chapters: RegistryView<ChapterDef>
  finds: RegistryView<FindDef>
  pages: RegistryView<PageDef>
  opened: (what: Opens) => boolean
  rewardText: (r: Reward | undefined) => string
  questTitle: (q: QuestDef) => string
  finale: LighthouseFinale
  told: () => boolean
}

const LIGHT_NAMES: Record<string, string> = { star: 'lh.s.c4_end.a_star', home: 'lh.s.c4_end.a_home', island: 'lh.s.c4_end.a_island' }

const bar = (share: number) => (
  <span style={{ display: 'block', height: '6px', borderRadius: '3px', background: 'var(--ui-line)', overflow: 'hidden' }}>
    <span style={{ display: 'block', height: '100%', width: `${Math.round(Math.min(1, share) * 100)}%`, background: 'var(--ui-accent)' }} />
  </span>
)
const soft = { fontSize: '12px', color: 'var(--ui-text-soft)' }

export function Atlas(props: Props) {
  const { state, opened } = props
  const saved = state.value
  const [tab, setTab] = useState<string>('story')
  const pageList = props.pages.all().sort((a, b) => a.order - b.order)
  const page = props.pages.get(tab)
  const pageFinds = (id: string) => props.finds.all().filter((f) => f.page === id)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: 'min(620px, 92vw)' }}>
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        <ui.Button tab secondary={tab !== 'story'} onClick={() => setTab('story')}>
          📜 {t('lh.story')}
        </ui.Button>
        {opened('atlas') &&
          pageList.map((p) => (
            <ui.Button key={p.id} tab secondary={tab !== p.id} onClick={() => setTab(p.id)}>
              {saved.story.pages.includes(p.id) ? '✓ ' : `${p.order}. `}
              {t(p.title)}
            </ui.Button>
          ))}
        {saved.story.started && (
          <ui.Button tab secondary={tab !== 'finale'} onClick={() => setTab('finale')}>
            🗼 {t('lh.finale')}
          </ui.Button>
        )}
      </div>
      {tab === 'finale' ? (
        <FinalePanel finale={props.finale} told={props.told()} />
      ) : page ? (
        <Page {...props} page={page} here={pageFinds(page.id)} />
      ) : (
        <Story {...props} />
      )}
    </div>
  )
}

function Story(props: Props) {
  const s = props.state.value.story
  const order = props.order()
  const active = activeQuest(order, s)
  if (!s.started) return <div style={{ fontSize: '14px' }}>{t('lh.notStarted')}</div>
  const chapters = props.chapters.all().sort((a, b) => a.order - b.order)
  const light = s.choices.light && LIGHT_NAMES[s.choices.light]
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', maxHeight: '60vh', overflowY: 'auto' }}>
      {chapters.map((ch, i) => {
        const qs = order.filter((q) => q.chapter === ch.id)
        const shown = qs.filter((q) => s.done.includes(q.id) || q === active)
        if (!shown.length) return null
        return (
          <div key={ch.id} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div style={{ fontWeight: 800 }}>{t('lh.chapter', { n: i + 1, title: t(ch.title) })}</div>
            {shown.map((q) => {
              const done = s.done.includes(q.id)
              const have = progressOf(q, s)
              return (
                <div key={q.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', opacity: done ? 0.6 : 1 }}>
                  <span style={{ width: '20px' }}>{done ? '✅' : '▸'}</span>
                  <div style={{ flex: 1, fontSize: '14px', fontWeight: done ? 500 : 700 }}>
                    {props.questTitle(q)}
                    {!done && q.count > 1 && bar(have / q.count)}
                  </div>
                  {!done && q.count > 1 && <span style={soft}>{t('lh.progress', { have, need: q.count })}</span>}
                </div>
              )
            })}
            {ch.reward && <div style={soft}>{t('lh.reward', { what: props.rewardText(ch.reward) })}</div>}
          </div>
        )
      })}
      {!active && <div style={{ fontSize: '14px' }}>{t('lh.allDone')}</div>}
      {light && (
        <div style={{ fontSize: '14px', fontWeight: 700 }}>🗼 {t('lh.light.name', { name: t(light).replace('{island}', props.api.session.name) })}</div>
      )}
      {!props.opened('atlas') && <div style={soft}>{t('lh.atlas.closed')}</div>}
    </div>
  )
}

function Page(props: Props & { page: PageDef; here: FindDef[] }) {
  const { page, here: finds } = props
  const saved = props.state.value
  const got = finds.filter((f) => saved.story.finds.includes(f.id))
  return (
    <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', alignItems: 'flex-start' }}>
      <PageMap {...props} />
      <div style={{ flex: '1 1 220px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ fontWeight: 800, fontSize: '18px' }}>{t(page.title)}</div>
        <div style={soft}>{t(page.text)}</div>
        <div style={{ fontSize: '12px', fontWeight: 700 }}>{t('lh.page.finds', { have: got.length, need: finds.length })}</div>
        {finds.map((f) =>
          saved.story.finds.includes(f.id) ? (
            <div key={f.id} style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              <div style={{ fontWeight: 700, fontSize: '14px' }}>📍 {t(f.title)}</div>
              <div style={{ fontSize: '13px', fontStyle: 'italic', lineHeight: 1.4 }}>{t(f.note)}</div>
            </div>
          ) : (
            <div key={f.id} style={{ fontSize: '14px', opacity: 0.55 }}>
              ❔ ???
            </div>
          ),
        )}
        {!got.length && <div style={soft}>{t('lh.page.unknown')}</div>}
        {props.opened('hints') && got.length < finds.length && <div style={soft}>{t('lh.page.hint')}</div>}
        {page.reward && (
          <div style={soft}>
            {saved.story.pages.includes(page.id) ? '✓ ' : ''}
            {t('lh.reward', { what: props.rewardText(page.reward) })}
          </div>
        )}
      </div>
    </div>
  )
}

/** The island's picture with the page's pins over it, in the canvas: the whole island, also from the phone in a room. */
export function drawMap(c: HTMLCanvasElement, { api, cfg, state, opened, here }: Pick<Props, 'api' | 'cfg' | 'state' | 'opened'> & { here: FindDef[] }): void {
  const saved = state.value
  const island = api.services.find('minimap:island')
  if (!island) return
  const g = c.getContext('2d')!
  const W = c.width
  const sx = api.placement.sizeX
  const sz = api.placement.sizeZ
  const k = W / Math.max(sx, sz)
  g.fillStyle = '#7fcde6'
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
    g.lineWidth = 2
    g.strokeStyle = '#fffaf0'
    g.stroke()
  }
  const lh = saved.sites.lighthouse
  if (lh) dot(lh.x + 0.5, lh.z + 0.5, 6, '#e46a5c')
  const ids = new Set(here.map((f) => f.id))
  for (const f of here) {
    const p = saved.sites.finds[f.id]
    if (p && saved.story.finds.includes(f.id)) dot(p.x + 0.5, p.z + 0.5, 5, '#5a7a9a')
  }
  if (opened('hints')) {
    g.setLineDash([5, 4])
    g.lineWidth = 2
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

/** The whole island, with the lighthouse, this page's finds (found: a pin) and hint circles for the rest. */
function PageMap(props: Props & { page: PageDef; here: FindDef[] }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const saved = props.state.value
  const size = Math.min(260, Math.floor(window.innerWidth * 0.8))
  useEffect(() => {
    if (ref.current) drawMap(ref.current, props)
  }, [props.page.id, saved])
  const ratio = Math.min(2, window.devicePixelRatio || 1)
  return (
    <canvas
      ref={ref}
      width={size * ratio}
      height={size * ratio}
      style={{ width: `${size}px`, height: `${size}px`, borderRadius: '18px', boxShadow: 'inset 0 0 0 3px #fffaf0', flex: '0 0 auto' }}
    />
  )
}
