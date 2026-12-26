/** Things that wait to be taken, one after another: the chosen one large, the rest in a list under it. Fills a 'narrow' sheet; a 'card' while there is nothing. */
import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import { useActions } from './actions'
import { AsyncIcon } from './asyncIcon'
import type { IconName } from './iconSet'
import { Empty, Frame, List, Look, Row } from './kit'
import { Heading } from './Sheet'

export interface WaitingThing {
  id: string
  /** Its picture (`api.ui.itemIcon`), `px` wide. */
  picture: (px: number) => Promise<string> | string
  name: string
  note?: string
}

export function Waiting(props: {
  title: string
  things: readonly WaitingThing[]
  /** What taking one is called. */
  action: string
  onTake: (id: string) => void
  /** Shown once all are taken. */
  icon: IconName
  empty: ComponentChildren
}) {
  const { things, title } = props
  const [picked, setPicked] = useState('')
  const chosen = things.find((x) => x.id === picked) ?? things[0]
  useActions([chosen && { button: 'go', label: props.action }])
  if (!chosen) return <Empty icon={props.icon}>{props.empty}</Empty>
  return (
    <>
      <Heading>{title}</Heading>
      <Frame sunk grow={1.35}>
        <Look picture={<AsyncIcon src={chosen.picture(512)} size={420} />} name={chosen.name} text={chosen.note} />
      </Frame>
      <Frame>
        <List label={title}>
          {things.map((x) => (
            <Row
              key={x.id}
              icon={<AsyncIcon src={x.picture(128)} size={44} />}
              name={x.name}
              chosen={x === chosen}
              onChoose={() => setPicked(x.id)}
              onUse={() => props.onTake(x.id)}
            />
          ))}
        </List>
      </Frame>
    </>
  )
}
