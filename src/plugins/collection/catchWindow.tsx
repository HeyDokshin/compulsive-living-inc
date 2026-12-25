import { locale, t, registerStrings, ui, useState, useEffect, type PluginApi } from '@sdk'
import { windowId, type CatchFlow, type Shot } from './catchFlow'
import { CatchPreview } from './catchPreview'
import names from './fishNames.en.json'
registerStrings('en', names)
const l = (ru: string, en: string) => (locale.value === 'en' ? en : ru)

export function installCatchWindow(api: PluginApi, flow: CatchFlow) {
  // the catch is shown alone on the screen
  let shown: (() => void) | null = null
  api.events.on('ui:opened', ({ id }) => {
    if (id === windowId) shown = api.control.hold('collection:catch', { hideHud: true })
  })
  api.events.on('ui:closed', ({ id }) => {
    if (id === windowId) shown = shown?.() ?? null
  })
  api.ui.window({
    id: windowId,
    title: 'Улов',
    bare: true,
    closable: false,
    closeOnBackdrop: false,
    onBack: flow.back,
    component: () => {
      const s = flow.current.value
      if (!s) return null
      return (
        <section class={'catch-shot ' + s.page}>
          <style>{style}</style>
          <div class="catch-stage">
            <span>{s.page === 'discovery' ? l('Новый вид!', 'New species!') : l('Карманы полны', 'Pockets full')}</span>
            <CatchPreview key={s.fish.id} api={api} fish={s.fish} />
            <h2>{t(s.fish.name)}</h2>
          </div>
          <div class="catch-note" key={s.page}>
            <Actions api={api} flow={flow} s={s} />
          </div>
        </section>
      )
    },
  })
}
function Actions({ api, flow, s }: { api: PluginApi; flow: CatchFlow; s: Shot }) {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), s.page === 'discovery' ? 850 : 270)
    return () => clearTimeout(timer)
  }, [s])
  const back = (
    <ui.Button secondary onClick={flow.back}>
      {l('Назад', 'Back')}
    </ui.Button>
  )
  const name = (id: string) => t(api.registry('items').get(id)?.name ?? id)
  switch (s.page) {
    case 'discovery':
      return (
        <>
          <p>{l('Такая рыба попалась впервые!', 'Your first catch of this species!')}</p>
          <ui.Button disabled={!ready} onClick={() => flow.keep(s)}>
            {l('Дальше', 'Continue')}
          </ui.Button>
        </>
      )
    case 'full':
      return (
        <>
          <p>{l('Что сделать с уловом?', 'What would you like to do with your catch?')}</p>
          <ui.Button disabled={!ready} onClick={() => flow.keep(s)}>
            {l('Оставить и заменить предмет', 'Keep and swap an item')}
          </ui.Button>
          <ui.Button secondary disabled={!ready} onClick={() => flow.release(s)}>
            {l('Отпустить рыбу', 'Release fish')}
          </ui.Button>
        </>
      )
    case 'release':
      return (
        <>
          <p>
            {l('Отпустить рыбу обратно в воду?', 'Release this fish back into the water?')}{' '}
            {s.first && l('Запись останется в энциклопедии.', 'Your discovery will stay in the encyclopedia.')}
          </p>
          {back}
          <ui.Button disabled={!ready} onClick={() => flow.release(s)}>
            {l('Отпустить', 'Release')}
          </ui.Button>
        </>
      )
    case 'pockets': {
      const inv = api.services.get('items:inventory')
      void inv.version.value
      const bag = inv.of(s.actor)
      return (
        <>
          <p>{l('Что положить рядом с собой?', 'Which item should go on the ground beside you?')}</p>
          <div class="catch-grid">
            {bag?.slots.map(
              (slot, i) =>
                slot && (
                  <button type="button" key={i} disabled={!ready} onClick={() => flow.select(s, i)}>
                    <ui.AsyncIcon src={api.ui.itemIcon(slot.id)} size={34} />
                    <span>
                      {name(slot.id)} ×{slot.count}
                      {bag.equipped === i && l(' (в руках)', ' (held)')}
                    </span>
                  </button>
                ),
            )}
          </div>
          {back}
        </>
      )
    }
    case 'swap':
      return (
        <>
          <p>
            {l('Положить рядом с собой', 'Place beside you')}{' '}
            <strong>
              {name(s.choice.stack.id)} ×{s.choice.count}
            </strong>{' '}
            {l('и забрать рыбу?', 'and keep the fish?')}
          </p>
          {back}
          <ui.Button disabled={!ready} onClick={() => flow.swap(s)}>
            {l('Заменить', 'Swap')}
          </ui.Button>
        </>
      )
  }
}
const style = `
.catch-shot{width:min(510px,90vw);max-height:calc(88 * var(--ui-vh));overflow:auto;border-radius:32px;background:#fff9e7;color:#443925;text-align:center;box-shadow:0 18px 50px #092a3955}
.catch-stage{padding:22px 18px 16px;color:#fffce6;background:radial-gradient(ellipse at 50% 60%,#389b95,#145761 85%);position:relative;overflow:hidden}
.catch-shot:not(.discovery) .catch-stage{background:radial-gradient(ellipse at 50% 20%,#448b99,#264264)}
.catch-shot:not(.discovery) .catch-stage:before{background:repeating-radial-gradient(ellipse at center,#d9f5ff25 0 1px,transparent 2px 30px);animation:catch-in .36s ease-out}
.catch-stage:before{content:'';position:absolute;inset:-70%;background:repeating-conic-gradient(#ffe49518 0deg 7deg,transparent 7deg 22.5deg);animation:catch-rays 36s linear infinite}
.catch-stage>span{display:inline-block;position:relative;background:#ffe497;color:#614329;font-size:16px;padding:6px 20px;border-radius:24px;font-weight:800}
.catch-stage h2{position:relative;margin:4px 0;font-size:clamp(22px,4vw,32px);line-height:1.1;color:inherit}
.catch-model{height:min(18vh,126px);display:grid;place-items:center;position:relative;transition:height .36s}
.discovery .catch-model{height:min(34vh,230px)}
.catch-model canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 10px 5px #092b3845)}
.catch-note{display:flex;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap;padding:18px 20px 24px;animation:catch-in .3s ease-out}
.catch-note p{margin:0 0 6px;width:100%;font-size:17px}
.catch-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));width:100%;gap:6px;max-height:calc(30 * var(--ui-vh));overflow:auto;padding:5px}
.catch-grid button{display:flex;align-items:center;gap:8px;text-align:left;border:0;border-radius:14px;background:#eee6d0;color:inherit;cursor:pointer;padding:6px;font:inherit;font-size:14px}
.catch-grid button:hover,.catch-grid button:focus{background:#ffdf85}
@keyframes catch-rays{to{transform:rotate(360deg)}}
@keyframes catch-in{from{opacity:0;transform:translateY(12px)}}
@media(prefers-reduced-motion:reduce){.catch-stage:before,.catch-shot:not(.discovery) .catch-stage:before,.catch-note{animation:none}.catch-model{transition:none}}
`
