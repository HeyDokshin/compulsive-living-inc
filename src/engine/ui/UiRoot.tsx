/** What the UI host draws (UiHost.tsx holds what there is; this puts it on the screen). */
import { useEffect } from 'preact/hooks'
import { keyCodeOf } from '../input/Input'
import { useGlass } from './glass'
import { followMouse } from './hover'
import { AnyIcon, withIcons } from './Icon'
import { PadHints } from './PadHints'
import { PadKeyboard } from './PadKeyboard'
import { NAV } from './focus'
import { UI_SLOTS } from './slots'
import { toastParts, type ToastEntry } from './toasts'
import type { UiHost } from './UiHost'
import { WindowLayer } from './WindowLayer'

function HudSlots({ host }: { host: UiHost }) {
  const entries = host.allEntries
  return (
    <>
      {UI_SLOTS.map((slot) => (
        <div key={slot} class={`cl-slot cl-slot-${slot}`}>
          {entries
            .filter((e) => e.slot === slot)
            .map((e) => (
              <e.component key={e.key} />
            ))}
        </div>
      ))}
    </>
  )
}

function KeyboardLayer({ host }: { host: UiHost }) {
  return host.keyboard.value ? <PadKeyboard field={host.keyboard.value} onDone={() => host.endTyping()} /> : null
}

function LoadingLayer({ host }: { host: UiHost }) {
  return host.loading.value ? <Loading veil={host.loading.value} /> : null
}

function Toast({ toast: t }: { toast: ToastEntry }) {
  const glass = useGlass()
  const { words, icon } = toastParts(t)
  return (
    <div class={`cl-toast cl-lg${t.leaving ? ' leaving' : ''}`} ref={glass} role="status">
      {icon && (
        <span class="cl-toast-icon">
          <AnyIcon value={icon} size={30} />
        </span>
      )}
      <span>{withIcons(words)}</span>
    </div>
  )
}

function ToastLayer({ host }: { host: UiHost }) {
  return (
    <div class="cl-toasts">
      {host.toasts.value
        .filter((t) => t.since !== undefined)
        .map((t) => (
          // (said again: it comes out anew)
          <Toast key={`${t.key}:${t.since}`} toast={t} />
        ))}
    </div>
  )
}

/** Everything there is on the screen: the title alone, or the HUD, the open window, toasts. Keys go to the host first. */
export function UiRoot({ host }: { host: UiHost }) {
  const cover = host.cover.value
  useEffect(followMouse, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.repeat || host.keyCapture.value) return
      if (!e.isComposing && host.escape(e.target as HTMLElement | null)) e.stopImmediatePropagation()
    }
    const onNav = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || host.keyCapture.value) return
      const code = keyCodeOf(e)
      // the browser's own way around (in the pockets it is the key that closes them)
      if (code === 'Tab' && host.tabMoves) return e.stopImmediatePropagation()
      if (e.repeat && !(code in NAV)) return
      if (!host.navigate(code)) return
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    const onClick = (e: PointerEvent) => {
      const at = e.target as HTMLElement | null
      if (at?.closest?.('.cl-ui')) host.feel.pressed(at)
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('keydown', onNav, true)
    window.addEventListener('pointerdown', onClick, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('keydown', onNav, true)
      window.removeEventListener('pointerdown', onClick, true)
    }
  }, [host])
  if (cover)
    return (
      <>
        <cover.component />
        <PadHints host={host} />
        <KeyboardLayer host={host} />
      </>
    )
  return (
    <>
      <HudSlots host={host} />
      <WindowLayer host={host}>
        <PadHints host={host} />
      </WindowLayer>
      <KeyboardLayer host={host} />
      <LoadingLayer host={host} />
      <ToastLayer host={host} />
    </>
  )
}

/** The loading veil: a circle closes over the screen, the place's name bobs in the middle, dots go round. */
function Loading({ veil }: { veil: { title: string; icon: string; key: number; leaving: boolean; ms: number } }) {
  return (
    <div key={veil.key} class={`cl-loading${veil.leaving ? ' leaving' : ''}`} style={{ '--cl-veil-ms': `${veil.ms}ms` }} aria-live="polite">
      <div class="cl-loading-card">
        <div class="cl-loading-icon">
          <AnyIcon value={veil.icon} size={76} />
        </div>
        <div class="cl-loading-title">{veil.title}</div>
        <div class="cl-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      </div>
    </div>
  )
}
