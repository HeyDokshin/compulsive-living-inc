/** The night of the lighthouse on the screen: the bars of a film, the dusk while the light is out, and the dark that covers a change of places. */
import type { Signal } from '@sdk'
import type { Lights } from './night'

/** `share` of the screen each: as high as those of a close-up, so that the picture keeps its shape from one to the other. */
const bars = (share: number) => `
:root:root { --cl-bars: calc(${share * 100} * var(--ui-vh)); }
.cl-night-bars > * { position: absolute; left: 0; right: 0; height: var(--cl-bars); background: #120d14; }
.cl-night-bars > :first-child { top: 0; } .cl-night-bars > :last-child { bottom: 0; }
`
const VEIL = `
.cl-night-dusk { position: absolute; inset: 0; pointer-events: none; background: radial-gradient(rgba(9, 8, 38, .5), rgba(7, 6, 28, .72)); opacity: 0; transition: opacity .8s ease; }
.cl-night-dusk[data-on] { opacity: 1; }
/* (the glass of what is said shows the dusk behind it: dark words want a paler one) */
.cl-ui:has(.cl-night-dusk[data-on]) .cl-scene .cl-dialogue { background: rgba(250, 246, 255, .84); }
/* (as it is without the fades: with motion reduced there are none) */
.cl-night-dark { position: absolute; inset: 0; background: #0b0910; pointer-events: none; opacity: 0; animation: cl-night-out .9s ease-in; }
.cl-night-dark[data-in] { opacity: 1; animation: cl-night-in .45s ease-out; }
@keyframes cl-night-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes cl-night-out { from { opacity: 1; } to { opacity: 0; } }
`
/** `begun`: there is something to show, from the dark before the night till the dark after it is gone. */
export function Dark({
  veil,
  running,
  begun,
  lights,
  share,
}: {
  veil: Signal<'in' | 'out'>
  running: Signal<boolean>
  begun: Signal<boolean>
  lights: Signal<Lights | null>
  /** How high the bars of a close-up are (a share of the screen). */
  share: () => number
}) {
  const on = veil.value === 'in'
  if (!begun.value) return null
  return (
    <>
      <style>{VEIL}</style>
      <div class="cl-night-dusk" data-on={lights.value?.lit === false || undefined} />
      {running.value && !on && (
        <div class="cl-night-bars">
          <style>{bars(share())}</style>
          <i />
          <i />
        </div>
      )}
      <div key={veil.value} class="cl-night-dark" data-in={on || undefined} />
    </>
  )
}
