import { signal } from '@preact/signals'

/** What the browser offers for installing (Chrome, Edge, Android); see `beforeinstallprompt`. */
interface InstallPrompt extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/** The browser will install the game as an app on request (the title screen shows a button). */
export const installOffer = signal<InstallPrompt | null>(null)

/**
 * Played from its page (http/https): link the app manifest and icons and start the service worker
 * that keeps a copy for playing without a network. The one-file game opened from disk does nothing
 * here (those files are not next to it, and browsers don't allow either for files).
 */
export function setupInstall(): void {
  if (!/^https?:$/.test(location.protocol)) return
  const head = document.head
  const add = (tag: string, attrs: Record<string, string>) => {
    const el = document.createElement(tag)
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    head.appendChild(el)
  }
  add('link', { rel: 'manifest', href: 'manifest.webmanifest' })
  add('link', { rel: 'icon', type: 'image/png', href: 'icon-192.png' })
  add('link', { rel: 'apple-touch-icon', href: 'icon-192.png' })
  add('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' })
  add('meta', { name: 'mobile-web-app-capable', content: 'yes' })
  add('meta', { name: 'apple-mobile-web-app-title', content: 'Compulsive Living' })
  add('meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' })
  fitStandalone()
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {}) // no copy: plays online as before
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault() // our own button on the title screen instead of the browser's banner
    installOffer.value = e as InstallPrompt
  })
  window.addEventListener('appinstalled', () => (installOffer.value = null))
}

/**
 * An installed iPhone app always fills its screen, but under its see-through status bar iOS lays fixed
 * layers out shorter than the screen by the bar (the game ended that far above the bottom edge, the
 * page's background showing below) — while the window's own sizes can say the whole screen. So the
 * game takes the screen's height outright: iOS reports the screen upright, whichever way it is held.
 */
export function appHeight(screenWidth: number, screenHeight: number, landscape: boolean): number {
  return landscape ? Math.min(screenWidth, screenHeight) : Math.max(screenWidth, screenHeight)
}

/** Played as an app installed from Safari's Home Screen (iPhone, iPad). */
function iosApp(): boolean {
  if ((navigator as { standalone?: boolean }).standalone === true) return true
  return /iP(hone|ad|od)/.test(navigator.userAgent) && matchMedia('(display-mode: standalone)').matches
}

/** Fit the game to the whole screen of an installed iPhone app (`appHeight`), whichever way it is held. */
function fitStandalone(): void {
  if (!iosApp()) return
  const root = document.documentElement
  const landscape = matchMedia('(orientation: landscape)')
  const fit = () => {
    const h = Math.max(appHeight(screen.width, screen.height, landscape.matches), window.innerHeight, document.documentElement.clientHeight)
    root.style.setProperty('--cl-app-h', `${h}px`)
  }
  root.dataset.fullHeight = ''
  fit()
  landscape.addEventListener('change', fit)
  window.addEventListener('resize', fit)
}

/**
 * The page is playing: the models it has not needed yet come in the background, so that the whole game is there without
 * a network the next time (tools/pwa.ts). Not where the player saves traffic.
 */
export function keepForOffline(): void {
  if (!('serviceWorker' in navigator) || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return
  const worker = navigator.serviceWorker
  void worker.ready.then((r) => r.active?.postMessage('keep'))
  // (after a release the page is served by the old one at first: the new one knows the new models)
  worker.addEventListener('controllerchange', () => worker.controller?.postMessage('keep'))
}

/** Ask the browser to install the game (from a click). */
export async function install(): Promise<void> {
  const offer = installOffer.value
  if (!offer) return
  installOffer.value = null // each offer can be used once
  await offer.prompt()
}
