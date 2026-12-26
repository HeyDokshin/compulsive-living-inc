/** The letters from the mailbox: who wrote, their face on the envelope, and the letter itself to read, with what came in it. */
import { locale, localeTag, t, ui, useEffect, useState, voiceLine, type PluginApi, type ReadonlySignal } from '@sdk'
import type { Letter } from './box'

interface Props {
  api: PluginApi
  letters: ReadonlySignal<readonly Letter[]>
  update: (id: number, patch: Partial<Letter>) => void
}

const DAY_MS = 86_400_000
const dateOf = (day: number) => new Date(day * DAY_MS).toLocaleDateString(localeTag(), { day: 'numeric', month: 'long', timeZone: 'UTC' })

export function Letters({ api, letters, update }: Props) {
  const all = letters.value
  const [openId, setOpen] = useState<number | null>(() => all.find((l) => !l.read)?.id ?? all[0]?.id ?? null)
  const items = api.registry('items')
  const actor = api.entities.player()
  const open = all.find((l) => l.id === openId) ?? all[0]
  const bond = api.services.find('villagers:bond')
  const known = (l: Letter) => !!l.fromId && !!bond?.def(l.fromId)
  const sender = open && known(open) ? bond!.voice(open.fromId!) : undefined
  const body = open ? (sender ? bond!.letterText(open.text) : open.text) : ''
  const canPlay = !!sender && !!api.services.find('voices:say') && api.options.get('voices:mode') !== 'off'
  const [playing, setPlaying] = useState(false)
  const language = locale.value
  useEffect(() => setPlaying(false), [open?.id, language, canPlay])
  useEffect(() => {
    if (!playing || !sender || !canPlay) return
    return voiceLine(api, sender.voice, sender.speed, body, () => setPlaying(false))
  }, [playing, open?.id, body, sender?.speed, sender?.voice, canPlay])
  // opened is read
  useEffect(() => {
    if (open && !open.read) update(open.id, { read: true })
  }, [open?.id])
  const waits = !!open?.gift && !open.taken
  const take = () => {
    if (!open?.gift || open.taken || !actor) return
    const left = api.services.get('items:inventory').add(actor, open.gift.item, open.gift.count, { fresh: true })
    if (left >= open.gift.count) return api.ui.toast(t('Карманы полны.'))
    update(open.id, left ? { gift: { ...open.gift, count: left } } : { taken: true })
    api.audio.play('ui:pop')
  }
  ui.useActions([
    waits && { button: 'go', label: t('Забрать') },
    canPlay && { button: 'y', label: t(playing ? 'Остановить' : 'Прослушать'), key: 'KeyR', run: () => setPlaying(!playing) },
  ])
  if (!open) return <ui.Empty icon="letter">{t('Писем пока нет. Соседи пишут тем, с кем дружат.')}</ui.Empty>
  const face = (l: Letter, size?: number) =>
    known(l) ? <ui.Face src={bond!.portrait(l.fromId!, size ? 256 : undefined)} size={size} /> : <ui.Icon name="letter" size={size ? size * 0.7 : 34} />
  const nameOf = (id: string) => t(items.get(id)?.name ?? id)
  return (
    <>
      <ui.Head title={t('Письма')} />
      <ui.Columns>
        <ui.Frame>
          <ui.List label={t('Письма')}>
            {all.map((l) => (
              <ui.Row
                key={l.id}
                icon={face(l)}
                name={t(l.from)}
                note={dateOf(l.day)}
                mark={l.gift && !l.taken ? <ui.Icon name="gift" size={26} label={t('В конверте')} /> : !l.read && <ui.Badge hot>{t('новое')}</ui.Badge>}
                chosen={l === open}
                onChoose={() => setOpen(l.id)}
                onUse={waits ? take : undefined}
              />
            ))}
          </ui.List>
        </ui.Frame>
        <ui.Frame sunk grow={1.9}>
          <ui.Reading key={open.id} picture={face(open, 92)} name={t(open.from)} note={dateOf(open.day)} text={body} sign={t(open.from)}>
            {open.gift && (
              <ui.Gift
                picture={api.ui.itemIcon(open.gift.item, 256)}
                name={open.gift.count > 1 ? `${nameOf(open.gift.item)} ×${open.gift.count}` : nameOf(open.gift.item)}
                note={t(open.taken ? 'Уже у вас' : 'Забрать из письма')}
                onTake={waits ? take : undefined}
              />
            )}
          </ui.Reading>
        </ui.Frame>
      </ui.Columns>
    </>
  )
}
