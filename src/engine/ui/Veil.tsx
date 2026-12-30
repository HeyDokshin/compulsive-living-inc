import { Button } from './Button'
import { AnyIcon } from './Icon'

/** What the veil over a loading place says; `asks`: the place did not come, and one of these can be done. */
export interface VeilState {
  title: string
  icon: string
  key: number
  leaving: boolean
  ms: number
  asks?: { text: string; choices: readonly string[]; choose(n: number): void }
}

/** The loading veil: a circle closes over the screen, the place's name bobs in the middle, dots go round. */
export function Loading({ veil }: { veil: VeilState }) {
  return (
    <div key={veil.key} class={`cl-loading${veil.leaving ? ' leaving' : ''}`} style={{ '--cl-veil-ms': `${veil.ms}ms` }} aria-live="polite">
      <div class="cl-loading-card">
        <div class="cl-loading-icon">
          <AnyIcon value={veil.icon} size={76} />
        </div>
        <div class="cl-loading-title">{veil.title}</div>
        {veil.asks ? (
          <div class="cl-loading-asks" role="alertdialog" aria-label={veil.asks.text}>
            <p>{veil.asks.text}</p>
            {veil.asks.choices.map((name, n) => (
              <Button key={name} secondary={n > 0} onClick={() => veil.asks!.choose(n)}>
                {name}
              </Button>
            ))}
          </div>
        ) : (
          <div class="cl-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
        )}
      </div>
    </div>
  )
}
