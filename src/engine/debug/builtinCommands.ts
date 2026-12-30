import JSON5 from 'json5'
import { t } from '../i18n/i18n'
import type { Game } from '../Game'
import type { CommandDef } from '../types'
import { getPath } from '../util/objects'
import { formatDate, formatTime, SEASON_NAMES } from '../time/calendar'
import { deviceInfo, loadUserSettings, QUALITY_LEVELS, resolveQuality, updateUserSettings, type QualityChoice } from '../session/settings'
import { formatProfileReport, runProfile } from './profiler'

type Cmd = Omit<CommandDef, 'id'>

const num = (v: string | undefined, name: string): number => {
  const n = Number(v)
  if (v === undefined || Number.isNaN(n)) throw new Error(`"${name}" must be a number`)
  return n
}

/** Engine console commands. Plugins add their own with `api.commands.register`. */
export function builtinCommands(game: Game): Cmd[] {
  /** The `photo` command's hold: the HUD is hidden while it lasts. */
  let shot: (() => void) | undefined
  return [
    {
      name: 'help',
      description: 'Список команд или справка по одной',
      usage: '[command]',
      run: ([name]) => {
        if (name) {
          const c = game.devConsole?.find(name)
          if (!c) throw new Error(`no command "${name}"`)
          return `${c.name} ${c.usage ?? ''}\n  ${c.description}\n  id: ${c.id}`
        }
        return game.commands
          .all()
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((c) => `${c.name.padEnd(12)} ${c.description}`)
          .join('\n')
      },
    },
    { name: 'clear', description: 'Очистить консоль', run: () => game.devConsole?.clear() },
    {
      name: 'plugins',
      description: 'Список плагинов и их состояние',
      run: () =>
        game.plugins
          .all()
          .map((p) => {
            const s = game.plugins.states.get(p.id)
            const deps = p.dependsOn?.length ? ` ← ${p.dependsOn.join(', ')}` : ''
            return `${p.id.padEnd(14)} ${(s?.state ?? (p.enabled === false ? 'disabled' : '—')).padEnd(8)} ${p.version ?? ''}${deps}${s?.reason ? '  (' + s.reason + ')' : ''}`
          })
          .join('\n'),
    },
    {
      name: 'reload',
      description: 'Перезагрузить плагин и зависимые от него (или контент: reload content)',
      usage: '<plugin id | content>',
      run: async ([id]) => {
        if (!id) throw new Error('plugin id required')
        if (id === 'content') return `content packs: ${game.reloadContent().join(', ')}`
        const def = game.plugins.get(id)
        if (!def) throw new Error(`no plugin "${id}"`)
        const ids = await game.reloadPlugins([def])
        return `reloaded: ${ids.join(', ')}`
      },
    },
    {
      name: 'registries',
      description: 'Реестры или содержимое одного',
      usage: '[name] [#tag]',
      run: ([name, tag]) => {
        if (!name)
          return game.registries
            .names()
            .map((n) => `${n} (${game.registries.get(n).size})`)
            .join('\n')
        const r = game.registries.get(name)
        const entries = tag ? r.tagged(tag) : r.all()
        return entries.map((e) => e.id + (e.tags?.length ? `  [${e.tags.join(' ')}]` : '')).join('\n') || '(empty)'
      },
    },
    {
      name: 'spawn',
      description: 'Создать сущность из префаба',
      usage: '<prefab id> [x y z]',
      run: ([id, x, y, z]) => {
        if (!id) throw new Error('prefab id required')
        const t = game.renderer.iso.target
        const px = x !== undefined ? num(x, 'x') : Math.floor(t.x) + 0.5
        const pz = z !== undefined ? num(z, 'z') : Math.floor(t.z) + 0.5
        const py = y !== undefined ? num(y, 'y') : game.world.surfaceY(px, pz)
        const e = game.entities.spawn(id, { transform: { x: px, y: py, z: pz, rotY: 0 } })
        return `spawned ${id} uid=${e.uid}`
      },
    },
    {
      name: 'entities',
      description: 'Сколько сущностей, сгруппировано по префабам',
      run: () => {
        const counts = new Map<string, number>()
        for (const e of game.entities.world) counts.set(e.prefab ?? '(no prefab)', (counts.get(e.prefab ?? '(no prefab)') ?? 0) + 1)
        return [...counts].map(([k, v]) => `${String(v).padStart(5)}  ${k}`).join('\n') || '(none)'
      },
    },
    {
      name: 'despawn',
      description: 'Удалить сущности префаба (или все: despawn all)',
      usage: '<prefab id | all>',
      run: ([id]) => {
        if (!id) throw new Error('prefab id or "all" required')
        let n = 0
        for (const e of [...game.entities.world]) {
          if (id === 'all' || e.prefab === id) {
            game.entities.despawn(e)
            n++
          }
        }
        return `despawned ${n}`
      },
    },
    {
      name: 'config',
      description: 'Показать или изменить конфиг: config engine camera.zoom 2',
      usage: '[id] [path] [value]',
      run: ([id, path, value]) => {
        if (!id) return game.config.ids().join('\n')
        const values = game.config.get(id)
        if (!values) throw new Error(`no config "${id}"`)
        if (!path) return JSON5.stringify(values, null, 2)
        if (value === undefined) return JSON5.stringify(getPath(values, path), null, 2)
        game.config.set(id, path, JSON5.parse(value))
        return `${id}.${path} = ${value}`
      },
    },
    {
      name: 'quality',
      description: 'Качество графики: quality (сейчас) · quality low|medium|high|ultra|auto',
      usage: '[level]',
      run: ([level]) => {
        if (level) {
          if (level !== 'auto' && !(QUALITY_LEVELS as readonly string[]).includes(level)) throw new Error(`no quality "${level}"`)
          updateUserSettings(game, { quality: level as QualityChoice })
        }
        const s = loadUserSettings()
        return `${s.quality} → ${resolveQuality(s, deviceInfo(game))} · ${game.renderer.pipeline}`
      },
    },
    {
      name: 'photo',
      description: 'Кадр для сравнения с концептами: ясно, золотой час, без интерфейса · photo off — вернуть как было',
      usage: '[hour=17.8] [zoom=1.6] [quarter=0] | off',
      run: ([hour, zoom, quarter], ctx) => {
        const weather = game.commands.all().find((c) => c.name === 'weather')
        if (hour === 'off') {
          game.config.set('engine', 'time.drivesLight', true)
          shot = shot?.() ?? undefined
          void weather?.run(['auto'], ctx)
          return 'photo off'
        }
        const h = hour !== undefined ? num(hour, 'hour') : 17.8
        void weather?.run(['weather:clear'], ctx)
        game.config.set('engine', 'time.drivesLight', false)
        game.config.set('engine', 'light.time', ((h % 24) + 24) % 24)
        game.config.set('engine', 'camera.zoom', zoom !== undefined ? num(zoom, 'zoom') : 1.6)
        const iso = game.renderer.iso
        const q = quarter !== undefined ? num(quarter, 'quarter') : 0
        iso.face(q)
        shot ??= game.ui.holds.hold('engine:photo', 'engine', { hideHud: true })
        return `photo: ${h} h, ${game.renderer.pipeline}`
      },
    },
    {
      name: 'pause',
      description: 'Пауза/продолжение симуляции',
      run: () => {
        game.loop.paused = !game.loop.paused
        return game.loop.paused ? 'paused' : 'resumed'
      },
    },
    {
      name: 'step',
      description: 'Один тик симуляции (на паузе)',
      usage: '[count]',
      run: ([n]) => {
        const count = n ? num(n, 'count') : 1
        for (let i = 0; i < count; i++) game.loop.stepOnce()
        return `stepping ${count}`
      },
    },
    {
      name: 'systems',
      description: 'Список систем по фазам',
      run: () =>
        game.scheduler
          .list()
          .map((s) => `${s.phase.padEnd(10)}  ${s.id}${s.enabled ? '' : '  (DISABLED)'}`)
          .join('\n'),
    },
    {
      name: 'regen',
      description: 'Сгенерировать мир заново (тот же или новый seed)',
      usage: '[seed]',
      run: async ([seed]) => {
        await game.world.regenerate(seed !== undefined ? num(seed, 'seed') : undefined)
        const r = game.world.lastReport!
        return `seed=${game.worldConfig.seed} · ${r.ms.toFixed(0)} ms`
      },
    },
    {
      name: 'worldgen',
      description: 'Шаги генерации и время последнего запуска',
      run: () => {
        const times = new Map(game.world.lastReport?.steps.map((s) => [s.id, s]) ?? [])
        return game.worldgen
          .all()
          .sort((a, b) => a.order - b.order)
          .map((s) => {
            const t = times.get(s.id)
            const state = s.enabled === false ? 'OFF' : t?.error ? 'ERROR ' + t.error : t ? `${t.ms.toFixed(1)} ms` : ''
            return `${String(s.order).padStart(5)}  ${s.id.padEnd(22)} ${state}${s.description ? '  — ' + s.description : ''}`
          })
          .join('\n')
      },
    },
    {
      name: 'getblock',
      description: 'Блок в координатах',
      usage: '<x> <y> <z>',
      run: ([x, y, z]) => game.world.getBlock(num(x, 'x'), num(y, 'y'), num(z, 'z')),
    },
    {
      name: 'setblock',
      description: 'Поставить блок (air — удалить)',
      usage: '<x> <y> <z> <block id>',
      run: ([x, y, z, id]) => {
        if (!id) throw new Error('block id required')
        return game.world.setBlock(num(x, 'x'), num(y, 'y'), num(z, 'z'), id) ? 'ok' : 'unchanged (out of bounds or cancelled)'
      },
    },
    {
      name: 'time',
      description: 'Часы игры: time · time 18:30 · time +3d / -2d / +5h · time 2026-12-24 · time mode real|scaled|frozen (назад — день начинается заново)',
      usage: '[HH:MM | ±Nd | ±Nh | YYYY-MM-DD | mode <real|scaled|frozen>]',
      run: ([a, b]) => {
        if (a === 'mode') game.config.set('engine', 'time.mode', b)
        else if (a && /^\d{1,2}(:\d{2})?$/.test(a)) {
          const [hh, mm = '0'] = a.split(':')
          game.time.setHour(Number(hh) + Number(mm) / 60)
        } else if (a && /^[+-]?\d+(\.\d+)?[dh]$/.test(a)) {
          const n = parseFloat(a)
          game.time.shift(n * (a.endsWith('d') ? 86_400_000 : 3_600_000))
        } else if (a && /^\d{4}-\d{2}-\d{2}$/.test(a)) {
          const [y, m, d] = a.split('-').map(Number)
          game.time.setDate(y!, m! - 1, d!)
        } else if (a) throw new Error('формат: 18:30, +3d, -2d, +5h, 2026-12-24 или mode real|scaled|frozen')
        const g = game.time.now()
        return `${formatDate(g)} ${formatTime(g)} · ${SEASON_NAMES[g.season]} · день ${g.dayIndex} · режим ${game.engineConfig.time.mode}`
      },
    },
    {
      name: 'day',
      description: 'Следующий день, 7:00: day · day next · day 3 (через три дня)',
      usage: '[next | N]',
      run: ([a]) => {
        const days = !a || a === 'next' ? 1 : Number(a)
        if (!Number.isInteger(days) || days < 1) throw new Error('формат: day, day next или day 3')
        const at = new Date(game.time.nowMs())
        const morning = new Date(at)
        morning.setDate(at.getDate() + days)
        morning.setHours(7, 0, 0, 0)
        game.time.shift(morning.getTime() - at.getTime())
        const g = game.time.now()
        return `${formatDate(g)} ${formatTime(g)} · день ${g.dayIndex}`
      },
    },
    {
      name: 'tiles',
      description: 'Показать/скрыть текстурный атлас блоков',
      run: () => {
        const c = game.renderer.atlas.canvas
        if (c.isConnected) {
          c.remove()
          return 'hidden'
        }
        c.style.cssText =
          'position:fixed;left:12px;bottom:12px;width:256px;height:256px;image-rendering:pixelated;z-index:25;border:2px solid #fff;background:#000'
        document.body.appendChild(c)
        return `${game.renderer.atlas.plan.tiles.length} tiles, ${c.width}px`
      },
    },
    {
      name: 'frame',
      description: 'Цена кадра: вызовы отрисовки и треугольники — всего и по проходам (тени, сцена, пост-обработка, стекло)',
      run: () => {
        const f = game.renderer.frameStats()
        const passes = Object.entries(f.passes).map(([name, p]) => `${name} ${p.calls} / ${p.triangles}`)
        return `draw calls ${f.calls}, triangles ${f.triangles} · ${passes.join(' · ')}`
      },
    },
    {
      name: 'profile',
      description:
        'Сколько миллисекунд кадра уходит на каждую систему (за N секунд) · вместе с ценой кадра, временем GPU по проходам, буферами и оценкой памяти',
      usage: '[--json] [seconds=5] [top=15]',
      run: async (args) => {
        const json = args.includes('--json')
        const pos = args.filter((a) => a !== '--json')
        const seconds = pos[0] !== undefined ? num(pos[0], 'seconds') : 5
        const top = pos[1] !== undefined ? num(pos[1], 'top') : 15
        const report = await runProfile(game, { seconds, top })
        return json ? JSON.stringify(report, null, 2) : formatProfileReport(report)
      },
    },
    {
      name: 'pictures',
      description: t('Картинки моделей: сколько МБ на видеокарте у каждого файла, какие отпущены (·) и сколько секунд их не рисовали'),
      run: () =>
        game.modelLibrary.pictures
          .list()
          .map((p) => `${p.megabytes.toFixed(1).padStart(6)} MB ${p.resting ? '·' : ' '} ${p.file} ${Math.round(p.unseen)} s`)
          .join('\n'),
    },
    {
      name: 'chunks',
      description: 'Статистика чанков (меши, треугольники, в очереди)',
      run: () => {
        const s = game.renderer.chunks.stats()
        return `meshes ${s.chunks}, triangles ${s.triangles}, pending ${game.renderer.chunks.pending}, meshed total ${game.renderer.chunks.meshedCount}`
      },
    },
    {
      name: 'actions',
      description: 'Действия ввода и их клавиши',
      run: () =>
        game.input
          .list()
          .map((a) => `${a.id.padEnd(24)} ${a.keys.join(', ')}`)
          .join('\n'),
    },
  ]
}
