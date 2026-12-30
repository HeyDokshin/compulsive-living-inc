/** The night of the lighthouse on the screen: the bars of a film, the dusk while the light is out, and the dark that covers a change of places. */
import type { Signal } from '@sdk'
import type { Lights } from './night'

/** As high as those of a close-up (`cutscene`): the picture keeps its shape from one to the other. */
const BARS = 'calc(8.5 * var(--ui-vh))'
const CSS = `
:root:root { --cl-bars: ${BARS}; }
.cl-night-bars > * { position: absolute; left: 0; right: 0; height: ${BARS}; background: #120d14; }
.cl-night-bars > :first-child { top: 0; } .cl-night-bars > :last-child { bottom: 0; }
`
const VEIL = `
.cl-night-dusk { position: absolute; inset: 0; pointer-events: none; background: radial-gradient(rgba(9, 8, 38, .5), rgba(7, 6, 28, .72)); opacity: 0; transition: opacity .8s ease; }
.cl-night-dusk[data-on] { opacity: 1; }
/* (the glass of what is said shows the dusk behind it: dark words want a paler one) */
.cl-ui:has(.cl-night-dusk[data-on]) .cl-scene .cl-dialogue { background: rgba(250, 246, 255, .84); }
.cl-night-dark { position: absolute; inset: 0; background: #0b0910; pointer-events: none; animation: cl-night-out .9s ease-in both; }
.cl-night-dark[data-in] { animation: cl-night-in .45s ease-out both; }
@keyframes cl-night-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes cl-night-out { from { opacity: 1; } to { opacity: 0; visibility: hidden; } }
`
/** The first night of this page has begun: nothing of it is on the screen before. */
let shown = false

export function Dark({ veil, running, lights }: { veil: Signal<'in' | 'out'>; running: Signal<boolean>; lights: Signal<Lights | null> }) {
  const on = veil.value === 'in'
  if (!running.value && !shown) return null
  shown = true
  return (
    <>
      <style>{VEIL}</style>
      <div class="cl-night-dusk" data-on={lights.value?.lit === false || undefined} />
      {running.value && !on && (
        <div class="cl-night-bars">
          <style>{CSS}</style>
          <i />
          <i />
        </div>
      )}
      <div key={veil.value} class="cl-night-dark" data-in={on || undefined} />
    </>
  )
}
