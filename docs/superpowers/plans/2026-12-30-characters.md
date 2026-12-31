# Персонажи: девять моделей, свет, погода и движение — план работ

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** заменить девять воксельных персонажей скелетными моделями и дать всем скелетным персонажам контур от света, погоду, тень стоп и живое движение.

**Architecture:** модели проходят прежний конвейер (`rig_fit.py` → `close_seams` → `skin_pictures`) и садятся на скелет мальчика. Свет и погода живут в материале персонажа (`skinSurface.ts`), новых проходов кадра нет. Движение — слои поверх прежних клипов в `Anim`; силу задают данные персонажа.

**Tech Stack:** TypeScript, three.js 0.187, Vitest, zod, Blender `bpy` 5.3.1 (только для обработки), meshoptimizer.

**Spec:** `docs/superpowers/specs/2026-12-30-characters-design.md`

## Global Constraints

- Плагины импортируют только `@sdk` и `@shared/*`; игровой код нескольких плагинов — в `src/shared/`.
- Числа — в конфиге (`render.characters` или `api.config.define`), у каждого эффекта своя ручка, `0` выключает.
- Каждый кадр и тик — без аллокаций. Файл не длиннее 600 строк (`museum/index.tsx` уже 577).
- `Math.random` в плагинах только для украшения; список в `tests/architecture/random.test.ts` не растёт.
- Полный файл персонажа: 10–20 тыс. треугольников, картинки 1024². Лёгкий: около 5 тыс. и 512². Открытых рёбер ≤ 0,6 %.
- `dist/index.html` ≤ 100 МБ (100 000 000 байт); сейчас 82 167 475.
- Без новых источников света, проходов кадра, 32-битных текстур и запросов видимости. Белого ореола нет.
- Клипы новые не добавляем. Форма сейвов не меняется; если меняется — версия, миграция, тест.
- Код и коммиты на английском. Во время работы — `npx tsc --noEmit` и точечный `npx vitest run <файл>`; перед пушем — `npm run check`.
- Исходники Meshy лежат в `incoming/` (в `.gitignore`), в репозиторий не попадают.
- Ветка `claude/upbeat-ride-xppgp5`, один релиз в конце. PR — только по просьбе автора.

## Review Focus

1. Персонаж начинает или кончает идти посреди жеста: жест продолжается, ноги не замирают и не прыгают (задача 17).
2. Модель выгружена, а персонаж вернулся в кадр или его ждёт портрет: он появляется, а не остаётся пустым местом (задача 5).
3. Мира в сцене у маяка, а игрок пришёл в музей: стол пуст, но подарить находку можно (задача 10).
4. Герой вошёл в дом заснеженным и вышел: снег сошёл внутри и копится заново снаружи (задача 14).
5. Качество переключили на ходу: персонаж сменил файл, новые эффекты соответствуют уровню, никто не пропал (задача 15).

## Файлы

| Файл | За что отвечает |
|---|---|
| `tools/models/pack_glb.mjs`, `fit_character.mjs`, `rig_measure.py` (новые) | распаковка и упаковка GLB, весь путь одной командой, замер пропорций |
| `content/{events,workshops,museum}/models/*.glb` + `models.json5` | модели и их данные |
| `src/engine/models/skinnedShelf.ts` (новый) | сколько персонажей пользуются шаблоном и когда его освободить |
| `src/engine/models/reach.ts` | рука к точке: левая и правая |
| `src/shared/keeper.ts`, `src/shared/seatedKeeper.ts` (новые) | персонаж-предмет комнаты; персонаж за столом |
| `src/engine/render/skinLight.ts` (новый) | контур, уши, свет лица: числа на CPU и тот же GLSL |
| `src/engine/render/wornWeather.ts`, `wornShader.ts` (новые) | снег и вода на персонаже: счёт и рисунок |
| `src/engine/models/upperMoves.ts`, `gaitLayer.ts`, `softDrive.ts` (новые) | жест верхом тела; походка; виляние и вздрагивание |
| `src/shared/idle.ts` (перенос из `plugins/characters`) | жесты без дела с привычками |

---

## Этап 1. Бруно

### Task 1: Обработка моделей без локального Blender

**Files:** Create `tools/models/pack_glb.mjs`, `tools/models/fit_character.mjs`, `tools/models/rig_measure.py`; Modify `tools/models/rig_fit.py`, `docs/20-visual-rules.md`; Test `tests/tools/pack-glb.test.ts`

**Interfaces — Produces:**
- `unpackGlb(bytes: Uint8Array): Buffer` — тот же файл без `EXT_meshopt_compression`; `packSkin(bytes: Uint8Array): Buffer` — меш по раскладке, которую читает `readSkin`.
- Поля `characters.json`: `scale` (множитель исходника), `raise` (на сколько градусов поднять руки до горизонтали).
- `node tools/models/fit_character.mjs <ключ> <out.glb> --python <python с bpy> [--triangles 16000]` пишет `<out>.glb` и `<out>_light.glb`.

- [ ] **Step 1: тест** `tests/tools/pack-glb.test.ts`, на `content/villagers/models/bublik.glb`:

```ts
it('unpacks a character and packs it so that the tools read the same mesh', () => {
  const plain = unpackGlb(file)
  expect(jsonOf(plain).extensionsUsed).not.toContain('EXT_meshopt_compression')
  const [was, now] = [readSkin(file), readSkin(packSkin(plain))]
  expect(now.index.length).toBe(was.index.length)
  expect(now.position.every((v, i) => Math.abs(v - was.position[i]!) < 1e-3)).toBe(true)
  expect(boneNames(packSkin(plain))).toEqual(boneNames(file))
})
it('unpacks the clips too', () => expect(jsonOf(unpackGlb(boy)).animations).toHaveLength(10))
```

- [ ] **Step 2:** `npx vitest run tests/tools/pack-glb.test.ts` — FAIL, модуля нет.
- [ ] **Step 3:** написать `pack_glb.mjs` на `meshoptimizer` (`decodeGltfBuffer`, `encodeGltfBuffer`); новых зависимостей не добавлять. Каждый атрибут — свой `bufferView`, без `byteOffset` и нормализации.
- [ ] **Step 4:** тест проходит.
- [ ] **Step 5:** `rig_fit.py`: `scale` применяется в `import_mesh` к исходнику до опускания ног на 0. `raise` поворачивает вершины вокруг `(±shoulder, armZ)`; маска — прежняя формула руки, но от наклонной оси. Сжатие выключается ключом `--plain`. Предпросмотр остаётся для машин с видеокартой: здесь Workbench не запускается.
- [ ] **Step 6:** `rig_measure.py <glb> <scale>` печатает ширину и глубину по слоям высоты 0,1 и ось руки по шагам 0,08. `fit_character.mjs`: распаковать `content/player/models/boy.glb` во временную папку → `rig_fit.py --plain` дважды (полный и лёгкий) → `packSkin` → `close_seams.mjs`.
- [ ] **Step 7:** описать команду в `docs/20-visual-rules.md`; `npx tsc --noEmit`; коммит `tools: fit a character without a local Blender`.

### Task 2: Бруно — модель и данные

**Files:** Create `content/events/models/bruno.glb`, `bruno_light.glb`; Modify `tools/models/characters.json`, `content/events/models.json5`, `tests/helpers/cast.ts`; Test `tests/tools/visual-rules.test.ts`

**Interfaces — Consumes:** команда из Task 1. **Produces:** модель `events:bruno`; `CAST` и `EVERYONE` включают пакет `events`; функция `skinnedIn` терпит пакет без скелетных моделей.

- [ ] **Step 1: тест** в `visual-rules.test.ts`: `it('every skinned character says what it is made of')` — у каждой записи с `skinned` есть `surfaces` с хотя бы одним `fur`, `hair`, `skin` или `wool`. В `cast.ts` добавить `events` в `CAST`, `EVERYONE` и список `cast()`.
- [ ] **Step 2:** запись `bruno`, проверенная в пробном прогоне (15 962 треугольника, 0,39 % открытых рёбер, 608 + 211 КБ):

```json
"bruno": { "src": "incoming/badger-traveller.glb", "scale": 1.9, "hip": 0.44, "neck": 1.12, "armZ": 1.0, "armY": -0.03,
  "shoulder": 0.3, "wrist": 0.74, "leg": 0.16, "legR": 0.16, "armR": 0.135, "bodyX": 0.41, "spread": 12, "midY": -0.05,
  "rigid": [["spine.003", -0.5, 0.5, 0.17, 0.9, 0.45, 1.32]] }
```

- [ ] **Step 3:** обработать. У лёгкого файла в пробе 0,75 % открытых рёбер при пределе 0,6 %: взять 6000 треугольников или прогнать `close_seams` от полного файла, пока не станет ≤ 0,6 %.
- [ ] **Step 4:** `skin_pictures.mjs`: закрасить глаза, если они рисуются игрой; приглушить нарисованные блики; почти чёрные ткани поднять до яркости не ниже 0,03 (линейной).
- [ ] **Step 5:** запись `skinned` по образцу `villagers:bublik`: `eyes`, `mouth`, `surfaces`, `soft` (уши, лямки, рюкзак с `most: 5`), `wide` (из теста breadth), `height: 1.6`, `light: 'events:bruno_light'`, `clipsFrom: 'player:boy'`.
- [ ] **Step 6:** `npx vitest run tests/tools/visual-rules.test.ts tests/tools/seams.test.ts tests/engine/models/breadth.test.ts tests/engine/models/cast-walk.test.ts tests/engine/models/clipping.test.ts tests/plugins/faces` — PASS. Исключение в clipping — только с причиной в комментарии.
- [ ] **Step 7:** коммит `content: Bruno as a skinned character`.

### Task 3: Гость со скелетной моделью

**Files:** Create `src/plugins/events/standing.ts`; Modify `src/plugins/events/index.tsx`, `content/events/events.guests.json5`; Test `tests/plugins/events/guest-skin.test.ts`

**Interfaces — Produces:** `GuestDef.skin?: string` (и в zod-схеме); `standing.ts`: `guestTurn(from, to, talk: Cutscene | undefined): number` — направление гостя к игроку, в разговоре через `talk.cheat`.

- [ ] **Step 1: тесты** на настоящем плагине с `fakeGame` (образец — `event-decor.test.ts`):

```ts
it('comes in the skinned body, with a shadow as wide as it is', ...)  // model.skin === 'events:bruno'; parts.head остаётся; blobShadow.radius === breadth.side
it('comes as the voxel figure when the content has no skin', ...)      // 'skin' in model === false, radius 0.34
it('looks at the player who comes up and no longer when they leave', ...) // characters:pose.gaze(e, player) → gaze(e, null)
it('leaves the turning to the talk while one is open', ...)            // rotY === talk.cheat(face)
```

- [ ] **Step 2:** запустить, FAIL. **Step 3:** реализовать; ширина — `api.render.models.breadth(model)`. **Step 4:** PASS.
- [ ] **Step 5:** `skin: 'events:bruno'` в `events.guests.json5`; `npx vitest run tests/plugins/events tests/engine/models/figures.test.ts`; коммит `events: guests may wear a skinned body`.

### Task 4: Кадры рядом с соседями и остановка

**Files:** Modify `tools/shots.mjs`

- [ ] **Step 1:** сцены `cast-guests`, `cast-mentors`, `cast-snow`, `cast-rain`, `cast-lamp`, `cast-against-sun`: ряд из фигур `{ shape: 'rig', ref: 'core:chibi', skin }` на `spots.stage`; рядом всегда два прежних соседа (`villagers:bublik`, `villagers:pugovka`). Несуществующий `skin` пропускается с предупреждением.
- [ ] **Step 2:** снять «до» с основной ветки: `figure-*` и `cast-*`, качество `medium` и `high`. Один запуск идёт около двух минут, поэтому сцены — одним списком `--only`.
- [ ] **Step 3:** `npm run check`, пуш, кадры Бруно «до» и «после» — автору. **Остановка: дальше только после его ответа.**

### Task 5: Предел размера и выгрузка из памяти

**Files:** Create `tools/size_limit.mjs`, `src/engine/models/skinnedShelf.ts`; Modify `.github/workflows/test.yml`, `.github/workflows/publish.yml`, `src/engine/models/SkinnedLibrary.ts`, `src/engine/engineConfig/render.ts`, `src/engine/render/look.ts`; Test `tests/tools/size-limit.test.ts`, `tests/engine/models/skinned-shelf.test.ts`

**Interfaces — Produces:** `class Shelf<T> { take(key, load: () => Promise<T | null>): Promise<T | null>; giveBack(key): void; tidy(dt: number, keep: number): void; clear(): void }` с `free: (t: T) => void` в конструкторе; `render.characters.keep` — секунды, по умолчанию 180, `0` — хранить всегда.

- [ ] **Step 1: тесты.** `size_limit.mjs <файл> [байт]`: код 1 и сообщение с размером при 100 000 001, код 0 при 100 000 000. Полка:

```ts
it('frees what nobody has used for so long', ...)            // giveBack, tidy(181, 180) → free вызван один раз
it('keeps what is on stage, however long', ...)
it('counts who asked before the file came', ...)             // take без ответа + tidy(999) → не освобождён
it('reads the file again for whoever comes back', ...)       // load вызван второй раз, view не пуст
```

- [ ] **Step 2:** FAIL. **Step 3:** реализовать. Пользователь считается с момента запроса и возвращается в `Anim.dispose`; портрет — такой же пользователь. Клипы (`motions`) не выгружаются. `tidy` вызывается там же, где обновляется мех (`ModelLibrary`, раз в кадр). **Step 4:** PASS вместе с `skinned.test.ts`, `library-refresh.test.ts`, `gpu-disposal.test.ts`.
- [ ] **Step 5:** шаг `node tools/size_limit.mjs dist/index.html` — в задание Size и в `publish.yml` сразу после сборки; коммит.

---

## Этап 2. Остальные гости

### Task 6: Пип, Мята, Плёс, Корица

**Files:** Create `content/events/models/{pip,myata,plyos,koritsa}{,_light}.glb`; Modify `characters.json`, `content/events/models.json5`, `events.guests.json5`

**Interfaces — Consumes:** Task 1–3. По одному коммиту на персонажа, шаги как в Task 2 (замер → запись → обработка → картинки → `skinned` → тесты → кадр).

Отправные числа (сняты с моделей при `scale: 1.9`; `neck`, `hip`, ноги — по `rig_measure.py`):

| | armZ | armY | shoulder | wrist | armR | bodyX | height | Своё |
|---|---|---|---|---|---|---|---|---|
| pip | 0,78 | 0,03 | 0,30 | 0,62 | 0,09 | 0,40 | 1,70 | помпон и клюв — `spine.005`; полосы шапки закрасить ровно; пальцев нет |
| myata | 0,90 | 0,03 | 0,29 | 0,66 | 0,10 | 0,40 | 1,68 | рога и цветок — `spine.005`, уши мягкие, хвостик — `spine` |
| plyos | 0,88 | −0,02 | 0,30 | 0,70 | 0,11 | 0,40 | 1,70 | поля шляпы — `spine.005`; тёмные пятна на верхе закрасить |
| koritsa | 0,87 | 0,04 | 0,26 | 0,66 | 0,09 | 0,32 | 1,80 | рога — `spine.005`, фартук `skirt`, блики на нём приглушить |

- [ ] **Step 1–4:** по персонажу: тесты из Task 2, Step 6 — PASS; `skin` в `events.guests.json5`.
- [ ] **Step 5:** кадры `cast-guests` днём и на снегу; сравнить плечи с соседями и поправить `height`.

### Task 7: Тексты и снимки

**Files:** Modify `content/events/events.calendar.json5:23`, `src/plugins/events/events.en.json:59`, `src/plugins/festivals/strings.ts`, `tools/models/festivals.py`, `content/festivals/models.json5`

- [ ] **Step 1: тест** в `tests/plugins/festivals/`: ни одна русская строка о Пип не содержит «ушанк», ни одна английская — «ushanka» или «ear flaps». FAIL.
- [ ] **Step 2:** «Пип привёз» → «Пип привезла» (ключ английского меняется вместе). `fest.item.pip_photo`: «Снимок Пип в шапке с помпоном» / “Pip in a bobble hat”; описание и письмо (`strings.ts:74`, `:88`) — «в полосатой шапке с помпоном». Id предметов прежние.
- [ ] **Step 3:** в `festivals.py` у `PIP` — полосатая шапка с помпоном, у `plyos_photo` цвет `b` — бирюзовый `#3f9c9a`; перегенерировать и убедиться, что в diff только эти две модели.
- [ ] **Step 4:** тесты festivals и `tests/integration/english-island.test.ts` — PASS; коммит.

---

## Этап 3. Наставники и Мира

### Task 8: Обе руки к точке в мире

**Files:** Modify `src/engine/models/reach.ts`, `hands.ts`, `skinnedTypes.ts`, `skinnedAnim.ts`; Test `tests/engine/models/hands-on.test.ts`

**Interfaces — Produces:** в `SkinnedAnim`:

```ts
/** Where a hand takes hold in the world, and which way the handle runs there (a unit). Read every frame: change it in place. */
export interface HandSpot { x: number; y: number; z: number; dx: number; dy: number; dz: number }
hands(left: HandSpot | null, right: HandSpot | null): void
/** How far each palm is from its spot now (blocks); Infinity without one. */
readonly handGap: readonly [left: number, right: number]
```

- [ ] **Step 1: тесты** на `cast(['shop:tosha'])`: через 1 с обе ладони ближе 0,03 блока к точкам в пределах длины руки; `hands(null, null)` за 0,6 с возвращает кости к стойке (< 1°); разовый жест (`once('nod')`) не отрывает руки, `once('cheer')` отрывает; между кадрами кисть не проходит больше 0,06 блока; слишком далёкая точка не выворачивает локоть.
- [ ] **Step 2:** FAIL. **Step 3:** из `SecondHand` выделить `ArmReach` со стороной `side: 1 | -1` (знак локтя, свой кулак) и методом `to(spot, shaft, share)`; прежний `reach(socket, at, share)` вызывает его. Наклон к работе даёт слой `grab` с той же долей. Доля — `smooth(taken) * (1 - cover)`, для `nod` и `STILL_HOLDING` `cover` не учитывается.
- [ ] **Step 4:** PASS, и `hands`-тесты топора и лопаты без изменений; коммит.

### Task 9: Ия, Руна, Лукьян

**Files:** Create `content/workshops/models/{iya,runa,lukyan}{,_light}.glb`, `src/shared/keeper.ts` (перенос из `src/plugins/shop/keeper.ts`), `src/plugins/workshops/mentor.ts`; Modify `craft.ts`, `rooms.ts`, `talk.tsx`, `src/plugins/shop/room.ts`, `content/workshops/{models,rigs,workshops.trades}.json5`, `characters.json`, `tests/architecture/random.test.ts` (путь); Test `tests/plugins/workshops/{workshop-craft,workshop-rooms,workshops}.test.ts`

**Interfaces:**
- Consumes: `SkinnedAnim.hands`, `handGap`, обработка из Task 1.
- Produces: `makeKeeper(api, look: KeeperLook)`; `KeeperLook.ref: string` — воксельная запаска; `Keeper.moves: SkinnedAnim | null`. `craft.ts`: `contact(kind, pose, side, out: HandSpot): HandSpot` в осях наставника; `CraftPose` без `armL/armR/lean`; `MENTOR`, `reach`, `pawGap` удалены. `mentor.ts`: `setMentor(api, trade, floor): Mentor` с `update(dt, { talking, near, working })` и `remove()`.

| | armZ | armY | shoulder | wrist | armR | bodyX | height | Своё |
|---|---|---|---|---|---|---|---|---|
| iya | 1,05 | 0,03 | 0,30 | 0,74 | 0,12 | 0,40 | 1,47 | очки и усы — `spine.005`, сумки и круглый хвост — `spine` |
| runa | 0,96 | −0,02 | 0,30 | 0,66 | 0,10 | 0,40 | 1,55 | кудри `wool`, уши мягкие, кисти — `spine` |
| lukyan | 0,93 | −0,17 | 0,30 | 0,74 | 0,14 | 0,42 | 1,60 | `raise: 22`; хвост до земли и вбок — `spine`; рыжее пятно сзади на бёдрах закрасить |

- [ ] **Step 1:** перенести `keeper.ts`, тесты магазина — PASS; коммит.
- [ ] **Step 2:** три модели, как в Task 6; `workshops` — в `cast.ts`; по коммиту.
- [ ] **Step 3: тесты работы:** на `cast()` каждого наставника `handGap` < 0,05 блока у обеих рук во всех 200 точках цикла его ремесла; прежние проверки хода инструмента (стена, челнок, лоза) сохраняются.
- [ ] **Step 4: тесты комнаты:** герой просто рядом (< 2,5 блока) — работа идёт, взгляд на героя; открыт `workshops:talk` — `hands(null, null)`, инструмент останавливается, тело поворачивается к герою; после закрытия — снова за работу; уход из комнаты и `draw()` вызывают `remove()` ровно по разу; без файла модели комната не падает.
- [ ] **Step 5:** реализовать `mentor.ts` (логика наставника уходит из `rooms.ts`). `CRAFTS[kind].at` подобрать под длину рук так, чтобы прошёл Step 3; место инструмента в комнате берёт то же число.
- [ ] **Step 6:** удалить воксельные `*_mentor` из `rigs.json5` и `models.json5`, поправить старые проверки «наставник — риг из частей»; кадры `craft-kiln,craft-loom,craft-grove`; коммит.

### Task 10: Мира за столом

**Files:** Create `content/museum/models/mira{,_light}.glb`, `src/shared/seatedKeeper.ts`; Modify `src/plugins/administration/keeper.ts`, `src/plugins/visitors/index.ts:98`, `src/plugins/museum/{furniture,interior,hallLook,hallConfig,index}`, `content/museum/{museum.dialogue,rigs,models}.json5`, `src/plugins/museum/museum.en.json:134`, `tools/models/museum.py` (запись `museum:mira` — строкой в генераторе, как `SKINNED` в `onboarding.py`; `models.json5` перегенерировать); Test `tests/plugins/museum/curator-seat.test.ts`, `tests/plugins/administration/hall.test.ts`

**Interfaces — Produces:**

```ts
export interface SeatLook { seat: number; hips: number; turn: number; turnSpeed: number; notice: number; wave: number; near: number; attention: number }
export interface Prop { model: string; at: readonly [number, number, number]; turn: readonly [number, number, number]; scale: number }
export function keepSeat(api: PluginApi, who: string, look: SeatLook, prop?: Prop): SeatedKeeper  // поля и методы прежнего Keeper
```

`interior.curator(): Entity | null`. Настройки места Миры — группа `curator` в `hallConfig` с теми же ключами, что у Капы; `curatorScale` удаляется. `museum.optionalDependsOn` += `visitors`, `characters`.

Отправные числа `mira`: armZ 0,94, armY 0,03, shoulder 0,30, wrist 0,74, armR 0,13, bodyX 0,42, height 1,73; лупа и значок — `spine.003`; тонкие очки не упрощать (проверить кадром лица).

- [ ] **Step 1:** вынести `keepSeat` в `src/shared`, тесты Капы — PASS без изменений по смыслу; коммит.
- [ ] **Step 2:** модель Миры, `museum` — в `cast.ts`; коммит.
- [ ] **Step 3: тесты музея:**

```ts
it('there is one Mira: at the desk while you are in, gone when you leave', ...)
it('stays in her chair through a nod, a wave and a cheer', ...)           // y не меняется, поза seated*
it('takes a find at the desk while Mira is away in a scene', ...)         // people.busy('mira') → окно museum:desk открывается, donate работает
it('works without the visitors plugin', ...)                              // стол пуст, без ошибок
```

- [ ] **Step 4:** реализовать: `mira: { name: 'Мира', skin: 'museum:mira', ref: 'core:chibi', head: 'villagers:head_bear', colors: { s: '#8a5a3a', S: '#d9b48c', t: '#3f6b57', p: '#4a3a30', o: '#3a2a22' } }`; портрет — с `skin`; воксельную капибару убрать из `museum.py` и JSON.
- [ ] **Step 5:** реплика: «Ой, здравствуйте! Я Мира — медведица и, с сегодняшнего дня, смотрительница этого музея. …» / “Oh, hello! I’m Mira, a bear and, as of today, the keeper of this museum. …” — ключ и значение вместе, остальной текст прежний; комментарий в первой строке файла тоже.
- [ ] **Step 6:** тесты museum, administration, visitors, scenes, `english-island`, `tests/architecture` — PASS; `npm run check`; пуш; кадры трёх мастерских и музея — автору.

---

## Этап 4. Свет и окружение

Ручки всех эффектов — в `render.characters` (`engineConfig/render.ts`), в `uniforms.plush`, значения по уровням — в `session/settings.ts`:

| Ручка | Низкое | Среднее | Высокое | Ультра |
|---|---|---|---|---|
| `rimSun` | 0,5 | 0,5 | 0,5 | 0,5 |
| `fillFeet` (доля света у ног) | 0,45 | 0,45 | 0,45 | 0,45 |
| `footShade` | 0,35 | 0,35 | 0,35 | 0,35 |
| `rimLamp` | 0 | 0,4 | 0,5 | 0,5 |
| `earGlow` | 0 | 0,5 | 0,6 | 0,6 |
| `worn` (снег и вода) | 0 | 1 | 1 | 1 |
| `furWind` | 0 | 0,6 | 1 | 1 |
| `softWind` | 1 | 1 | 1 | 1 |

### Task 11: Контур от солнца, лица и ламп

**Files:** Create `src/engine/render/skinLight.ts`; Modify `skinSurface.ts`, `lampShade.ts`, `characterMaterial.ts` (`uniforms.plush`), config, presets; Test `tests/engine/render/skin-light.test.ts`, `skin-surface.test.ts`, `lamp-shade.test.ts`

**Interfaces — Produces:** `sunRim(ndv, ndl, reached): number`, `fillAt(y, feet): number` (`y` в единицах файла), `lampRim(ndv, facing): number`, `SKIN_LIGHT_GLSL` — те же функции; `LampShade` получает вид `'skin'`.

- [ ] **Step 1: тесты:**

```ts
expect(sunRim(0.1, 0.8, 1)).toBeGreaterThan(0.5)
expect(sunRim(0.1, -0.2, 1)).toBe(0)   // с тёмной стороны
expect(sunRim(0.1, 0.8, 0)).toBe(0)    // в тени
expect(sunRim(1, 1, 1)).toBeLessThan(0.01) // лицом к камере
expect(fillAt(1.5, 0.45)).toBe(1); expect(fillAt(0, 0.45)).toBeCloseTo(0.45)
```

и «без ореола»: сумма прежнего контура неба, `back`, ворса и нового контура на белой шерсти (альбедо 0,9) в полдень не ярче 1,15 освещённой солнцем грани, на всей сетке `ndv`, `ndl`.
- [ ] **Step 2:** FAIL. **Step 3:** `sunRim = (1 − ndv)³ · smoothstep(0, 0.6, ndl) · reached`, цвет — `diffuseColor · sunCol`; если сумма выше предела, снижать `uRim` и ворс, а не предел. `fillAt = mix(feet, 1, smoothstep(0.5, 1.2, y))` умножает `uFill`. Лампы улицы — ветка `'skin'` в `withLamps`, лампы комнат — цикл по `NUM_POINT_LIGHTS` в `SUN`.
- [ ] **Step 4:** PASS + `programs.test.ts`, `sheen.test.ts`, `shader-fast-paths.test.ts`; кадры `cast-against-sun`, `cast-lamp`, `figure-*`; коммит.

### Task 12: Просвечивающие уши

**Files:** Modify `src/engine/models/skinKinds.ts`, `softParts.ts`, `SkinnedLibrary.ts`, `skinLight.ts`, `skinSurface.ts`; Test `tests/engine/models/skin-kinds.test.ts`, `skin-light.test.ts`

**Interfaces — Produces:** `setThin(geometry, soft: readonly SoftPart[]): void` — атрибут `thin` (0…1) по `softShare` частей на `spine005` с `mirror: true`; поле `soft[].thin?: boolean` перекрывает правило (рога, помпон, очки). `earGlow(thin, ndl, reached): number`.

- [ ] **Step 1: тесты:** кончик уха Бруно `thin` > 0,7, грудь 0; помпон Пип 0; `earGlow(1, -0.6, 1) > 0.5`, `earGlow(1, 0.6, 1) === 0`, `earGlow(0, -0.6, 1) === 0`, в тени (`reached = 0`) — не больше 0,35 от света.
- [ ] **Step 2–4:** FAIL → `thin · smoothstep(0, 0.6, −ndl) · (0.35 + 0.65·reached)`, цвет `diffuseColor · sunFull · vec3(1, .45, .3)` → PASS; коммит.

### Task 13: Тень под стопами

**Files:** Modify `footPlacement.ts`, `skinnedTypes.ts`, `skinnedAnim.ts`, `Batches.ts` (`BlobBatch`), `EntityRenderer.ts`; Test `tests/engine/models/foot-placement.test.ts`, `tests/engine/render/foot-shade.test.ts`

**Interfaces — Produces:** `SkinnedAnim.soles: readonly [FootSpot, FootSpot] | null`, `FootSpot { x; y; z; yaw; pitch; length; press }` (`press` 0…1 — опора; объекты постоянные); `BlobBatch.foot(spot: FootSpot, alpha: number): void`; `footShade(press, height, sun, strength): number` в новом `src/engine/render/footShade.ts`.

- [ ] **Step 1: тесты:** стоя обе стопы `press` = 1; в шаге поднятая < 0,2; пятно на высоте земли под стопой (ступенька 0,5 — разные `y`); ярче без солнца, чем на солнце; скелетный персонаж рисует 2 пятна стоп и одно широкое в 0,4 прежней силы, воксельный — одно прежнее; вдали (`soles === null`) — одно прежнее; 1000 кадров без новых объектов в `soles`.
- [ ] **Step 2–4:** FAIL → реализация → PASS; кадры `figure-noon`, `figure-night`; коммит.

### Task 14: Снег и вода на персонажах

**Files:** Create `src/engine/render/wornWeather.ts`, `wornShader.ts`; Modify `skinFace.ts` (uniform `uWorn: vec2` у каждого персонажа), `skinSurface.ts`, `EntityRenderer.ts`, `lampShade.ts` и `style.ts` (устаревшие комментарии); Test `tests/engine/render/worn-weather.test.ts`, `skin-surface.test.ts`

**Interfaces — Produces:** `interface Worn { snow: number; wet: number }`; `stepWorn(w: Worn, dt: number, sky: { snowing: number; raining: number; covered: boolean; indoors: boolean }, pace: WornPace): void`; `WornPace` — группа `render.characters.wornPace` в секундах: `snowOn 40, snowOff 15, wetOn 10, dry 45, indoors 6`.

- [ ] **Step 1: тесты:**

```ts
it('gathers in the snow and is gone after it', ...)      // 40 с снегопада → snow 1; 15 с без него → 0
it('gathers nothing under a roof, and melts indoors', ...) // covered: не растёт; indoors: 0 за 6 с, wet > 0 по дороге
it('starts over outside', ...)
it('leaves the eyes and the mouth clean', ...)           // GLSL снега исключает эллипсы uEyeL, uEyeR, uMouth
it('is dry in a portrait', ...)                          // uWorn = 0 без EntityRenderer
```

- [ ] **Step 2:** FAIL. **Step 3:** снег ложится там, где нормаль в мире смотрит вверх (`smoothstep(0.45, 0.8, up)`) и порог шума ниже `snow`; цвет — `uThingSnowColor`. Вода: шерсть, волосы, шерстяное и ткань темнее на 0,25·`wet`, кожа и кожаное — `gloss + 0.35·wet`. `covered` — твёрдая клетка над головой, проверка раз в 15 кадров со сдвигом по `uid`.
- [ ] **Step 4:** PASS; кадры `cast-snow` (Мята, Руна, Пип на снегу), `cast-rain`; коммит.

### Task 15: Ветер, уровни качества и остановка

**Files:** Modify `skinSurface.ts` (`LAYER_VERTEX`), `softMotion.ts`, `skinnedTypes.ts` (`Blending.windX`, `windZ`), `look.ts`, `settings.ts`; Test `tests/engine/models/soft-parts.test.ts`, `tests/engine/render/quality-presets.test.ts`, `tests/engine/models/skinned.test.ts`

- [ ] **Step 1: тесты:** при ветре 1 ухо отклоняется по ветру на 2–8° и не выходит за `most`; в помещении — 0; без ветра поведение пружин прежнее до 1e-6; таблица ручек этого этапа совпадает с пресетами; смена `light` на ходу: старый вид остаётся, пока не пришёл новый файл, затем меняется.
- [ ] **Step 2–4:** FAIL → реализация (сила — прежний `uWind` и направление порывов) → PASS.
- [ ] **Step 5:** `npm run check`; `npm run build`; `node tools/size_limit.mjs dist/index.html`; пуш; кадры «до» и «после» по всем `cast-*` и `figure-*`.
- [ ] **Step 6: Остановка.** Автор оценивает силу эффектов и сравнивает «Среднее» на своём iPhone с опубликованной игрой. Если медленнее, на «Среднем» ставим 0 по порядку: `furWind`, `rimLamp`, `earGlow`, `worn`. Дальше — после его ответа.

---

## Этап 5. Движение

### Task 16: Походка по виду

**Files:** Create `src/engine/models/gaitLayer.ts`; Modify `defs.ts` (`skinned.gait`), `skinnedTypes.ts`, `skinnedAnim.ts`, данные моделей; Test `tests/engine/models/gait-layer.test.ts`, `cast-walk.test.ts`

**Interfaces — Produces:** `skinned.gait?: { roll: number; shift: number; bounce: number }` — градусы, доли высоты бёдер; `gaitAt(step, contact, g, out: { roll; side; up }): void`.

- [ ] **Step 1: тесты:** наклон к опорной ноге; период — один шаг-цикл, стык без скачка (< 0,01); при нуле всё ноль; в стойке слоя нет.
- [ ] **Step 2:** FAIL. **Step 3:** слой умножается на долю ходьбы и свободы (`grounded`), до постановки стоп.
- [ ] **Step 4:** данные: Пип `roll 7, shift .05`; Мира `roll 4, shift .035`; Корица `roll 3, shift .03`; Мята и Руна `bounce .035`; Лукьян `roll 3`. `cast-walk` — PASS в прежних пределах (стопа < 0,12, бёдра < 0,22); если нет — уменьшать данные, не пределы. Коммит.

### Task 17: Жесты на ходу

**Files:** Create `src/engine/models/upperMoves.ts`; Modify `defs.ts` (`moves.*.upper`), `skinnedTypes.ts` (`Template.uppers`), `SkinnedLibrary.ts`, `skinnedAnim.ts`, `content/player/models.json5`; Test `tests/engine/models/upper-moves.test.ts`

**Interfaces — Produces:** `moves[name].upper: boolean` (по умолчанию `false`; `true` у `nod`, `wave`, `cheer`, `clap`, `point`, `sad`); `class UpperShot { constructor(body, clip); lay(time: number, share: number): void }` — кости от `spine001` вверх.

- [ ] **Step 1: тесты** на `cast(['villagers:bublik'])`, идущем 1,7 блока/с:

```ts
it('waves without stopping the legs', ...)        // бедро за шаг качается не меньше 90 % от ходьбы без жеста; кисть выше плеча
it('goes on waving when it stops or sets off halfway', ...) // ни одна кость не поворачивается за кадр больше чем на 12°
it('stands and waves as before', ...)             // поза стоящего совпадает с прежней до 0.5°
it('chops with the whole body', ...)              // 'chop' на ходу по-прежнему берёт ноги
```

- [ ] **Step 2:** FAIL. **Step 3:** для `upper` при доле ходьбы `m = 1 − idle` вес действия в миксере `cover·(1 − m)`, остаток докладывается на верхние кости: `share = cover·m / (1 − cover·(1 − m))`. Стопы, наклоны и бёдра используют `cover·(1 − m)`. Интерполянты создаются один раз на движение.
- [ ] **Step 4:** PASS + все тесты `tests/engine/models/skinned*.test.ts`, `clipping`; коммит.

### Task 18: Живые уши и хвосты

**Files:** Create `src/engine/models/softDrive.ts`; Modify `defs.ts` (`soft[].wag`, `soft[].twitch`), `softParts.ts`, `softMotion.ts`, `skinnedTypes.ts` (`SkinnedAnim.glad(share: number)`), `src/plugins/characters/index.ts`; Test `tests/engine/models/soft-drive.test.ts`

**Interfaces — Produces:** `wag?: { deg: number; freq: number; up?: boolean }`, `twitch?: { deg: number; every: number }`; `glad(share)` — 0…1, затухает сама за 2,5 с.

- [ ] **Step 1: тесты:** без `glad` хвост не виляет; `glad(1)` — размах равен `deg` ±15 % и сходит за 2,5 с; `up` — вверх-вниз (Лукьян: 14°, 0,5 Гц); уши вздрагивают в среднем раз в `every` с и не вместе; всё в пределах `most`; хвост не уходит под землю.
- [ ] **Step 2–4:** FAIL → реализация: привод сдвигает точку покоя пружины → PASS. `characters` вызывает `glad` при `cheer`, `wave`, `clap` и когда герой подошёл ближе 2,5 блока впервые за минуту.
- [ ] **Step 5:** данные для всех персонажей с хвостами и ушами; коммит.

### Task 19: Свои привычки

**Files:** Create `src/shared/idle.ts` (перенос); Modify `src/plugins/characters/index.ts`, `src/plugins/villagers/index.ts`, `src/plugins/events/index.tsx`, `src/plugins/visitors/index.ts`, `src/shared/keeper.ts`, `content/villagers/villagers.personalities.json5`, `content/events/events.guests.json5`, `content/workshops/workshops.trades.json5`; Test `tests/plugins/characters/idle.test.ts`

**Interfaces — Produces:** `interface Habits { tempo?: number; moves?: Readonly<Record<string, number>> }` — множители к общим весам; `Idler.stand(dt, rules, around, has, habits?)`; сервис `characters:pose` += `habits(e: Entity, h: Habits | null): void`; `KeeperLook.habits?`.

- [ ] **Step 1: тесты:** без привычек последовательность при том же зерне прежняя; `moves: { yawn: 0 }` — ни одного зевка за час; `tempo: 2` — вдвое чаще (±10 %); имя не из списка жестов в контенте — ошибка теста контента.
- [ ] **Step 2–4:** FAIL → реализация → PASS.
- [ ] **Step 5:** данные: у 12 характеров (соня зевает втрое чаще, спортсмен тянется, скромница реже, книжник смотрит вниз), гостей, наставников и Миры; коммит.

### Task 20: Лейка в лапе

**Files:** Modify `src/plugins/villagers/routine.ts:410-421`; Test `tests/plugins/villagers/` (рядом с тестами распорядка)

- [ ] **Step 1: тест:** сосед поливает — лейка в руке, пока `biped.action.name === 'water'`, затем прежний предмет; прервали (разговор, выход в сцену, сохранение) — тоже прежний. FAIL.
- [ ] **Step 2–3:** `b.pouring: { before: number | null } | undefined`: возврат предмета, когда действие кончилось или сменилось; в сейв не попадает (сохранение видит прежний предмет). PASS; коммит.

---

## Этап 6. Завершение

### Task 21: Документы и полная проверка

**Files:** Modify `docs/02-architecture.md`, `docs/05-plugins.md`, `docs/07-graphics.md` (пункт о `surfaceWeather.ts`, размер, свет персонажей), `docs/20-visual-rules.md`, `docs/04-roadmap.md` (строка 857: ободок уже есть, осталось сделанное здесь; строки о Мире-капибаре); Create `changes/characters.md` (`bump: minor`, заголовок `### Персонажи`)

- [ ] **Step 1:** документы и `changes/`. Проверить поиском, что нигде в `src`, `content`, `docs` Мира не названа капибарой.
- [ ] **Step 2:** `npm run check` и `npm run build` — PASS; `size_limit` — PASS, размер записать в отчёт.
- [ ] **Step 3:** ревью всей ветки свежим рецензентом; исправить найденное.
- [ ] **Step 4:** пуш; автору — итоговые кадры, размер файла и список того, что проверено, а что нет. Прогулки e2e — по его слову. PR — по его просьбе.
