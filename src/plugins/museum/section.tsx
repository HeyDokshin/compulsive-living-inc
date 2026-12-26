/** A page of the museum's desk on a whole sheet: things to choose on one side, the chosen one and the curator's words on the other. */
import { ui, useState } from '@sdk'
import type { Entry, Section } from './sections'

export function SectionPage({ section, face, name, said }: { section: Section; face: Promise<string>; name: string; said: string }) {
  const [picked, setPicked] = useState('')
  const chosen = section.entries.find((e) => e.id === picked) ?? section.entries[0]
  const also = chosen && section.also?.(chosen)
  ui.useActions([chosen?.use && { button: 'go', label: chosen.use.label }, also && { button: 'y', label: also.label, key: 'KeyR', run: also.run }])
  if (!chosen) return null
  const each = (e: Entry) => ({
    key: e.id,
    name: e.name,
    note: e.note,
    mark: e.mark,
    value: e.value,
    count: e.count,
    dim: e.dim,
    chosen: e === chosen,
    onChoose: () => setPicked(e.id),
    onUse: e.use?.run,
  })
  return (
    <>
      <ui.Head title={section.title} />
      <ui.Columns>
        <ui.Frame grow={section.tiles ? 1.2 : 1}>
          {section.tiles ? (
            <ui.Tiles label={section.title} width={230}>
              {section.entries.map((e) => (
                <ui.Tile {...each(e)} icon={e.icon(132)} />
              ))}
            </ui.Tiles>
          ) : (
            <ui.List label={section.title}>
              {section.entries.map((e) => (
                <ui.Row {...each(e)} icon={e.icon(e.value === undefined ? 44 : 56)} />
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
