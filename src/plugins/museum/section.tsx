/** A page of the museum's desk on a whole sheet: things to choose on one side, the chosen one and the curator's words on the other (without her face: she is out, the desk serves alone). */
import { t, ui } from '@sdk'
import type { Entry, Section } from './sections'

export function SectionPage({ section, face, name, said }: { section: Section; face?: Promise<string>; name: string; said: string }) {
  const [chosen, choose] = ui.useChosen(section.entries)
  const also = chosen && section.also?.(chosen)
  ui.useActions([
    { button: 'back', label: t('Назад') },
    chosen?.use && { button: 'go', label: chosen.use.label },
    also && { button: 'y', label: also.label, key: 'KeyR', run: also.run },
  ])
  if (!chosen) return null
  const each = (e: Entry) => ({
    name: e.name,
    note: e.note,
    mark: e.mark,
    value: e.value,
    count: e.count,
    dim: e.dim,
    chosen: e === chosen,
    onChoose: () => choose(e.id),
    onUse: e.use?.run,
  })
  return (
    <>
      <ui.Head title={section.title} />
      <ui.Columns>
        <ui.Frame grow={section.tiles ? 1.2 : 1}>
          {section.tiles ? (
            <ui.Tiles label={section.title} width={190}>
              {section.entries.map((e) => (
                <ui.Tile key={e.id} {...each(e)} icon={e.icon(116)} />
              ))}
            </ui.Tiles>
          ) : (
            <ui.List label={section.title}>
              {section.entries.map((e) => (
                <ui.Row key={e.id} {...each(e)} icon={e.icon(e.value === undefined ? 44 : 56)} />
              ))}
            </ui.List>
          )}
        </ui.Frame>
        <ui.Side>
          <ui.Frame sunk>{chosen.about}</ui.Frame>
          <ui.Said face={face} name={name} text={said} />
        </ui.Side>
      </ui.Columns>
    </>
  )
}
