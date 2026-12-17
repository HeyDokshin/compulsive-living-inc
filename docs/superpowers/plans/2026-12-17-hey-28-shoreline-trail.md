# HEY-28 · Береговая тропа: план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** первый общий проект: игрок и соседи в четыре этапа строят тропу на берегу, вклад — на выбор, награда — один раз.

**Architecture:** новый плагин `projects`. Правила вклада и выбор маршрута — чистые модули; `index.tsx` связывает их с миром, сценами, жителями и сейвом. Закрытый этап сначала попадает в состояние, а строится и празднуется отдельно, когда игрок на острове и ничего не открыто.

**Tech Stack:** TypeScript strict, Preact + signals, zod, JSON5, Vitest.

**Spec:** [дизайн этапа 36](../specs/2026-12-17-stage-36-community-projects-design.md), часть 2.

## Global Constraints

- Плагин импортирует только `@sdk` и файлы своей папки (проверяет `tests/boundaries.test.ts`).
- Баланс — в данных и zod-схемах, не в коде. Id — `namespace:name`.
- Все тексты — ключи `pr.*` на ru и en, с одинаковыми `{подстановками}`. Код и коммиты — на английском.
- Код, который выполняется каждый кадр или тик, не аллоцирует.
- Железо и цветы нигде не обязательны. Каждый этап закрывается любым одним видом вклада и любой смесью.
- Настил — собственный блок, снять его нельзя. Вещи игрока не трогаем.
- В работе: `npx tsc --noEmit` и точечный `npx vitest run <файл>`. `npm run check` и e2e — только по команде пользователя.
- Эта папка не git-репозиторий. Выполнять в клоне, в ветке `max14295/hey-28-pilot-the-shoreline-trail-community-project` от main, где уже есть код HEY-114. Без клона шаги Commit пропустить.

## Review Focus

1. Этап закрылся разговором у соседа дома: стройка и сцена ждут выхода на остров (задачи 1 и 4).
2. Игру закрыли между последним вкладом и сценой: после загрузки этап достраивается, награда приходит один раз (задачи 1 и 4).
3. Игрок поставил вещь на маршрут после начала проекта: клетка пропускается, вещь цела (задача 2).
4. В новой версии цель этапа снизили: уже набранный вклад закрывает этап, а не застревает (задача 1).
5. На острове почти нет пляжа: тропа короче или пустая, этапы всё равно проходятся (задача 2).

## Файлы

| Файл | За что отвечает |
|---|---|
| `src/plugins/projects/logic.ts` | состояние проекта и вклад, чистый |
| `src/plugins/projects/route.ts` | маршрут по песку, чистый |
| `src/plugins/projects/build.ts` | блоки и вещи тропы в мире |
| `src/plugins/projects/index.tsx` | реестры, сейв, события, сцены, жители |
| `src/plugins/projects/ui.tsx` | окно проекта |
| `src/plugins/projects/strings.ts` | тексты ru и en |
| `content/projects/*.json5` | проект, этапы, сцены, блок, модель колышка |
| `tests/projects.test.ts` | правила, маршрут, данные |

Плагины и контент подхватываются по папкам, регистрировать их нигде не нужно.

---

### Task 1: Правила вклада и данные

**Files:**
- Create: `src/plugins/projects/logic.ts`, `content/projects/projects.projects.json5`, `content/projects/projects.stages.json5`
- Test: `tests/projects.test.ts`

**Interfaces — Produces:**

```ts
export interface Cell { x: number; z: number }
export type StageBuild = 'markers' | 'deck' | 'furnish' | 'open'
/** `per`: units of the thing in one portion (bells: 100). */
export interface Accept { do: 'item' | 'bells' | 'talk'; item?: string; per: number; worth: number }
export interface StageRules { need: number; accepts: Accept[] }
export interface ProjectState {
  started: boolean
  /** Stages filled / stages built and celebrated: `shown` ≤ `stage`. */
  stage: number
  shown: number
  given: number
  helpers: string[]
  route: Cell[]
}
export function freshProject(): ProjectState
export function loadProject(raw: unknown, needs: readonly number[]): ProjectState
/** Portions worth taking now: never more than the stage still needs. */
export function portions(s: ProjectState, stage: StageRules, a: Accept, available: number): number
/** True when this filled the stage. */
export function contribute(s: ProjectState, stage: StageRules, a: Accept, n: number): boolean
/** A neighbour lends a hand, once per stage; null: doesn't count. */
export function helpedBy(s: ProjectState, stage: StageRules, id: string): 'counted' | 'filled' | null
export function nextToShow(s: ProjectState): number | null
```

- [x] **Step 1: Написать падающие тесты**

```ts
import { describe, expect, it } from 'vitest'
import JSON5 from 'json5'
import { contribute, freshProject, helpedBy, loadProject, nextToShow, portions, type Accept, type StageRules } from '../src/plugins/projects/logic'

const wood: Accept = { do: 'item', item: 'core:wood', per: 1, worth: 3 }
const bells: Accept = { do: 'bells', per: 100, worth: 2 }
const talk: Accept = { do: 'talk', per: 1, worth: 10 }
const stage: StageRules = { need: 30, accepts: [wood, bells, talk] }
const started = () => ({ ...freshProject(), started: true })

describe('project contributions', () => {
  it('takes no more than the stage needs', () => {
    const s = started()
    expect(portions(s, stage, wood, 99)).toBe(10)
    expect(portions(s, stage, bells, 250)).toBe(2)
    s.given = 29
    expect(portions(s, stage, wood, 99)).toBe(1)
    expect(portions(freshProject(), stage, wood, 99)).toBe(0)
  })
  it('mixes kinds and starts the next stage from nothing', () => {
    const s = started()
    expect(contribute(s, stage, wood, 5)).toBe(false)
    expect(helpedBy(s, stage, 'villagers:a')).toBe('counted')
    expect(contribute(s, stage, bells, 3)).toBe(true)
    expect(s).toMatchObject({ stage: 1, shown: 0, given: 0, helpers: [] })
    expect(nextToShow(s)).toBe(0)
  })
  it('counts each neighbour once per stage, and only where talking counts', () => {
    const s = started()
    expect(helpedBy(s, stage, 'villagers:a')).toBe('counted')
    expect(helpedBy(s, stage, 'villagers:a')).toBeNull()
    expect(helpedBy(s, { need: 30, accepts: [wood] }, 'villagers:b')).toBeNull()
    expect(helpedBy(freshProject(), stage, 'villagers:a')).toBeNull()
  })
})

describe('project saves', () => {
  it('keeps a filled stage that was not shown yet', () => {
    const s = loadProject({ started: true, stage: 2, shown: 1, given: 4, helpers: ['a', 'a'], route: [{ x: 1, z: 2 }] }, [30, 60, 60, 30])
    expect(s).toEqual({ started: true, stage: 2, shown: 1, given: 4, helpers: ['a'], route: [{ x: 1, z: 2 }] })
    expect(nextToShow(s)).toBe(1)
  })
  it('puts broken data right', () => {
    expect(loadProject(null, [30])).toEqual(freshProject())
    const s = loadProject({ started: true, stage: 9, shown: 12, given: -5, helpers: 'x', route: [{ x: 'a' }, { x: 3, z: 4 }] }, [30])
    expect(s).toEqual({ started: true, stage: 1, shown: 1, given: 0, helpers: [], route: [{ x: 3, z: 4 }] })
  })
  it('closes a stage whose goal became smaller than what was given', () => {
    expect(loadProject({ started: true, stage: 0, shown: 0, given: 40 }, [30, 60])).toMatchObject({ stage: 1, shown: 0, given: 0 })
  })
})

const files = import.meta.glob<string>('../content/**/*.json5', { query: '?raw', import: 'default', eager: true })
const all = <T>(name: string): T[] =>
  Object.entries(files)
    .filter(([p]) => p.endsWith(`/${name}.json5`))
    .flatMap(([, text]) => {
      const d = JSON5.parse(text) as T[] | { entries?: T[] }
      return Array.isArray(d) ? d : (d.entries ?? [])
    })

describe('the shoreline trail as shipped', () => {
  const stages = all<StageRules & { project: string; order: number; build: string }>('projects.stages')
    .filter((s) => s.project === 'projects:shore_trail')
    .sort((a, b) => a.order - b.order)
  it('has four stages, in the order they are built', () => {
    expect(stages.map((s) => s.build)).toEqual(['markers', 'deck', 'furnish', 'open'])
  })
  it('lets any one kind of help fill a stage, with three neighbours at least', () => {
    for (const st of stages) {
      expect(st.accepts.length).toBeGreaterThanOrEqual(3)
      for (const a of st.accepts) {
        const s = started()
        if (a.do === 'talk') for (const id of ['a', 'b', 'c']) helpedBy(s, st, id)
        else contribute(s, st, a, portions(s, st, a, 1e6))
        expect(s.stage, `${st.build}: ${a.item ?? a.do}`).toBe(1)
      }
    }
  })
  it('never has only rare things to ask for', () => {
    for (const st of stages) expect(st.accepts.some((a) => ['core:stick', 'core:shell', 'core:wood', 'core:stone'].includes(a.item ?? ''))).toBe(true)
  })
})
```

- [x] **Step 2: Убедиться, что тесты падают**

Run: `npx vitest run tests/projects.test.ts`
Expected: FAIL, нет модуля `projects/logic`

- [x] **Step 3: Реализовать `logic.ts` по интерфейсу выше**

`loadProject`: `stage` в пределах `0…needs.length`, `shown` в пределах `0…stage`; если `given` не меньше цели текущего этапа, этап закрывается.

- [x] **Step 4: Записать данные**

Проект `projects:shore_trail`: `order: 10`, `title: 'pr.shore.title'`, `about: 'pr.shore.about'`, `place: 'shore'`, `length: 24`, `reward: { bells: 5000, items: [{ item: 'decor:stone_lantern_default', count: 1 }] }`.

Этапы — id `projects:shore_<build>`, `title: 'pr.shore.<build>'`, `scene: 'projects:shore_<build>'`:

| `order`, `build` | `need` | `accepts` (ценность порции) |
|---|---|---|
| 1 `markers` | 30 | `core:stick` 2 · `core:shell` 3 · разговор 10 |
| 2 `deck` | 60 | `core:wood` 3 · `core:stone` 3 · 100 свистулек 2 |
| 3 `furnish` | 60 | `core:wood` 3 · `nature:iron` 10 · 100 свистулек 2 |
| 4 `open` | 30 | `core:shell` 3 · `#garden:flowers` 3 · разговор 10 |

- [x] **Step 5: Проверить** — `npx vitest run tests/projects.test.ts tests/content.test.ts`, Expected: PASS
- [x] **Step 6: Commit** — `feat(projects): contribution rules and shoreline trail data`

---

### Task 2: Маршрут

**Files:**
- Create: `src/plugins/projects/route.ts`
- Test: `tests/projects.test.ts`

**Interfaces**
- Consumes: `Cell` из `logic.ts`
- Produces:

```ts
export interface Shore {
  /** Height one stands at; null: water or off the island. */
  land(x: number, z: number): number | null
  sand(x: number, z: number): boolean
  free(x: number, z: number): boolean
}
/** Cells side by side along the beach, at one height. Empty: no beach at all. */
export function planRoute(shore: Shore, starts: readonly Cell[], length: number): Cell[]
/** Free cells beside the route, not on it, for what stands along it. */
export function besides(route: readonly Cell[], shore: Shore): Cell[]
/** Cells of the route that can be laid now: still sand, nothing put on them since. */
export function layable(route: readonly Cell[], shore: Shore): Cell[]
```

- [x] **Step 1: Написать падающие тесты**

```ts
import { besides, layable, planRoute, type Shore } from '../src/plugins/projects/route'

/** `s` sand, `x` sand with something on it, `#` grass, anything else water. */
const shoreOf = (rows: string[]): Shore => {
  const at = (x: number, z: number) => rows[z]?.[x] ?? '~'
  return { land: (x, z) => ('sx#'.includes(at(x, z)) ? 8 : null), sand: (x, z) => 'sx'.includes(at(x, z)), free: (x, z) => 's#'.includes(at(x, z)) }
}
const inRow = (r: { x: number; z: number }[]) => r.every((c, i) => !i || Math.abs(c.x - r[i - 1]!.x) + Math.abs(c.z - r[i - 1]!.z) === 1)

describe('the trail along the beach', () => {
  const beach = shoreOf(['##########', 'ssssssssss', 'ssssxsssss', '~~~~~~~~~~'])
  it('is one unbroken line of free sand, the same every time', () => {
    const r = planRoute(beach, [{ x: 0, z: 1 }], 8)
    expect(r).toHaveLength(8)
    expect(inRow(r)).toBe(true)
    expect(r.every((c) => beach.sand(c.x, c.z) && beach.free(c.x, c.z))).toBe(true)
    expect(planRoute(beach, [{ x: 0, z: 1 }], 8)).toEqual(r)
  })
  it('prefers a start with room for all of it, else takes the longest there is', () => {
    const two = shoreOf(['sss~ssssss'])
    expect(planRoute(two, [{ x: 0, z: 0 }, { x: 4, z: 0 }], 5)).toHaveLength(5)
    expect(planRoute(two, [{ x: 0, z: 0 }], 5)).toHaveLength(3)
    expect(planRoute(shoreOf(['###']), [{ x: 0, z: 0 }], 5)).toEqual([])
  })
  it('leaves out cells something was put on since', () => {
    const r = planRoute(shoreOf(['ssss']), [{ x: 0, z: 0 }], 4)
    expect(layable(r, shoreOf(['sxs~']))).toEqual([{ x: 0, z: 0 }, { x: 2, z: 0 }])
  })
  it('puts things beside the trail, where nothing stands', () => {
    const r = planRoute(beach, [{ x: 0, z: 1 }], 8)
    const on = new Set(r.map((c) => `${c.x},${c.z}`))
    const side = besides(r, beach)
    expect(side.length).toBeGreaterThan(0)
    expect(side.some((c) => on.has(`${c.x},${c.z}`) || !beach.free(c.x, c.z))).toBe(false)
  })
})
```

- [x] **Step 2: Убедиться, что тесты падают** — `npx vitest run tests/projects.test.ts`, Expected: FAIL, нет `route`
- [x] **Step 3: Реализовать `route.ts`**

`planRoute`: поиск в ширину по четырём сторонам от каждого старта, по свободному песку той же высоты. Путь — до самой дальней клетки, но не длиннее `length`. Первый старт с полной длиной побеждает, иначе самый длинный путь. Конец пути заранее неизвестен, поэтому `findPath` здесь не подходит.

- [x] **Step 4: Проверить** — `npx vitest run tests/projects.test.ts`, Expected: PASS
- [x] **Step 5: Commit** — `feat(projects): pick the trail's route along the beach`

---

### Task 3: Плагин, табличка и окно вклада

**Files:**
- Create: `src/plugins/projects/index.tsx`, `src/plugins/projects/ui.tsx`, `src/plugins/projects/strings.ts`

**Interfaces**
- Consumes: всё из задач 1 и 2
- Produces: реестры `projects:projects` и `projects:stages`; компонент `projectProp: { project: string; part: 'sign' | 'marker' | 'bench' | 'lamp' }`; окно `projects:project`; внутри `setup` — `state: Signal<Record<string, ProjectState>>`, `touch(): void`, `shoreNow(): Shore`, `outdoors(): boolean`; событие `'projects:given': { project: string; stage: string }`

- [x] **Step 1: Завести плагин**

`id: 'projects'`, `dependsOn: ['items', 'scenes']`, `optionalDependsOn: ['villagers', 'stories', 'decor', 'economy', 'terrain', 'minimap', 'daily']`. `stories` нужен в списке, чтобы хуки жителей шли после его хуков. Схемы реестров повторяют поля данных задачи 1; `per` по умолчанию 1.

Конфиг: `lampEvery` 6 и `benchEvery` 8 (клеток), `strollers` 2, `strollFrom` 17 и `strollTo` 20 (часы), все с `.meta`.

- [x] **Step 2: Сейв версии 1**

Формат `{ projects: Record<string, ProjectState> }`. Загружать через `loadProject` только проекты из реестра. `session:started` без `api.save.hasData` начинает с чистого состояния.

- [x] **Step 3: Выбрать маршрут и поставить табличку**

На `session:started` на острове и при первом выходе на остров (`interior:changed`, `id: null`): если `route` пуст, взять старты `PlaceFinder.rank(place)` и вызвать `planRoute`. `free` — нет `world.blockerAt` и `api.placement` разрешает клетку. Табличка — обычная сущность с моделью `decor:sign`, `blocker` 1×1 и `projectProp`, на первой клетке `besides`. Если маршрута нет, табличка встаёт у доски острова через `placement.find`. Отметить `api.placement.mark('projectProp', 'building')`.

- [x] **Step 4: Взаимодействие и окно**

Действие на табличке (`projects:sign`, приоритет 50) открывает окно и ставит `started: true`. Окно показывает: название и описание, четыре этапа с отметками, полосу `given / need`, строку на каждый вид вклада с кнопкой «Внести» и числом, которое заберут, соседей-помощников, награду. Для `talk` вместо кнопки — подсказка «Поговорите с соседями». Кнопка неактивна, когда `portions` равно 0.

- [x] **Step 5: Списание вклада**

Порядок: посчитать `portions` по карманам или `economy:wallet`, списать, затем `contribute`, `touch()`, событие `projects:given`, `api.save.saveNow()`. Предметы по тегу списывать по слотам, как `take` в `src/plugins/stories/index.tsx`. `villagers:talked` вызывает `helpedBy` для начатых проектов и показывает уведомление «{name} помогает с тропой».

- [x] **Step 6: Тексты** — все ключи `pr.*` в ru и en, включая названия из данных
- [x] **Step 7: Проверить** — `npx tsc --noEmit && npx vitest run tests/projects.test.ts tests/boundaries.test.ts`, Expected: без ошибок, PASS
- [x] **Step 8: Commit** — `feat(projects): project sign, contribution window and save`

---

### Task 4: Стройка, сцены и награда

**Files:**
- Create: `src/plugins/projects/build.ts`, `content/projects/blocks.json5`, `content/projects/models.json5`, `content/projects/scenes.scripts.json5`
- Modify: `src/plugins/projects/index.tsx`, `src/plugins/projects/strings.ts`
- Test: `tests/projects.test.ts`

**Interfaces**
- Consumes: `nextToShow`, `besides`, `layable`, `shoreNow`, `projectProp`
- Produces: `setupBuild(api: PluginApi, cfg: { lampEvery: number; benchEvery: number }): { deck(route: readonly Cell[], shore: Shore): void; props(project: string, s: ProjectState, shore: Shore): void }`; события `'projects:stage': { project: string; stage: string }`, `'projects:finished': { project: string }`

- [x] **Step 1: Написать падающий тест сцен**

```ts
import { checkScript } from '../src/plugins/scenes/script'

it('has a scene for every stage, with nothing missing in it', () => {
  const scripts = new Map(all<{ id: string }>('scenes.scripts').map((s) => [s.id, s]))
  for (const st of all<{ id: string; scene: string }>('projects.stages')) {
    expect(scripts.has(st.scene), st.id).toBe(true)
    expect(checkScript(scripts.get(st.scene) as never), st.scene).toEqual([])
  }
})
```

Run: `npx vitest run tests/projects.test.ts`, Expected: FAIL, сцен нет

- [x] **Step 2: Записать контент**

Четыре сцены по 2–3 реплики Капы, тексты ключами, `cast` как в `content/lighthouse/scenes.scripts.json5`. Блок `projects:boardwalk`: текстура `core:planks`, звук шага `core:step_wood`, теги только `core:ground`. Без `landscaping:paved` он не попадает в рейтинг до HEY-20. Воксельная модель `projects:stake`.

- [x] **Step 3: Реализовать `build.ts`**

- `deck`: на клетках из `layable` заменить верхний блок на `projects:boardwalk`. Занятые и затопленные клетки пропустить. Блоки хранит сам мир, при загрузке их не перестилать.
- `props`: убрать `projectProp` этого проекта, кроме таблички, и поставить заново по `shown`. При `shown` 1 — колышки через каждые 4 клетки; с 2 колышков нет; с 3 — скамейки `decor:bench` / `natural` и фонари `decor:lamp` / `white`. Ставить их через `decor:pieces.place`, иначе фонари не светятся, и добавлять компонент `projectProp`.
- Хуки `decor:canTake` и `decor:canPush` возвращают `false` для `projectProp`.

- [x] **Step 4: Очередь показа в `index.tsx`**

Система `projects:show`, фаза `update`, `outdoors: true`, проверка раз в 0,5 с. Если `nextToShow` не `null`, окна закрыты и `scenes:play.current` пуст:
1. построить этап и увеличить `shown`;
2. если этап последний и `api.time.claim('projects:reward:<id>')` — выдать награду, лишнее положить у ног (как `give` в `stories`);
3. отправить `projects:stage`, на последнем ещё `projects:finished`;
4. `api.save.saveNow()`, затем сцена. Ошибка или пропуск сцены ничего не отменяют.

На `session:started` и при выходе на остров вызвать `props`.

- [x] **Step 5: Проверить** — `npx tsc --noEmit && npx vitest run tests/projects.test.ts tests/boundaries.test.ts tests/content.test.ts`, Expected: PASS
- [x] **Step 6: Commit** — `feat(projects): build the trail stage by stage, with scenes and a one-time reward`

---

### Task 5: Прогулки, карта, утро и команда

**Files:**
- Modify: `src/plugins/projects/index.tsx`, `src/plugins/projects/strings.ts`

**Interfaces — Produces:** сервис `'projects:progress': { all(): ReadonlyArray<{ id: string; stage: number; stages: number; done: boolean }> }` для HEY-36, HEY-20 и финала маяка.

- [x] **Step 1: Прогулки**

Когда `shown` равен числу этапов, каждый день `pickDaily(ids, cfg.strollers, seed, dayIndex, 'projects:stroll')` выбирает гуляющих; пересчитывать на `time:day` и `session:started`. `villagers:activity` в часы прогулки возвращает `own`, но не вместо `sleep`, `home` или уже выбранного `own`. `villagers:spot` отвечает только тем, кого отправил сам плагин: у соседа из `stories` своё место есть в любой час, и иначе он ушёл бы туда.

- [x] **Step 2: Карта и утро**

Значок `projects:sign` (🪧, `order: 7`, `places`, переиспользует массив), пока проект не закончен. Раздел `daily:sections` `projects:today`, `order: 27`: до начала зовёт к табличке, дальше называет текущий этап.

- [x] **Step 3: Сервис и команда**

`projects` печатает состояние; `projects fill` закрывает текущий этап; `projects go` переносит к табличке; `projects reset` убирает вещи и состояние, настил остаётся.

- [x] **Step 4: Проверить** — `npx tsc --noEmit && npx vitest run tests/projects.test.ts tests/boundaries.test.ts`, Expected: PASS
- [x] **Step 5: Commit** — `feat(projects): evening walks, map mark, morning note and command`

---

### Task 6: Проверка в игре и документы

**Files:**
- Modify: `docs/05-plugins.md`, `docs/04-roadmap.md`

- [x] **Step 1: Пройти в игре (`npm run dev`)**

- новый остров: утренняя заметка → табличка → четыре этапа, каждый другим видом вклада;
- этап 4 закрыть разговором у соседа дома: сцена начинается после выхода;
- перезагрузить страницу сразу после последнего вклада, до сцены: этап достраивается, награда одна;
- перевести дату вперёд и назад: награда не повторяется;
- поставить вещь на маршрут до этапа 2: вещь на месте;
- фонари светят вечером; скамейку нельзя забрать или толкнуть; настил не снимается набором дорожек и лопатой;
- сейв без плагина `projects` загружается, проект доступен;
- в консоли нет ошибок. Снять готовую тропу днём и вечером.

- [x] **Step 2: Документы**

Раздел «Общие проекты (`projects`)» в `docs/05-plugins.md`: реестры, сервис, события, команда. В `docs/04-roadmap.md` под этапом 36 добавить строку пилота HEY-28 с отметкой `[x]`; общие пункты этапа не закрывать.

- [x] **Step 3: Commit** — `docs: community projects plugin and HEY-28 pilot`
- [ ] **Step 4: Спросить пользователя о полном прогоне** (`npm run check`, e2e) перед влитием
