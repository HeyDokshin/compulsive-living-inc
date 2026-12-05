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
 * iOS, played as an installed app under its see-through status bar: the window can come out shorter
 * than the screen by the bar (the page starts under the bar and ends that far above the bottom edge,
 * the page's background showing below). The screen's height then, null when the window fills it.
 */
export function fullHeight(innerHeight: number, screenWidth: number, screenHeight: number): number | null {
  const long = Math.max(screenWidth, screenHeight)
  const short = Math.min(screenWidth, screenHeight)
  const screen = innerHeight > short ? long : short // which way up the phone is held
  const gap = screen - innerHeight
  return gap > 0 && gap <= MAX_BAR ? screen : null
}
/** The tallest status bar (with a notch or an island): a bigger gap is something else, left alone. */
const MAX_BAR = 80

/** Fit the game to the whole screen of an installed iPhone app (`fullHeight`), on every resize. */
function fitStandalone(): void {
  if (!(navigator as { standalone?: boolean }).standalone) return
  const root = document.documentElement
  const fit = () => {
    const h = fullHeight(window.innerHeight, screen.width, screen.height)
    if (h) {
      root.style.setProperty('--cl-app-h', `${h}px`)
      root.dataset.fullHeight = ''
    } else delete root.dataset.fullHeight
  }
  fit()
  window.addEventListener('resize', fit)
  window.addEventListener('orientationchange', () => setTimeout(fit, 300)) // the sizes settle after the turn
}

/** Ask the browser to install the game (from a click). */
export async function install(): Promise<void> {
  const offer = installOffer.value
  if (!offer) return
  installOffer.value = null // each offer can be used once
  await offer.prompt()
}
