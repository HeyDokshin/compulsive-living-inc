/** A talk with a festival's guest: a word with them, what other plugins have to do here, and their stall. */
import { type Entity, type PluginApi, type RegistryView, type Signal, t, ui, useState, voiceBlip } from '@sdk'
import type { EventDef, EventPhase, GuestDef } from './index'

export function GuestTalk({
  api,
  who,
  guests,
  calendar,
  phase,
}: {
  api: PluginApi
  who: Signal<Entity | null>
  guests: RegistryView<GuestDef>
  calendar: RegistryView<EventDef>
  phase: () => EventPhase
}) {
  const e = who.value
  const g = e?.guest ? guests.get(e.guest.id) : undefined
  const ev = e?.guest ? calendar.get(e.guest.event) : undefined
  const line = (topic: string) => {
    const l = g?.lines[topic] ?? ['…']
    return t(l[Math.floor(Math.random() * l.length)]!)
  }
  const ctx = g && ev ? { guest: g, event: ev, phase: phase() } : null
  const [said, setText] = ui.useLine(() => (ctx && api.hooks.run('events:greet', null, ctx)) ?? line('greet'))
  const [shopping, setShopping] = useState(false)
  const [chosen, setChosen] = useState(0)
  ui.useActions(
    shopping
      ? [
          { button: 'back', label: t('Назад'), run: () => setShopping(false) },
          { button: 'go', label: t('Купить') },
        ]
      : [],
  )
  const actor = api.entities.player()
  const items = api.registry('items')
  const wallet = api.services.find('economy:wallet') ?? null
  wallet?.bells.value
  if (!g || !ev || !actor) return null
  /** What a choice of another plugin says; one that says nothing leaves the line as it is. */
  const answer = (words: string | void) => void (words && setText(words))
  const buy = (item: string, price: number) => {
    if (!wallet || !wallet.spend(price)) return setText(line('poor'))
    if (api.services.get('items:inventory').add(actor, item, 1, { quiet: true }) > 0) {
      wallet.add(price)
      return setText(t('Карманы полны!'))
    }
    api.audio.play('economy:coins')
    setText(line('thanks'))
  }
  // what other plugins have to do here; a guest who came to prepare sells nothing yet
  const more = api.hooks.run('events:choices', [], ctx!)
  const selling = ctx!.phase === 'on' && ev.shop.length > 0
  const scene = api.services.find('cutscene:talk')
  return (
    <ui.Dialogue
      speaker={`${t(g.name)}, ${t(g.animal)} · ${t(ev.name)}`}
      {...said}
      typeSpeed={g.speed}
      onBlip={(i, s) => (voiceBlip(api, g.voice, i, s), scene?.letter(i, s))}
      onTyping={(on) => scene?.typing(on)}
      onLine={(t) => scene?.line(t)}
    >
      {shopping && (
        <ui.Under>
          <ui.Tiles label={t('Купить')} width={150} columns={4}>
            {ev.shop.map((s, i) => (
              <ui.Tile
                key={s.item}
                icon={<ui.AsyncIcon src={api.ui.itemIcon(s.item)} size={48} />}
                name={t(items.get(s.item)?.name ?? s.item)}
                count={<ui.Coins value={s.price} size={17} />}
                dim={(wallet?.bells.value ?? 0) < s.price}
                chosen={chosen === i}
                onChoose={() => setChosen(i)}
                onUse={() => buy(s.item, s.price)}
              />
            ))}
          </ui.Tiles>
        </ui.Under>
      )}
      <ui.Choices
        items={[
          ...(shopping ? [] : more).map((c): ui.Answer => [c.label, () => answer(c.run()), 'basket']),
          shopping ? [t('Назад'), () => setShopping(false), 'left'] : selling && [t('Купить'), () => setShopping(true), 'shop'],
          !shopping && [t('Поболтать'), () => setText(line('chat')), 'speech'],
          [t('Пока!'), () => (setText(line('bye')), api.ui.close()), 'hand'],
        ]}
      />
    </ui.Dialogue>
  )
}
