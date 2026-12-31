/**
 * The atelier's window: pages of choices beside the character (`pages.ts` lays them out, a component for each kind of
 * section is in `pages/`). A press puts a thing on at once; whatever was changed can be taken back.
 */
import { t, ui, useEffect, useState, type ComponentChildren, type Signal } from '@sdk'
import { useDesk, type Desk, type Rules } from './desk'
import { EDITOR_CSS } from './editorCss'
import { Fabric } from './fabric'
import { PAGES, PARTS, sectionsOf, type Page, type Part, type Section } from './pages'
import { Bodies } from './pages/bodies'
import { Code } from './pages/code'
import { Color } from './pages/color'
import { Kept } from './pages/kept'
import { Things } from './pages/things'
import { Try } from './pages/try'

export interface EditorProps extends Rules {
  creating: Signal<boolean>
  /** Turns the character one step. */
  turn: (by: -1 | 1) => void
  /** Whether the camera looks at the head. */
  near: Signal<boolean>
  finish: () => void
}

const isPart = (page: Page): page is Part => (PARTS as readonly string[]).includes(page)

export function Editor(props: EditorProps) {
  const { api, creating, near, turn, locks, finish } = props
  const [page, setPage] = useState<Page>('me')
  const [places, setPlaces] = useState<Partial<Record<Page, string>>>({})
  const desk = useDesk(props)

  const { together } = PAGES.find((p) => p.id === page)!
  const sections = desk ? sectionsOf(page, desk.body) : []
  // (the body may have changed under the page: then its first section is shown)
  const section = sections.find((s) => s.id === places[page]) ?? sections[0]
  const at = `${page}.${section?.id}`
  useEffect(() => void (near.value = !!section?.near), [at])

  ui.useActions([
    { button: 'pad', label: t('Повернуть'), turn: (dir) => (dir === 'left' || dir === 'up' ? turn(-1) : turn(1)) },
    { button: 'y', key: 'KeyR', icon: 'dice', label: t('Случайно'), run: () => desk?.roll() },
    desk?.undo && { button: 'x', key: 'KeyZ', icon: 'turnLeft', label: t('Отменить'), run: desk.undo },
    desk?.redo && { button: 'rt', key: 'KeyY', icon: 'turnRight', label: t('Вернуть'), run: desk.redo },
    creating.value && { button: 'start', key: 'KeyC', label: t('Это я!'), run: finish },
  ])
  if (!desk) return <p>{t('Персонаж не найден.')}</p>

  const lock = (part: Part, name: string) => {
    const on = !locks.value.has(part)
    locks.value = new Set(on ? [...locks.value, part] : [...locks.value].filter((p) => p !== part))
    if (on) api.ui.toast(t('«{part}» под замком: «Случайно» это не тронет.', { part: t(name) }))
  }
  const open = PAGES.find((p) => p.id === page)!
  const locked = isPart(page) && locks.value.has(page)
  return (
    <div class="cl-atelier cl-column">
      <style>{EDITOR_CSS}</style>
      <ui.Heading>{creating.value ? t('Кто поплывёт на остров «{island}»?', { island: api.session.name }) : t('Ателье')}</ui.Heading>
      <div class="cl-atelier-tabs">
        <ui.Tabs label={t('Ателье')}>
          {PAGES.map((p) => (
            <ui.Button key={p.id} tab secondary={p.id !== page} onClick={() => setPage(p.id)}>
              {t(p.name)}
              {isPart(p.id) && locks.value.has(p.id) && <ui.Icon name="lock" size={15} />}
            </ui.Button>
          ))}
        </ui.Tabs>
        {isPart(page) && (
          <button
            type="button"
            class="cl-tool"
            title={t('Не менять случайно')}
            aria-label={t('Не менять случайно')}
            aria-pressed={locked}
            onClick={() => lock(page, open.name)}
          >
            <ui.Icon name="lock" size={22} />
          </button>
        )}
      </div>
      {page === 'me' && !creating.value && (
        <label class="cl-atelier-name">
          {t('Имя')}
          <input
            class="cl-input"
            maxLength={20}
            value={api.session.player}
            placeholder={t('Как тебя зовут?')}
            onInput={(e) => api.session.rename({ player: e.currentTarget.value.trim() })}
          />
        </label>
      )}
      <ui.Frame>
        {section && !together && sections.length > 1 && (
          <ui.Modes
            label={t('Что менять')}
            items={sections.map((s) => ({ id: s.id, label: t(s.name) }))}
            value={section.id}
            onPick={(id) => setPlaces({ ...places, [page]: id })}
          />
        )}
        {together ? (
          <ui.Scroll key={page}>
            {sections.map((s) => (
              <Chosen key={s.id} section={s} desk={desk} near={near} />
            ))}
          </ui.Scroll>
        ) : (
          section && <Chosen key={at} section={section} desk={desk} near={near} />
        )}
      </ui.Frame>
    </div>
  )
}

/** What is chosen in a section. */
function Chosen({ section, desk, near }: { section: Section; desk: Desk; near: Signal<boolean> }): ComponentChildren {
  switch (section.kind) {
    case 'bodies':
      return <Bodies desk={desk} section={section} />
    case 'color':
      return <Color desk={desk} section={section} />
    case 'cloth': {
      const { channel } = section
      return (
        <ui.Scroll>
          <Fabric desk={desk} of={{ color: channel, cloth: channel, own: desk.body.colors[channel]! }} channel={channel} />
        </ui.Scroll>
      )
    }
    case 'things':
      return <Things desk={desk} section={section} />
    case 'kept':
      return <Kept desk={desk} />
    case 'code':
      return <Code desk={desk} />
    case 'try':
      return <Try desk={desk} onNear={(on) => void (near.value = on)} />
  }
}
