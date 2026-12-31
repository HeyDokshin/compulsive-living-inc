/**
 * The atelier's window: pages of choices beside the character (`pages.ts` lays them out, a component for each kind of
 * section is in `pages/`). A press puts a thing on at once; whatever was changed can be taken back.
 */
import { t, ui, useEffect, useState, type ComponentChildren, type Signal } from '@sdk'
import { useDesk, type Desk, type Rules } from './desk'
import { EDITOR_CSS } from './editorCss'
import { bodyDyed } from './dress'
import { Fabric } from './fabric'
import { lockOf, PAGES, sectionsOf, type Page, type Part, type Section } from './pages'
import { Build } from './pages/build'
import { Code } from './pages/code'
import { Colors } from './pages/colors'
import { Brows, Eyes } from './pages/eyes'
import { Kept } from './pages/kept'
import { Looks, Parts } from './pages/looks'
import { Marks } from './pages/marks'
import { SewnOn } from './pages/patch'
import { Things } from './pages/things'
import { Try } from './pages/try'

export interface EditorProps extends Rules {
  creating: Signal<boolean>
  /** Turns the character one step. */
  turn: (by: -1 | 1) => void
  /** Whether the camera looks at the head. */
  near: Signal<boolean>
  /** Whether the character has turned their back to it (something behind is being chosen). */
  behind: Signal<boolean>
  finish: () => void
}

export function Editor(props: EditorProps) {
  const { api, creating, near, behind, turn, locks, finish } = props
  const [page, setPage] = useState<Page>('me')
  const [places, setPlaces] = useState<Partial<Record<Page, string>>>({})
  const desk = useDesk(props)

  const open = PAGES.find((p) => p.id === page)!
  const sections = desk ? sectionsOf(page, desk.body) : []
  // (the body may have changed under the page: then its first section is shown)
  const section = sections.find((s) => s.id === places[page]) ?? sections.find((s) => s.kind === 'looks' && s.of === desk?.body.kind) ?? sections[0]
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
  const part = lockOf(page, section)
  return (
    <div class="cl-atelier cl-column">
      <style>{EDITOR_CSS}</style>
      <ui.Heading>{creating.value ? t('Кто поплывёт на остров «{island}»?', { island: api.session.name }) : t('Ателье')}</ui.Heading>
      <div class="cl-atelier-tabs">
        <ui.Tabs label={t('Ателье')}>
          {PAGES.map((p) => (
            <ui.Button key={p.id} tab secondary={p.id !== page} onClick={() => setPage(p.id)}>
              {t(p.name)}
              {p.sections.some((s) => locks.value.has(lockOf(p.id, s)!)) && <ui.Icon name="lock" size={15} />}
            </ui.Button>
          ))}
        </ui.Tabs>
        {part && (
          <button
            type="button"
            class="cl-tool"
            title={t('Не менять случайно')}
            aria-label={t('Не менять случайно')}
            aria-pressed={locks.value.has(part)}
            onClick={() => lock(part, part === 'build' ? section!.name : open.name)}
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
        {section && sections.length > 1 && (
          <ui.Modes
            label={t('Что менять')}
            items={sections.map((s) => ({ id: s.id, label: t(s.name) }))}
            value={section.id}
            onPick={(id) => setPlaces({ ...places, [page]: id })}
          />
        )}
        {section && <Chosen key={at} section={section} desk={desk} near={near} behind={behind} />}
      </ui.Frame>
    </div>
  )
}

/** What is chosen in a section. */
function Chosen({ section, desk, near, behind }: { section: Section; desk: Desk; near: Signal<boolean>; behind: Signal<boolean> }): ComponentChildren {
  switch (section.kind) {
    case 'looks':
      return <Looks desk={desk} section={section} />
    case 'build':
      return <Build desk={desk} />
    case 'eyes':
      return <Eyes desk={desk} />
    case 'brows':
      return <Brows desk={desk} />
    case 'marks':
      return <Marks desk={desk} />
    case 'heads':
      return <Parts desk={desk} section={section} of="head" />
    case 'cuts':
      return <Parts desk={desk} section={section} of="clothes" />
    case 'colors':
      return <Colors desk={desk} />
    case 'cloth': {
      const { channel } = section
      return (
        <ui.Scroll>
          <Fabric desk={desk} of={bodyDyed(channel, desk.body)} channel={channel} />
        </ui.Scroll>
      )
    }
    case 'patch':
      return <SewnOn desk={desk} onBehind={(on) => void (behind.value = on)} />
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
