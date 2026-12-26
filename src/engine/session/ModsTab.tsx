import { useState } from 'preact/hooks'
import type { Game } from '../Game'
import type { ModManifest } from '../mods/package'
import type { ModInfo } from '../mods/ModManager'
import { t } from '../i18n/i18n'
import { Button, Empty, Field, Foot, Icon } from '../ui/components'
import { downloadFile, pickFile } from '../ui/files'
import './strings'

/** What a mod with code in it may do. */
const WITH_CODE = 'В моде есть код: он сможет всё, что может сама игра. Ставьте моды с кодом только от тех, кому доверяете.'

interface Pending {
  manifest: ModManifest
  files: Record<string, Uint8Array>
  replaces: ModInfo | undefined
}

/** Title page «Моды»: install from a .zip, switch on and off, export, remove. Changes apply together. */
export function ModsTab({ game }: { game: Game }) {
  const { mods } = game
  const [list, setList] = useState(() => mods.list())
  const [pending, setPending] = useState<Pending | null>(null)
  const [confirm, setConfirm] = useState('')
  const [note, setNote] = useState('')
  const refresh = () => setList(mods.list())
  const attempt = async (fn: () => Promise<void>) => {
    setNote('')
    try {
      await fn()
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e))
    }
  }

  const choose = async (file: File | undefined) => {
    if (file) await attempt(async () => setPending(await mods.open(new Uint8Array(await file.arrayBuffer()))))
  }
  const install = (p: Pending) =>
    attempt(async () => {
      await mods.install(p.manifest, p.files)
      setPending(null)
      refresh()
    })

  if (pending) {
    const { manifest: m, replaces } = pending
    return (
      <div class="cl-ask">
        <Icon name="puzzle" size={72} />
        <h2>
          {t(m.name)} <small>{m.version}</small>
        </h2>
        {m.author && <p class="cl-note-line">{t('Автор: {name}', { name: m.author })}</p>}
        {m.description && <p>{t(m.description)}</p>}
        <p class="cl-note-line" data-bad={!!m.main || undefined}>
          {t(m.main ? WITH_CODE : 'В моде только данные, кода нет.')}
        </p>
        {replaces && <p class="cl-note-line">{t('Заменит установленный «{name}» {version}.', { name: replaces.name, version: replaces.version })}</p>}
        {note && (
          <p class="cl-note-line" data-bad>
            {note}
          </p>
        )}
        <Foot>
          <Button secondary onClick={() => setPending(null)}>
            {t('Отмена')}
          </Button>
          <Button onClick={() => void install(pending)}>{t('Установить')}</Button>
        </Foot>
      </div>
    )
  }

  const about = (m: ModInfo) => (
    <>
      {[m.version, m.author, t(m.hasCode ? 'с кодом' : 'только данные'), m.source === 'folder' && t('из папки mods/')].filter(Boolean).join(' · ')}
      {m.description && <span class="cl-mod-about">{t(m.description)}</span>}
      {m.enabled &&
        m.errors.slice(0, 4).map((e) => (
          <span key={e} class="cl-mod-about" data-bad>
            {e}
          </span>
        ))}
    </>
  )
  return (
    <div
      class="cl-menu"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        void choose(e.dataTransfer?.files[0])
      }}
    >
      {!list.length && <Empty icon="puzzle">{t('Модов пока нет. Установите .zip или положите папку в mods/.')}</Empty>}
      {list.map((m) => (
        <Field key={m.id} group label={t(m.name)} hint={about(m)}>
          <Button secondary onClick={() => void attempt(async () => downloadFile(`${m.id}.zip`, await mods.exportZip(m.id), 'application/zip'))}>
            {t('Скачать .zip')}
          </Button>
          {m.source === 'installed' && (
            <Button
              secondary
              danger
              onClick={() => {
                if (confirm !== m.id) return setConfirm(m.id)
                setConfirm('')
                void attempt(async () => {
                  await mods.remove(m.id)
                  refresh()
                })
              }}
            >
              {t(confirm === m.id ? 'Точно?' : 'Удалить')}
            </Button>
          )}
          <input
            type="checkbox"
            checked={m.enabled}
            aria-label={t('Включить {name}', { name: t(m.name) })}
            onChange={(e) => {
              mods.setEnabled(m.id, (e.target as HTMLInputElement).checked)
              refresh()
            }}
          />
        </Field>
      ))}
      {note && (
        <p class="cl-note-line" data-bad>
          {note}
        </p>
      )}
      <Foot>
        <span class="cl-note-line" style={{ marginRight: 'auto' }}>
          {t('Файл можно перетащить сюда')}
        </span>
        <Button secondary onClick={() => void pickFile('.zip,application/zip').then(choose)}>
          {t('Установить .zip')}
        </Button>
        {(mods.pending || mods.safeMode) && <Button onClick={() => void game.title.applyMods()}>{t('Применить')}</Button>}
      </Foot>
    </div>
  )
}
