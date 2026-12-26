/** The office's page of people: everyone who lives here, with their faces, and today's visitor. */
import { type PluginApi, signal, t, ui, useEffect, useState } from '@sdk'
import type { Desk } from './index'

const VISITOR = 'visitor'

/** Who is about to be asked to move away. */
const asked = signal<string | null>(null)
/** The way back while that is being asked is a no: true = it was. */
export const unask = (): boolean => !!asked.value && !(asked.value = null)

/** The answer that changes nothing has the focus from the start. */
const focusOn = (e: HTMLElement | null) => e?.querySelector('button')?.focus()

export function People({ api, desk, say }: { api: PluginApi; desk: Desk; say: (text: string) => void }) {
  const bond = api.services.get('villagers:bond')
  const office = api.services.get('villagers:office')
  const tourists = api.services.find('villagers:tourists')
  const here = tourists?.here() ?? null
  const queue = tourists?.queue() ?? []
  const ids = bond.ids()
  const nameOf = (id: string) => t(bond.def(id)?.name ?? id)
  const [chosen, setChosen] = useState(ids[0] ?? VISITOR)
  const asking = asked.value
  useEffect(() => () => void unask(), [])
  const move = (id: string) => {
    desk.marker(id)
    api.ui.close()
  }
  const invite = () => {
    const no = tourists!.invite()
    say(t(no ? `ad.tourist.${no}` : 'ad.tourist.stays'))
  }
  const id = ids.includes(chosen) ? chosen : null
  const leaving = id !== null && office.leaving(id) >= 0
  const keep = () => {
    office.keep(id!)
    say('')
  }
  ui.useActions(
    asking
      ? [{ button: 'back', label: t('ad.confirm.no') }]
      : id
        ? [
            { button: 'go', label: t('ad.people.move') },
            {
              button: 'x',
              key: 'KeyF',
              icon: leaving ? 'heart' : 'bag',
              label: t(leaving ? 'ad.people.keep' : 'ad.people.ask'),
              run: leaving ? keep : () => void (asked.value = id),
            },
          ]
        : [!!here && { button: 'go', label: t('ad.tourist.invite') }],
  )
  const face = (who: string, size: number) => <ui.AsyncIcon src={bond.face(who, 160)} size={size} />
  if (asking)
    return (
      <ui.Frame sunk>
        <ui.Look picture={face(asking, 220)} name={nameOf(asking)} text={t('ad.confirm', { name: nameOf(asking) })}>
          <div class="cl-foot" data-confirm={asking} ref={focusOn}>
            <ui.Button secondary onClick={unask}>
              {t('ad.confirm.no')}
            </ui.Button>
            <ui.Button
              onClick={() => {
                office.askToLeave(asking)
                unask()
                say('')
              }}
            >
              {t('ad.confirm.yes')}
            </ui.Button>
          </div>
        </ui.Look>
      </ui.Frame>
    )
  return (
    <ui.Frame>
      <ui.List label={t('ad.tab.people')}>
        {ids.map((who) => (
          <ui.Row
            key={who}
            icon={face(who, 62)}
            name={nameOf(who)}
            note={office.leaving(who) >= 0 ? t('ad.people.leaving') : t(office.inTent(who) ? 'ad.homes.tent' : 'ad.homes.house')}
            mark={<ui.Hearts value={bond.get(who)?.hearts ?? 0} size={19} />}
            chosen={who === chosen}
            onChoose={() => setChosen(who)}
            onUse={() => move(who)}
          />
        ))}
        <h3>{t('ad.tourists')}</h3>
        {here ? (
          <ui.Row
            icon={face(here, 62)}
            name={nameOf(here)}
            note={queue.length > 0 && t('ad.tourist.next', { names: queue.map(nameOf).join(', ') })}
            chosen={!id}
            onChoose={() => setChosen(VISITOR)}
            onUse={invite}
          />
        ) : (
          <p class="cl-ad-none">
            {t('ad.tourist.none')} {queue.length > 0 && t('ad.tourist.next', { names: queue.map(nameOf).join(', ') })}
          </p>
        )}
      </ui.List>
    </ui.Frame>
  )
}
