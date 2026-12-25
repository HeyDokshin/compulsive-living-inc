# 06 · Моды

[English: Start modding](en/modding-getting-started.md)

Мод добавляет в игру своё и меняет чужое, не трогая её файлы. Бывают моды **только из данных** (предметы, поделки, реплики) и **с кодом** (любая механика: у мода тот же API, что у встроенных плагинов).

Живой пример от начала до конца — [mods/beehives](../mods/beehives/main.js): поделка, рецепт, модели, звук, реплики, настройки, сохраняемый компонент, взаимодействие, строка в сводке дня и команда.

## Три способа

1. **В самой игре.** `F4` (или Esc → «Редактор»): выберите, что менять, поправьте поля, «Сохранить». Правки складываются в ваш мод и сразу видны; «Копия» делает новую запись; «Скачать .zip» — файл, которым можно поделиться.
2. **Готовый .zip.** Главное меню → «Моды» → «Установить .zip» (или перетащить файл) → «Применить».
3. **Папка.** `npm run mod -- new my_mod "Мой мод"` создаёт `mods/my_mod`. В `npm run dev` мод перезагружается при сохранении файла; `npm run build` встраивает папку `mods/` в `dist/index.html`. `npm run mod -- pack my_mod` упаковывает мод в `dist/mods/my_mod.zip`.

## Что внутри

```
my_mod/
  mod.json5                   описание
  content/<реестр>.json5      данные: items.json5, decor.pieces.json5, villagers.lines.json5…
  content/textures/*.png      текстуры → my_mod:<имя>
  content/models/*.vox        модели MagicaVoxel → my_mod:<имя>
  config/<плагин>.json5       свои значения настроек любого плагина
  main.js, lib/*.js           код (необязательно)
```

```json5
// mod.json5
{
  id: 'my_mod',              // a-z, 0-9, _ ; это же — пространство имён всех ваших id
  name: 'Мой мод',
  version: '1.0.0',
  author: 'Кто сделал',
  description: 'Что делает',
  sdk: 4,                    // версия SDK, для которой сделан мод
  main: 'main.js',           // без этой строки — мод только из данных
  dependsOn: ['items', 'decor'],   // плагины игры и другие моды
  enabled: true,             // для модов из папки: включён ли, пока игрок не решил иначе
}
```

## Данные

Имя файла выбирает реестр: `items.json5` → `items`, `garden.species.json5` → `garden:species`. Какие реестры есть и какие у записей поля, видно в редакторе (F4) — он строит формы по тем же схемам.

```json5
{
  entries: [{ id: 'my_mod:pie', name: 'Пирог', price: 300, model: 'my_mod:pie' }],
  patch: { 'core:apple': { price: 150, held: { scale: 1.2 } } },   // изменить чужую запись
  tags: { 'core:fruits': ['my_mod:pie'] },                         // добавить в чужой тег
}
```

`patch`: объекты сливаются, остальное (в том числе списки) заменяется целиком. Если запись после правки не проходит проверку, игра оставит исходную. Чаще всего вместо правки чужого достаточно тега: механики ссылаются на теги, а не на id.

| Реестр | Что это |
|---|---|
| `items`, `models`, `rigs`, `blocks`, `textures`, `materials`, `sounds`, `particles`, `prefabs` | основа: предметы, воксельные модели (`fur`, `face`), риги (`round`), блоки, текстуры и процедурные материалы, звуки |
| `decor:pieces`, `crafting:recipes` | поделки (каждый вариант становится предметом) и рецепты |
| `collection:species` | рыбы, насекомые, окаменелости |
| `garden:species`, `nature:trees` | цветы и деревья |
| `villagers:villagers`, `villagers:personalities`, `villagers:lines`, `villagers:moods`, `villagers:questions`, `villagers:requests` | жители, характеры, реплики, настроения, вопросы с тремя ответами, просьбы |
| `stories:arcs`, `stories:chapters` | истории соседей и их главы |
| `shop:shelves`, `economy:market` | полки лавки и цены дня |
| `quests:tasks`, `quests:achievements`, `quests:rewards`, `quests:projects` | задания, достижения, награды, проекты |
| `events:calendar`, `events:guests` | праздники и гости |
| `house:levels`, `house:finishes`, `landscaping:paths`, `weather:types`, `wardrobe:options` | дом, дорожки, погода, внешность |

## Код

`main.js` — обычный ES-модуль, сборка не нужна. Импортировать можно `@sdk` и свои файлы (`./lib/a.js`), больше ничего.

```js
// @ts-check
import { definePlugin, z } from '@sdk'

export default definePlugin({
  id: 'my_mod',                      // id мода (или my_mod_что_то, если плагинов несколько — тогда массив)
  dependsOn: ['items'],
  setup(api) {
    const cfg = api.config.define(z.object({ gift: z.number().default(1) }))   // ползунок в F2
    api.events.on('time:day', () => api.ui.toast(`Доброе утро, ${api.session.player}!`))
  },
})
```

Всё, что умеет `api`, — в [05-plugins.md](05-plugins.md). Интерфейс без JSX: `h('div', {}, 'текст')` из `@sdk`. Внутри репозитория типы работают и в `.js` (`// @ts-check`, `npm run typecheck` проверяет `mods/`); свои компоненты и события объявляйте в `types.d.ts` мода.

`@sdk` экспортирует: `definePlugin`, `z`, `h`, `Fragment`, хуки (`useState`, `useEffect`, `useMemo`, `useRef`, `useCallback`), сигналы (`signal`, `computed`, `effect`, `batch`, `useSignal`, `useComputed`), `ui` (кнопки, слоты, диалоги), `voiceBlip` (звук голоса на букве реплики), `voiceLine` (голос для текста, показанного целиком), `findPath`, `lineWalkable` (прямая проходимость для срезания углов пути), `deepMerge`, `downloadFile`, `JSON5`, `SDK_VERSION`, счёт ингредиентов (`matches`, `have`, `plan`, `tally` — общий для верстака и кухни), `pickDaily` (один и тот же выбор на весь день), `hash01` (число 0…1 от зерна, дня и строки), `regrow` (новая середина квадратного участка, выросшего на месте: перед и правый край остаются), `regrowPlot` (то же для участка не квадратного), `nearDrop` (рядом ли обрыв или вода), `ringSearch` (ближайшая подходящая клетка кругами от точки), `PlaceFinder`, `PLACE_KINDS`, `islandMap`, `jitter` (поиск мест на острове: мыс, пруд, роща…), `bankLean` (форма откосов из настроек `render.terrain`), `bankRun` (пустая запись об откосе в одном месте: верх, низ, край дёрна, куда он смотрит), `bankOut` (насколько такой откос выступает за блоки на этой высоте в точке x, z мира), `clearOfLand` (далеко ли точка от земли, как она нарисована: ниже 0 — внутри), `leafSheet`, `stalk` (вершины травинки, листа, лепестка и круглого стебля — для растений, которые плагин рисует сам), `waterCharacter` (карта острова: где вода стоячая и куда течёт река, для `api.render.water.setCharacter`; `waterCharacterSteps` — то же мелкими шагами, чтобы разложить по кадрам), `t`, `tn` (строка с числом: форма слова по числу), `phrase` (составное имя, которое хранится и переводится при показе), `formatNumber`, `localeTag`, `locale`, `registerStrings` (тексты на ru/en), `PAD_CONFIRM`, `PAD_BACK` (кнопки геймпада «да» и «назад» — для своих режимов через `capturePad`), отделка вещей (`Dye`, `FinishSchema`, `FinishMaterials`, `qualities`, `sameFinish`, `finishBackground`, `dyePalette`), узоры (`UI_PATTERNS` — готовые; свой узор игрока — сетка `PATTERN_GRID` × `PATTERN_GRID` клеток, записанная в самом id `own:…`: `encodePattern`, `decodePattern`, `isOwnPattern`; `patternUrl` — плитка узора для CSS), виды камеры (`VIEW_MODES`, `nextView`; текущий — `api.render.camera.view`), `moveCell` (переложить, сложить или поменять местами стопки в ячейках).

## Правила

- **Течение и контакт с водой.** `waterCharacter(...)` принимает необязательные функции высоты воды и грунта, а также контуры препятствий на ватерлинии. `sampleWaterFlow(map, x, z)` возвращает направление и силу визуального течения; `api.render.sampleWaterFlow(x, z)` использует активную карту острова. `api.render.water.setContact(contact)` задаёт локальный мениск вокруг поплавка, `null` очищает его.
- **Стабильность.** Список экспортов `@sdk` закреплён тестом (`tests/architecture/sdk.test.ts`). Добавления ничего не ломают; если что-то убрано или переименовано, растёт `SDK_VERSION`, и мод, сделанный для более нового SDK, игра не загрузит. SDK 4 (этап «Полировка»): `api.render.scatter` кладёт вещи частями через `put(key, matrices, tints)`, стекло экрана светлое — текст на `.cl-lg` тёмный (`--lg-ink`), классов `.cl-glass` и переменных `--ui-glass*` нет.
- **Ошибки.** Сломанный мод не ломает игру: он пропускается, а причина видна в разделе «Моды». Если запуск с модами не закончился, следующий пройдёт без них.
- **Сохранения.** В сейв записывается список модов. Без мода его предметы и поделки остаются в сейве и вернутся вместе с ним; в списке островов видно, каких модов не хватает.
- **Ходьба.** Где можно встать и как пройти, отвечает `api.walk`; `findPath` и `lineWalkable` из `@sdk` остаются для своих сеток.
- **Модели.** У SDF-модели поле `leaves: { count, size, stand }` выращивает листья карточками; у `blocker` поле `round` делает препятствие круглым.
- **Насекомые.** Поле `insect` у модели — тело из выпуклых частей, ноги и усики на костях (схема — `src/engine/models/insect.ts`, генератор — `tools/models/insects.py`); у части рига `hidden: true` прячет её, пока плагин не покажет, `turn` поворачивает в покое. `api.render.models.solid(model)` отдаёт грани вещи (тип `Solid`: углы и треугольники в блоках), чтобы найти на ней место: толщину ствола, верх цветка. `api.render.weather.lean(x, z, rotY, y, out)` — насколько ветер отклонил растение на высоте `y`; `api.render.ground.shade(x, y, z, radius, opacity)` — мягкая тень на этот кадр под мелкой вещью, которая не сущность.
- **Подсказки.** `ui.Modes` — пилюля переключения режимов; `ui.Tabs` — ряд вкладок окна (`<ui.Button tab>`) в одну строку, в узком окне листается вбок; `api.render.ground.layer(id, { map, paint, snow, dry, bare })` — свой слой земли (см. ниже); сервис `tools:holes` (`at`, `dig`, `fill`) — ямки.
- **Сеть.** Единственное, за чем игра сама ходит в сеть, — погода (место по IP и прогноз); выключается в настройках.
- **Доверие.** Код мода может всё, что может сама игра (в браузере, на этой странице). Игра предупреждает об этом при установке.
- Версии SDK: **1** — первая. **2** — из `@sdk` убран код самой игры: `fishGait`, `fishStroke`, `scaleSheen`, `catchSpray`, `findLanding`, `pierCells`, `pierPoint` (он в `src/shared/` и модам не виден). В той же версии `api.render` разложен по заботам: `models` (`voxel`, `rig`, `instanced`, `still`, `skinned`, `info`, `meshParts`, `preload`, `eachFace`), `views` (`setModel`, `refresh`, `tilt`, `offset`, `setLit`), `ground` (`mask`, `maskChanged`, `lift`, `flatten`, `snowDepth`, `snowBuries`, `snowVersion`, `puddleAt`), `weather` (`set`, `detail`, `drawsMist`, `wind`, `gust`), `water` (`setCharacter`, `setContact`), `lights` (`add`, `max`). Прежние плоские имена (`voxelModel`, `setCover`, `setWear`, `lamp`…) убраны; карты земли `setWear` / `setShelter` / `setSnowGone` стали одним `ground.mask(kind, map)`. **3** — сохранения: `migrate(data, from)` заменён на `migrations: { 1: fn, 2: fn }` (шаг на каждую прошлую версию, без пропусков), у `components.define` появились `version` и `migrations`, мод с кодом для SDK ниже 3 игра не загружает. Всё, что мод создаёт и что видят другие или хранит сейв, называется `id_мода:…`: событие, которое он шлёт (`events.emit`), сервис, окно, комната, слой земли, отметка `time.claim` и компонент (`beehives:state`); иначе ошибка скажет, как назвать. Переименованный компонент объявляет прежние имена: `{ was: ['beehive'] }`. Сервис плагина, которого может не быть, берут через `api.services.find(name)` (вернёт `undefined`) — `has` убран; вместо `api.entities.world` — `api.entities.query('a', 'b')`, `has`, `set`, `unset`; слой земли, характер воды и вид погоды,  заданные модом, убираются при его выгрузке сами. Реестр плагина, которого может не быть, — `api.findRegistry(name)`; действие, которое копает землю, помечают тегом `tags: ['core:digs']` — с его клетки сойдёт снег; в заданиях (`ids`) действие можно назвать тегом (`#core:digs`); чтобы на время забрать игрока (спрятать HUD, отключить управление), берут `api.control.hold('мод:повод', { hideHud: true, controls: true })` и вызывают возвращённую функцию, когда закончили; `api.control.free` говорит, что игрок ничем не занят; `seededRandom(seed)` и `daySeed(seed, day)` дают один и тот же ряд чисел для одного зерна. Там же `ground.mask` / `maskChanged` заменены слоями: `ground.layer(id, слой)` и `ground.layerChanged(id)`. Слой — карта острова (байт на колонку, `x + z · sizeX`) и то, что земля делает там, где он лежит: `paint: { block, on, color }` — рисуется этим блоком на этих блоках (такой слой пока один), `snow: { thin }` — снег тоньше (0…1), `snow: { clear: true }` — снега нет, `dry` — дождь не достаёт, `bare` — растения не стоят, `gradual` — меняется понемногу и не поднимает `snowVersion`. `layer(id, null)` убирает слой. Слоёв одновременно четыре, игра занимает три: `trails:wear`, `weather:shelter`, `snow:cleared`. В `weather.set` можно передать `snowfall` (0…1): как сильно идёт снег — следы в снегу засыпает быстрее. Сами следы делать не нужно: их оставляет каждый, у кого есть `biped`. Настройки «снег на тропах» и «снег в укрытии» переехали из `render.terrain` в конфиги плагинов: `trails.snowThin`, `weather.ground.snowShade`. В SDK 4 же `ground.flatten(cells)` стал `ground.flatten(id, cells, over?)`: у каждого плагина свои клетки под своим именем (`id_мода:…`, `null` убирает), и они не стирают чужие; `over` — на сколько блоков выше земли стоят на том, что вы там рисуете (доски). `ground.lift(x, z, y)` с высотой `y` — для того, кто идёт: рядом с досками это и шаг на них; без `y` — для вещи или травы на самой земле. Добавилось: поле блока `decking: { boards }` — блок рисуется досками на лагах в цвет `color`, а земля под ним идёт дальше ровно; сервис `decking:boards` (`build(…)` — свои доски той же работы, `dyes`, `dyed`); `snow:cover.swept(id, cells)` — клетки, с которых снег сметают; `SNOW_STAYS` в `defines` материала с `weather: true` — какая доля снега лежит в точке.

### Причалы

Для вызова лодки используйте сервис `expeditions:call`, который проверяет доступ к парому. Сервис `sky:observation` возвращает условия наблюдения за звёздами (`day`, `clouds`, `clear`, `shower`).
