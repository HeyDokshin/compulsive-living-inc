# HEY-69 · Визуальный пилот «деревня → берег»: план

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** маршрут дом → музей → речка → море, герой и Бублик выглядят как концепты в четырёх погодах, без потери FPS, и есть правила для раскатки.

**Architecture:** сначала воспроизводимые кадры, потом по одному изменению с парой «до / после». Числа — в zod-конфигах, чистая логика (расстановка, снег, туман, цвет луж) — в модулях без three.js, картинка — в уже существующих шейдерах и проходах.

**Tech Stack:** TypeScript strict, zod, JSON5, three.js, `postprocessing`, Vitest, Playwright.

**Spec:** [дизайн](../specs/2026-12-17-hey-69-visual-pilot-design.md). Цели: `docs/concepts/01`, `03`, `05`, `07`, `08`, `10-weather.jpg`.

## Global Constraints
- Плагины импортируют только `@sdk`; новое в рендере сначала добавляется в SDK.
- Горячие пути не аллоцируют. Никаких магических чисел в системах.
- Не меняем: рельеф, вероятности погоды, формат сейвов, тонмаппинг `neutral`, камеру, размытие (его нет).
- Лимиты `tests/e2e/quality.e2e.ts` не поднимаем. Треугольников и вызовов в каждом кадре «после» — не больше «до».
- «Низкое» и путь без HDR остаются читаемыми.
- В работе: `npx tsc --noEmit` и `npx vitest run <файл>`. `npm run check` и e2e — только по команде пользователя.
- Коммиты локальные. Push, PR и записи в Linear — с разрешения пользователя.

## Review Focus
1. Старый сейв: собранные кусты и цветы не появляются снова, прежние дикие кусты не исчезают (задача 4).
2. Кусты на новых местах не закрывают предметы и проход по тропе (задача 4).
3. Снег на тропе тоньше: ноги, следы и предметы стоят на видимой поверхности, CPU и шейдер согласны (задача 8).
4. Вход в дом в туман и метель: в комнате нет ни тумана, ни хлопьев (задача 9).
5. «Низкое» без прохода дымки: туман всё равно виден (задача 9).

## Настройка на глаз
Где шаг говорит «подобрать», порядок один: изменить значение, `npm run build`, `node tools/shots.mjs --only <кадр>`, сравнить с концептом. Остановиться, когда выполнен признак готовности из шага. В коммит идёт итоговое значение по умолчанию в схеме.

---

## PR 1 · Съёмка и правила

### Task 1: Кадры пилота и «до» (HEY-64)
**Files:** Modify `tools/shots.mjs`, `docs/09-concept-gap-matrix.md`. Create `docs/concepts/pilot-before-*.jpg`.

**Produces:** имена кадров, которыми пользуются все задачи: `20-museum-golden` (май, 17:30, `clear`), `21-museum-storm` (май, 18:02, `storm`), `22-museum-blizzard` (январь, 17:00, `snowfall`), `23-museum-fog` (май, 7:30, `fog`), `24-sea-shore`, `25-sea-shore-closeup`, `26-route-wide`, `27-pair-idle`, `28-pair-walk`.

- [ ] Выяснить, почему в `07-player-tool-closeup` нет героя, а в `08-villagers-closeup` жители обрезаны (камера `iso.shot`, рельеф у `spots.player`, растворение у камеры). Исправить причину в съёмке: ровная площадка и прицел по высоте модели.
- [ ] Место музея искать по сущности «Музей» с `blocker` 5 × 5; герой — `x + 3`, `z + d/2 + 4`, zoom 3. Перед погодным кадром ждать 9 с: смена погоды длится `blend` = 8 с.
- [ ] Море: вода, связанная с краем карты, а не ближайшая к песку. `05-summer-shore` оставить речкой.
- [ ] `27`/`28`: герой и Бублик рядом, в покое и на шаге.
- [ ] Проверка: `npm run build && node tools/shots.mjs` — все кадры сняты, герой целиком в `07`, все четверо в `08`, в `24` море. Два запуска `--only 20-museum-golden` дают одинаковые вызовы и треугольники.
- [ ] Сохранить «до», записать вызовы и треугольники, обновить матрицу до v0.61.0 с разделом погоды.
- [ ] Commit: `feat(shots): pilot route, weather and character captures (HEY-64)`

### Task 2: Правила ассетов (HEY-80)
**Files:** Create `docs/20-visual-rules.md`, `tools/glbInfo.mjs`, `tests/visual-rules.test.ts`.

**Produces:** `glbInfo(bytes: Uint8Array): { triangles: number; textures: Array<{ width: number; height: number; bytes: number }>; gpuBytes: number }`; `gpuBytes` = геометрия + ширина × высота × 4 × 4/3 на текстуру.

- [ ] Тесты: файл из одного треугольника даёт `triangles === 1`; текстура 1024² даёт 5 592 405 байт (±1); каждый GLB в `content/**` укладывается в лимит своей группы; у персонажа есть `_light`.
- [ ] Запустить `npx vitest run tests/visual-rules.test.ts`: падает, модуля нет. Реализовать разбор заголовка GLB без зависимостей, тест проходит.
- [ ] Лимиты групп (персонаж, его `_light`, дерево, растение, мебель) взять по текущему максимуму, записать в документ и в тест.
- [ ] Документ: имена, масштаб, начало координат, каналы материалов, лимиты, LOD, упрощения «Низкого», палитра и свет (дополняется в задачах 3–10).
- [ ] Провести `content/player/models/boy.glb` и одну текстуру земли через однофайловую сборку; записать отдельно байты в сборке и память GPU.
- [ ] Commit: `docs(art): asset and material rules, checked by a test (HEY-80)`

---

## PR 2 · Маршрут в ясную погоду

### Task 3: Зелень и золотой час
**Files:** Modify `src/plugins/meadow/index.ts`, `src/engine/engineConfig.ts`, `src/engine/render/dayCycle.ts`, данные цвета травы. Test `tests/render-fx.test.ts`.

- [ ] Тест: в 17:24 солнце теплее неба (`sun.r − sun.b > 0.3`, `sky.b > sky.r`) и набор эффектов «Среднего» из теста HEY-81 не изменился.
- [ ] Подобрать цвет травы, `warmth`, `saturation` и ключ 17.4. Готово, когда в `20-museum-golden` освещённая трава зелёная, а не оливковая (средний оттенок 80–105°), тени холоднее света, стены музея кремовые, а не оранжевые.
- [ ] Проверить полдень и `03-spring-wide`: не стало серо или кисло.
- [ ] Commit: `feat(render): greener lawns and a cleaner golden hour`

### Task 4: Луг
**Files:** Modify `src/plugins/meadow/scatter.ts`, `src/plugins/meadow/index.ts`. Test `tests/meadow.test.ts`.

**Produces:** в `MeadowRules` — `borderBush?: number`, `borderBloom?: number` (0…1): добавка к шансу куста и к числу цветов в клетке у тропы, песка или берега; одноимённые поля в конфиге.

- [ ] Тесты: без новых полей результат прежний байт в байт; с `borderBush` у кромки кустов больше, вдали столько же; все прежние кусты и цветы остаются на местах; при `Took.Bush` и `Took.Bloom` в клетке ничего не растёт; на клетке с `worn ≥ 0.2 × 255` кустов нет.
- [ ] Запустить `npx vitest run tests/meadow.test.ts`: новые падают. Реализовать: добавка только увеличивает порог для того же `hash`, поэтому старые растения сохраняются. Тесты проходят.
- [ ] Проверить, что кусты и цветы как предметы не становятся лёгкими деньгами: цена `meadow:bush` и `#garden:wild` на число новых растений. Если доход заметен, снизить добавку, а не менять цены.
- [ ] Подобрать `borderBush`, `borderBloom`, `blooms.share`; уменьшить `tufts` и `turf.blades`, чтобы уложиться в бюджет. Готово, когда в `20-museum-golden` и `26-route-wide` видны группы вдоль троп, открытые поляны остались, треугольников не больше «до».
- [ ] Commit: `feat(meadow): thickets and flowers along trails and banks`

### Task 5: Камни, обрывы, фрукты
**Files:** Modify `src/plugins/boulders/**`, `content/nature/models.json5`, `src/engine/render/ground/cliff.ts`; что ещё — по найденной причине. Test `tests/boulders.test.ts`, `tests/models.test.ts`.

- [ ] Найти причину квадратной ряби на валунах: отключать по одному тень, рельеф материала и нормали. Исправить источник, а не размыть сверху.
- [ ] Найти, почему фрукты на дереве кубические, хотя `nature:fruit_*` описаны как `mesh` из `core:fruits`. Добавить тест на найденную причину, исправить.
- [ ] Обрыв: поднять низ тёмной полосы (`underLip`, `strata`). Готово, когда в `03-spring-wide` на обрыве видны слои породы.
- [ ] Commit: `fix(art): smooth boulders, round fruit, readable cliffs`

### Task 6: Вода
**Files:** Modify `src/engine/render/terrainMaterial.ts`, `src/engine/engineConfig.ts` (`render.water`).

- [ ] Кромка: вместо размытой полосы — чёткая линия с мокрым краем. Пена: тонкие рваные нити вместо белых пятен. Блики на закате ярче порога bloom. Новых проходов нет.
- [ ] Готово, когда в `24`, `25` и `05` видны бирюзовое мелководье, дно и предметы у берега; в `01-winter-closeup` лёд прежний.
- [ ] Commit: `feat(water): crisp shoreline, lacy foam, sunset glints`

---

## PR 3 · Погода

### Task 7: Гроза
**Files:** Modify `src/engine/render/puddles.ts`, `SceneLighting.ts`, `src/engine/engineConfig.ts`, `src/plugins/weather/index.tsx`, `content/museum/models.json5`. Test `tests/weather-ground.test.ts`.

**Produces:** `puddleSky(bg: readonly [number, number, number], gloom: number, dim: number, out: [number, number, number]): void`; настройка `render.terrain.puddleDim` (0…1). В конфиге погоды — `rainWidth`, `rainLength`, `rainOpacity`.

- [ ] Тесты: при `gloom = 0` цвет прежний; при `gloom = 0.72` темнее, чем при 0.3; `out` не создаётся заново.
- [ ] Реализовать и заменить расчёт цвета в `SceneLighting.updateLight`.
- [ ] Дождь: вынести 0.011 × 0.5 и 0.34 в конфиг, сделать струи тоньше.
- [ ] Фонари: `intensity` и `reach` ламп музея, `render.lamps.outdoors`, отражение на мокрой тропе в `lampLight`.
- [ ] Готово, когда в `21-museum-storm` лужи темнее стен музея, у каждого фонаря тёплое пятно с бликом, герой и предметы читаются.
- [ ] Commit: `feat(weather): dark puddles, lamplight on wet paths, finer rain`

### Task 8: Метель
**Files:** Modify `src/engine/render/snowCover.ts`, `ground/snow.ts`, `src/engine/engineConfig.ts`, `src/plugins/weather/index.tsx`. Test `tests/snow-cover.test.ts`.

**Produces:** настройка `render.terrain.snowTrail` (0…1): насколько снег тоньше на протоптанной земле; `snowCover.ts` и GLSL считают её одной формулой по карте `wear`.

- [ ] Тесты: при `snowTrail = 0` высота прежняя; на тропе ниже, чем рядом, и не отрицательная; переход без скачка.
- [ ] Реализовать на CPU и в GLSL. Проверить, что герой, следы и предметы стоят на видимой поверхности.
- [ ] Цвет: белый на солнце, голубой в тени, без лилового. Рельеф: `snowRelief`. Хлопья: больше и разного размера, до предела `Field` в 4000.
- [ ] Готово, когда в `22-museum-blizzard` тропа угадывается, сугробы имеют объём, герой не теряется.
- [ ] Commit: `feat(weather): bluer, deeper snow, trails showing through, a thicker blizzard`

### Task 9: Туман
**Files:** Create `src/engine/render/mist.ts`. Modify `HazeEffect.ts`, `HdrFX.ts`, `Renderer.ts`, `engineConfig.ts`, `src/engine/plugins/PluginApi.ts`, `createPluginApi.ts`, `src/plugins/weather/index.tsx`, `docs/05-plugins.md`. Test `tests/render-fx.test.ts`.

**Produces:** `mistAt(height: number, distance: number, mist: number, look: MistLook): number` (0…1), где `MistLook = { top: number; falloff: number; near: number; range: number; most: number }`; то же в GLSL; `setCover({ mist?: number })` в SDK; настройки `fx.mist`.

- [ ] Тесты: `mist = 0` даёт 0; ниже — гуще; дальше — гуще; не больше `most`; в комнате ядро получает 0.
- [ ] Реализовать в существующем проходе дымки: мировая высота из глубины и обратной матрицы камеры, медленный шум для слоёв. Приглушать насыщенность пропорционально туману.
- [ ] Спрайты `Mist` оставить: с HDR — редкими клочьями, без прохода дымки — с прежней силой.
- [ ] Готово, когда в `23-museum-fog` даль светлее переднего плана, слои стелются у земли, у героя нет мутного пятна; на «Низком» туман виден.
- [ ] Commit: `feat(weather): layered ground mist in the haze pass`

---

## PR 4 · Персонажи, приёмка, решение

### Task 10: Герой и Бублик (HEY-65)
**Files:** Modify `src/engine/render/characterMaterial.ts`, `src/engine/engineConfig.ts`; при необходимости — место, где найдена причина белого пятна.

- [ ] Найти белое пятно у лица в `04-spring-closeup` (герой у дерева): убрать по одному лепестки, силуэт сквозь препятствие и снег. Исправить причину, добавить тест, если она в логике.
- [ ] По кадрам `07`, `08`, `27`, `28` и четырём погодам проверить силуэт, глаза, ткань и контровой свет на светлом и тёмном фоне. Менять только материал и только видимые дефекты.
- [ ] Записать правила персонажей в `docs/20-visual-rules.md`.
- [ ] Commit: `feat(characters): readable rims and eyes, no stray highlight (HEY-65)`

### Task 11: Приёмка и решение (HEY-82, HEY-66)
**Files:** Create `docs/21-visual-pilot.md`, `docs/concepts/pilot-after-*.jpg`. Modify `docs/04-roadmap.md`, `docs/07-graphics.md`.

- [ ] Полный набор кадров «после», таблица вызовов и треугольников. Отдельно четыре погоды на «Низком».
- [ ] В игре: клавиатура, геймпад, касания; сбор предметов на берегу в каждой погоде; вход в дом в туман и метель; сейв v0.60.0; смена даты вперёд и назад; мод из `mods/`; `dist/index.html` по `file://`.
- [ ] `node tools/profile.mjs --quality medium --runs 3` на M5 Pro, «до» и «после». То же на Apple M1 — вместе с пользователем; без него HEY-82 остаётся открытой.
- [ ] По команде пользователя: `npm run check`, `npm run e2e`.
- [ ] Для каждого элемента решение: раскатывать, доработать или отложить; порядок для HEY-83–88; одежда по погоде — предложить отдельной задачей.
- [ ] Commit: `docs(art): pilot results and rollout decision (HEY-82, HEY-66)`
