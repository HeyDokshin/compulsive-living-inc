/**
 * The credits of the finale, over the living island: they roll by themselves and stop at their last words, or are turned
 * page by page where motion is reduced. Left at any moment; opened again from the atlas.
 */
import { t, ui, useEffect, useMemo, useState, type PluginApi, type Signal } from '@sdk'
import { creditsOf, secondsOf, type Deeds, type Guest, type Page } from './creditsText'
import type { Saved } from './defs'
import { tunePlayer } from './nightTune'

const WINDOW = 'lighthouse:credits'
/** Seconds the reward's toasts have the screen to themselves. */
const LATE = 3.4
/** So many guests fit a phone's screen when the pages are turned by hand. */
const GUESTS = 4

const CSS = `
/* the window is the whole screen, and stays so while it comes and goes (its usual pop is a transform: what is fixed in it would shrink to it) */
.cl-backdrop > .cl-bare:has(> .cl-credits) { position: absolute; inset: 0; animation: none; }
.cl-backdrop.leaving > .cl-bare:has(> .cl-credits) { animation: cl-fade-out .22s ease-in forwards; }
/* what a gamepad's buttons do is said in the same corner */
.cl-ui[data-device='gamepad'] .cl-credits-foot { bottom: calc(max(14px, env(safe-area-inset-bottom)) + 52px); }
.cl-credits { position: fixed; inset: 0; overflow: hidden; color: #fff; font: 700 18px/1.45 var(--ui-font); text-align: center;
  background: linear-gradient(rgba(14, 12, 30, .78), rgba(14, 12, 30, .62) 45%, rgba(14, 12, 30, .82)); text-shadow: 0 1px 10px rgba(10, 8, 24, .7); animation: cl-credits-in 1.2s ease-out both; }
@keyframes cl-credits-in { from { opacity: 0; } }
/* right after the night: what it has given is said first, in the toasts */
.cl-credits[data-late] :is(.cl-credits-roll, .cl-credits-foot) { animation-delay: ${LATE}s; }
.cl-credits[data-late] .cl-credits-page:first-child { animation: cl-credits-in 1.4s ${LATE}s both; }
.cl-credits-roll { position: absolute; left: 0; right: 0; top: 0; animation: cl-credits-roll linear 3s both; }
@keyframes cl-credits-roll { from { top: 0; transform: none; } to { top: 100%; transform: translateY(-100%); } }
.cl-credits-page { box-sizing: border-box; min-height: calc(62 * var(--ui-vh)); padding: 28px 24px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; }
.cl-credits-page[data-whole] { min-height: calc(100 * var(--ui-vh)); }
.cl-credits h2 { margin: 0; font: 900 clamp(30px, 5.6vw, 58px)/1.1 var(--ui-font); }
.cl-credits h3 { margin: 0; font: 800 15px var(--ui-font); letter-spacing: .22em; text-transform: uppercase; opacity: .85; }
.cl-credits p { margin: 0; max-width: 34em; }
.cl-credits-guests { display: flex; flex-wrap: wrap; justify-content: center; gap: 18px 26px; width: min(920px, 100%); text-align: left; }
.cl-credits-guest { width: 280px; display: flex; align-items: center; gap: 14px; }
.cl-credits-guest img, .cl-credits-guest i { flex: none; width: 74px; height: 74px; border-radius: 50%; background: rgba(255, 255, 255, .16); object-fit: cover; }
.cl-credits-deeds { display: grid; gap: 8px; font-size: 21px; }
.cl-credits-foot { position: absolute; right: max(18px, env(safe-area-inset-right)); bottom: max(18px, env(safe-area-inset-bottom)); display: flex; gap: 10px; }
`

function Face({ api, id }: { api: PluginApi; id: string }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    let here = true
    void api.services
      .find('villagers:bond')
      ?.face(id, 148)
      .then((url) => here && setSrc(url))
      .catch(() => {})
    return () => void (here = false)
  }, [id])
  return src ? <img src={src} alt="" /> : <i />
}

function Guests({ api, title, guests, line }: { api: PluginApi; title: string; guests: Guest[]; line: string }) {
  return (
    <>
      <h3>{t(title)}</h3>
      <div class="cl-credits-guests">
        {guests.map((g) => (
          <div class="cl-credits-guest" key={g.id}>
            <Face api={api} id={g.id} />
            <span>{t(line, { name: g.name, brings: g.brings })}</span>
          </div>
        ))}
      </div>
    </>
  )
}

function PageView({ api, page }: { api: PluginApi; page: Page }) {
  switch (page.kind) {
    case 'title':
      return (
        <>
          <h3>{t('lh.credits.night')}</h3>
          <h2>{page.island}</h2>
          <p>{t('lh.credits.keeper', { name: page.keeper })}</p>
        </>
      )
    case 'guests':
      return <Guests api={api} title="lh.credits.came" guests={page.guests} line="lh.credits.brings" />
    case 'afar':
      return <Guests api={api} title="lh.credits.afar" guests={page.guests} line="lh.credits.sends" />
    case 'deeds':
      return (
        <>
          <h3>{t('lh.credits.together')}</h3>
          <div class="cl-credits-deeds">
            {page.deeds.map((d) => (
              <span key={d.text}>{t(d.text, { count: d.count })}</span>
            ))}
          </div>
        </>
      )
    case 'author':
      return (
        <>
          <h3>{t('lh.credits.author')}</h3>
          <h2>{page.name}</h2>
        </>
      )
    case 'end':
      return (
        <>
          <h2>{t('lh.credits.lit')}</h2>
          <p>{t('lh.credits.yours')}</p>
        </>
      )
  }
}

/** `still`: turned by hand, a page at a time. `late`: they begin once the night's reward has been read. */
export function Credits({ api, pages, still, late, close }: { api: PluginApi; pages: readonly Page[]; still: boolean; late: boolean; close: () => void }) {
  const [at, setAt] = useState(0)
  const last = at >= pages.length - 1
  const seconds = pages.reduce((n, p) => n + secondsOf(p), 0)
  const page = (p: Page, i: number) => (
    <section class="cl-credits-page" key={i} data-whole={still || i === 0 || i === pages.length - 1 || undefined}>
      <PageView api={api} page={p} />
    </section>
  )
  return (
    <div class="cl-credits" data-late={(late && at === 0) || undefined}>
      <style>{CSS}</style>
      {still ? (
        page(pages[at]!, at)
      ) : (
        <div class="cl-credits-roll" style={{ animationDuration: `${seconds}s` }}>
          {pages.map(page)}
        </div>
      )}
      <div class="cl-credits-foot">
        {still && !last && <ui.Button onClick={() => setAt(at + 1)}>{t('lh.credits.next')}</ui.Button>}
        <ui.Button onClick={close}>{t('lh.credits.close')}</ui.Button>
      </div>
    </div>
  )
}

/** Is motion reduced on this device? */
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

export function setupCredits(api: PluginApi, d: { state: Signal<Saved>; author: string }) {
  const deeds = (): Deeds => [
    [
      'lh.credits.projects',
      api.services
        .find('projects:progress')
        ?.all()
        .filter((p) => p.done).length ?? 0,
    ],
    ['lh.credits.museum', api.services.find('museum:donations')?.count() ?? 0],
    ['lh.credits.stories', api.services.find('stories:archive')?.ended().length ?? 0],
    ['lh.credits.stars', api.services.find('rating:island')?.now().stars ?? 0],
  ]
  const pages = (still: boolean) => {
    const bond = api.services.find('villagers:bond')
    const guests = api.findRegistry('lighthouse:guests')?.all() ?? []
    return creditsOf({
      island: api.session.name,
      keeper: api.session.player || t('друг'),
      author: d.author,
      guests: d.state.value.guests,
      about: (id) => {
        const name = bond?.def(id)?.name
        return name ? { name: t(name), brings: t(guests.find((g) => g.villager === id)?.brings ?? 'lh.g.any.brings') } : null
      },
      deeds: deeds(),
      perPage: still ? GUESTS : undefined,
    })
  }
  api.ui.window({
    id: WINDOW,
    title: 'lh.credits',
    bare: true,
    closeOnBackdrop: false,
    component: () => <Told />,
  })
  /** (told once a showing: what the island goes on doing behind them changes none of it) */
  function Told() {
    const still = useMemo(reduced, [])
    const all = useMemo(() => pages(still), [])
    return <Credits api={api} pages={all} still={still} late={late} close={() => api.ui.close()} />
  }
  let late = false
  let give: (() => void) | null = null
  const over = () => {
    give?.()
    give = null
  }
  api.events.on('ui:closed', ({ id }) => void (id === WINDOW && over()))
  api.onDispose(over)
  const play = tunePlayer(api.audio)
  api.systems.add({ id: 'creditsTune', phase: 'frame', run: () => play(give !== null) })
  return {
    /** `after`: the night has only just been. */
    open(after = false): void {
      over()
      late = after
      const music = api.services.find('ambience:music')?.hush()
      const hud = api.control.hold(WINDOW, { controls: true, hideHud: true })
      give = () => {
        music?.()
        hud()
      }
      api.ui.open(WINDOW)
    },
  }
}
