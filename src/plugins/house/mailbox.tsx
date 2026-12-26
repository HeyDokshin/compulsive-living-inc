/** The mailbox window: the house and its loan, the next house and the basement, and the way to the letters. */
import { formatNumber, type PluginApi, type ReadonlySignal, t, ui, registerStrings, useState } from '@sdk'
import type { HouseState, LevelDef } from './index'
import { payment } from './room'
import english from './house.en.json'

// English under the Russian text: the levels of the house, its wallpaper and floors
registerStrings('en', english)

interface Props {
  api: PluginApi
  state: ReadonlySignal<HouseState>
  set: (p: Partial<HouseState>) => void
  levelDef: (n?: number) => LevelDef | undefined
}

export function setupMailbox(api: PluginApi, d: Omit<Props, 'api'>): void {
  api.ui.window({ id: 'house:mailbox', title: 'Почтовый ящик', sheet: 'full', component: () => <Mailbox api={api} {...d} /> })
}

/** Pictures of the houses (px). */
const LARGE = 640
const SMALL = 96
/** What is offered to be paid at once. */
const PARTS = [1000, 10000]

type Part = 'home' | 'next' | 'cellar' | 'letters'

function Mailbox({ api, state, set, levelDef }: Props) {
  const s = state.value
  const wallet = api.services.get('economy:wallet')
  const bells = wallet.bells.value
  const cur = levelDef(s.level)
  const next = levelDef(s.level + 1)
  const cellar = s.basement ? undefined : cur?.basement
  const mail = api.services.find('mail:box')
  mail?.letters.value // re-render when letters come
  const [chosen, setChosen] = useState<Part>('home')
  const busy = s.readyDay >= 0
  const pay = (want: number) => {
    const n = payment(want, s.debt, bells)
    if (!n || !wallet.spend(n)) return
    set({ debt: s.debt - n })
    api.audio.play('economy:coins')
    if (s.debt - n === 0) api.ui.notify(t('Кредит выплачен полностью! Теперь дом можно расширить.'), { icon: '🏠' })
  }
  const order = (cost: number, digging: boolean) => {
    if (s.debt > 0 || busy) return
    set({ debt: cost, readyDay: api.time.dayIndex + 1, ...(digging ? { digging } : {}) })
    api.audio.play('ui:pop')
    setChosen('home')
  }
  const size = (r?: { w: number; d: number }) => t('Комната {w} × {d}', { w: r?.w ?? '?', d: r?.d ?? '?' })
  const house = (l: LevelDef | undefined, px: number, size: number) => <ui.AsyncIcon src={l ? api.ui.modelIcon(l.model, px, 'front') : undefined} size={size} />
  const letters = () => api.ui.open('mail:letters')
  const small = Math.min(PARTS[0]!, s.debt, bells)
  const uses: Record<Part, [string, () => void] | null> = {
    home: small > 0 ? [t('Внести {n}', { n: formatNumber(small) }), () => pay(small)] : null,
    next: next && !busy && !s.debt ? [t('Расширить'), () => order(next.cost, false)] : null,
    cellar: cellar && !busy && !s.debt ? [t('Выкопать'), () => order(cellar.cost, true)] : null,
    letters: [t('Открыть письма'), letters],
  }
  const use = uses[chosen]
  ui.useActions([!!use && { button: 'go', label: use[0] }])
  const row = (id: Part, r: Pick<Parameters<typeof ui.Row>[0], 'icon' | 'name' | 'note' | 'mark' | 'end' | 'dim'>) => (
    <ui.Row key={id} {...r} chosen={chosen === id} onChoose={() => setChosen(id)} onUse={uses[id]?.[1]} />
  )
  const price = (n: number) => (
    <span class="num">
      <ui.Coins value={n} size={24} />
    </span>
  )
  const waits = s.debt > 0 && t('Сначала выплатите текущий кредит.')
  const terms = t('Процентов нет, сроков тоже — платите, когда удобно.')
  return (
    <>
      <ui.Heading>{t('Почтовый ящик')}</ui.Heading>
      <ui.Columns>
        <ui.Frame grow={1.25}>
          <ui.List label={t('Почтовый ящик')}>
            {row('home', {
              icon: house(cur, SMALL, 44),
              name: t(cur?.name ?? 'Дом'),
              note: s.debt > 0 ? t('Кредит за дом') : size(cur?.room),
              end: s.debt > 0 && price(s.debt),
            })}
            {next &&
              row('next', {
                icon: house(next, SMALL, 44),
                name: t(next.name),
                note: busy && !s.digging ? t('Строители работают, будет к утру') : t('Следующий дом'),
                dim: s.debt > 0 && !busy,
                end: !busy && price(next.cost),
              })}
            {cellar &&
              row('cellar', {
                icon: <ui.Icon name="lantern" size={34} />,
                name: t('Подвал'),
                note: busy && s.digging ? t('Строители работают, будет к утру') : size(cellar),
                dim: s.debt > 0 && !busy,
                end: !busy && price(cellar.cost),
              })}
            {mail &&
              row('letters', {
                icon: <ui.Icon name="letter" size={34} />,
                name: t('Письма'),
                mark: mail.waiting() > 0 && <ui.Badge hot>{mail.waiting()}</ui.Badge>,
              })}
          </ui.List>
        </ui.Frame>
        <ui.Frame sunk>
          {chosen === 'letters' ? (
            <ui.Look
              picture={<ui.Icon name="letter" size={170} />}
              name={t('Письма')}
              text={mail?.waiting() ? t('Непрочитанных: {n}', { n: mail.waiting() }) : t('Всё прочитано.')}
            >
              <ui.Button onClick={letters}>{t('Открыть письма')}</ui.Button>
            </ui.Look>
          ) : chosen === 'cellar' && cellar ? (
            <ui.Look picture={<ui.Icon name="lantern" size={170} />} name={t('Подвал')} text={`${size(cellar)}. ${waits || terms}`}>
              {!busy && (
                <ui.Button disabled={s.debt > 0} onClick={() => order(cellar.cost, true)}>
                  {t('Выкопать')} · <ui.Coins value={cellar.cost} />
                </ui.Button>
              )}
            </ui.Look>
          ) : chosen === 'next' && next ? (
            <ui.Look
              picture={house(next, LARGE, 460)}
              name={t(next.name)}
              text={`${size(next.room)}. ${busy ? t('Строители работают, будет к утру') : waits || terms}`}
            >
              {!busy && (
                <ui.Button disabled={s.debt > 0} onClick={() => order(next.cost, false)}>
                  {t('Расширить')} · <ui.Coins value={next.cost} />
                </ui.Button>
              )}
            </ui.Look>
          ) : (
            <ui.Look
              picture={house(cur, LARGE, 460)}
              name={t(cur?.name ?? 'Дом')}
              text={s.debt > 0 ? terms : next ? size(cur?.room) : t('Это самый большой дом. Обставляйте!')}
            >
              {s.debt > 0 && (
                <>
                  <span class="cl-purse">
                    <ui.Badge>
                      {t('Осталось')} <ui.Coins value={s.debt} size={18} />
                    </ui.Badge>
                    <ui.Badge>
                      {t('В кошельке')} <ui.Coins value={bells} size={18} />
                    </ui.Badge>
                  </span>
                  <span class="cl-purse">
                    {PARTS.filter((n) => n < Math.min(s.debt, bells)).map((n) => (
                      <ui.Button key={n} secondary onClick={() => pay(n)}>
                        {t('Внести {n}', { n: formatNumber(n) })}
                      </ui.Button>
                    ))}
                    <ui.Button disabled={bells < 1} onClick={() => pay(s.debt)}>
                      {t(bells < s.debt ? 'Внести всё, что есть' : 'Выплатить целиком')}
                    </ui.Button>
                  </span>
                </>
              )}
            </ui.Look>
          )}
        </ui.Frame>
      </ui.Columns>
    </>
  )
}
