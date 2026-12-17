# Мебельный набор: план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** заменить кровать, стол, табурет, сундук и настольную лампу моделями Meshy и получить из них 1032 сочетания материалов вместо нынешних 18 расцветок.

**Architecture:** пять моделей сжимаются в один `furniture.glb` с общей текстурой и маской зон (каркас, ткань, металл). Шейдер красит каждую зону отдельно, сохраняя рисунок дерева и складки. Варианты не перечисляются руками: поделка называет свои части, а плагин `decor` собирает все сочетания из общего списка отделок.

**Tech Stack:** TypeScript strict, three.js (GLB с meshopt и WebP), Preact, zod, JSON5, Vitest; Blender 5.3 только для подготовки модели.

**Spec:** отдельного документа нет, решения — в разделе «Дизайн» ниже. План ждёт утверждения.

## Дизайн

### Что нашлось в моделях

| Модель | Файл | Треугольники | Зоны |
|---|---|---|---|
| Сундук | 13,8 МБ | 9 260 | доски; обвязка, замок и ручки |
| Кровать | 11,0 МБ | 20 782 | каркас; одеяло; бельё |
| Табурет | 11,2 МБ | 19 238 | сиденье; ножки |
| Стол | 9,5 МБ | 17 224 | столешница; ножки |
| Лампа | 11,9 МБ | 6 588 | основание; абажур |

В каждом файле одна сетка, один материал и три PNG 2048 × 2048 (цвет, рельеф, металл/шероховатость). Готовых частей нет. Ткань отделяется от дерева по цвету текстуры, остальное — по положению. Перед у всех смотрит в +z, как принято в игре.

**Проба уже сделана:** все пять после упрощения до 11 800 треугольников, с текстурами цвета и рельефа 1024, весят 0,84 МБ вместо 57 МБ. Перекраска выглядит хорошо. Границы зон в пробе рваные, потому что зона назначалась треугольнику; поэтому в плане зона хранится в текстуре-маске.

### Выбранный подход

| Подход | За и против |
|---|---|
| **Маска зон и шейдер (выбран)** | одна текстура на весь набор, любой новый цвет — строка данных; нужен небольшой новый материал в движке |
| Отдельная текстура на расцветку | движок почти не меняется, но каждая расцветка добавляет сотни КБ: для 1032 сочетаний невозможно |
| Разрезать модель на части-узлы | проще шейдер, но больше вызовов отрисовки на вещь, а в комнате их уже 119–121 при пределе 140 |

### Отделки

- **Дерево, 12:** дуб (родная текстура), берёза, вишня, орех, эбен, плавник; крашеное — белое, мятное, розовое, голубое, жёлтое, зелёное.
- **Ткань, 10:** мятная, розовая, голубая, жёлтая, кремовая, красная, зелёная, сиреневая, тёмно-синяя, серая.
- **Металл, 4:** железо, латунь, медь, серебро.

### Предметы и число сочетаний

| Предмет | Части | Сочетаний | Сейчас |
|---|---|---:|---:|
| Кровать `decor:bed` | каркас × одеяло | 120 | 4 |
| Стол `decor:table` | столешница × ножки | 144 | 3 |
| Табурет `decor:stool` | сиденье × ножки | 144 | 3 |
| Сундук `decor:chest` | доски × металл | 48 | 4 |
| Настольная лампа `decor:table_lamp` | основание × абажур | 120 | 1 |
| Торшер `decor:floor_lamp` (новый вид из лампы) | основание × абажур | 120 | 3 |
| Журнальный столик `decor:coffee_table` (новый) | столешница × ножки | 144 | — |
| Барный табурет `decor:bar_stool` (новый) | сиденье × ножки | 144 | — |
| Шкатулка `decor:casket` (новая, на стол, без хранения) | доски × металл | 48 | — |
| **Всего** | | **1032** | **18** |

Каждое сочетание может выпасть с одним из 8 редких узоров: вместе 9288 разных видов. Узор ложится на одну зону: одеяло, абажур, доски или столешницу.

Размер меняется только в пределах одной клетки: вытянутые ножки и стойка, уменьшенный сундук. Двуспальная кровать и длинный стол требуют мебели на несколько клеток, такого в игре нет; в этот план они не входят.

### Как получает игрок

- **Верстак:** для каждой части свой ряд цветов, все отделки открыты сразу, цена рецепта не меняется.
- **Перекраска:** одна краска меняет одну часть. Редкий узор при этом сохраняется (сейчас перекраска его стирает).
- **Лавка:** новая полка «На заказ», одно случайное сочетание в день со второго уровня.
- **Соседи:** дарят в ответ любые сочетания; их дома получают разные отделки.
- **Рецепты новых предметов:** столик и барный табурет известны сразу, шкатулка — по открытке.

### Старые id и сейвы

- Все 18 нынешних вариантов остаются с прежними id: `decor:bed_mint` — это дуб и мятное одеяло, `decor:table_dark` — орех и орех, `decor:chest_blue` — голубые доски и латунь.
- В сейве по-прежнему `{ piece, variant, pattern }`. Новые варианты — новые строки (`walnut_navy`), версия и миграция не нужны.
- Высота обеденного стола остаётся 0,69: ножки вытягиваются. Вещи, уже стоящие на столах, не повиснут и не провалятся.
- Сундук остаётся `decor:chest`, вещи внутри на месте.

### Бюджет

| Что | Предел |
|---|---|
| `furniture.glb` | 1,2 МБ |
| Рост `dist/index.html` | 1,6 МБ (около 3 %; GitHub предупреждает с 5 %) |
| Треугольники вблизи | кровать 4000, сундук 2600, табуреты и лампы 1800, столы 1600 |
| Вдали | не больше трети от ближней копии |
| Кадр | прежние пределы `rooms.e2e.ts`: комната 140 вызовов и 150 000 треугольников |

Одинаковые вещи рисуются одним вызовом, разные сочетания — разными. Так уже сейчас с расцветками, но пёстрая комната будет дороже, это проверяет задача 6. Регистрация 9300 предметов заняла в замере 10 мс.

## Global Constraints

- Начинать после слияния [PR 71](https://github.com/HeyDokshin/compulsive-living-inc/pull/71): перебазировать ветку `max14295/furniture-set` на свежий `origin/main`. Хук `decor:fixed` не менять.
- Плагины импортируют только `@sdk`. Цвета, цены, рецепты — в данных.
- Новые тексты — ключи `dc.*` сразу на ru и en.
- Код каждого кадра не аллоцирует. Сборка работает по `file://`.
- В работе: `npx tsc --noEmit` и `npx vitest run <файл>`. `npm run check`, e2e и `test:ci` — только по слову пользователя. Отправка, слияние и релиз — тоже.
- Исходные GLB в репозиторий не класть: инструмент получает их папку аргументом.

## Review Focus

1. Сейв с редким узором на старой расцветке (`bed_mint_rare_stars`): вещь загружается с узором (задача 3).
2. Вещи на столе в старом сейве: высота столешницы не изменилась (задача 1).
3. Ежедневные полки, письма и призы не заваливает тысяча сочетаний (задача 4).
4. Краска кончилась или карманы полны при смене части: вещь и краска не пропадают (задача 5).
5. Низкая графика: узора может не быть, но цвета зон верны (задача 2).

## Файлы

| Файл | За что отвечает |
|---|---|
| `tools/models/furniture.py` | пять GLB → один файл: упрощение, маска, вытянутые формы, дальние копии |
| `content/decor/models/furniture.glb` | готовый набор |
| `tools/models/decor.py`, `content/decor/models.json5` | записи `mesh` вместо вокселей у шести предметов и три новых |
| `src/engine/models/paintMaterial.ts` | покраска зон, узор и свет абажура |
| `src/engine/models/{defs,MeshLibrary,ModelLibrary}.ts` | поле `mesh.paint`, подключение материала |
| `src/plugins/decor/finishes.ts` | сочетания отделок, чистый модуль |
| `content/decor/decor.finishes.json5`, `src/plugins/decor/strings.ts` | отделки и их названия |
| `src/plugins/crafting/bench.tsx` | выбор по частям |
| `tests/furniture-models.test.ts`, `tests/furniture.test.ts` | модели и сочетания |

---

### Task 1: Набор моделей

**Files:** Create `tools/models/furniture.py`, `content/decor/models/furniture.glb`; Test `tests/furniture-models.test.ts`

**Interfaces — Produces:** модель-файл `decor:furniture` с узлами `bed`, `chest`, `table`, `coffee_table`, `stool`, `bar_stool`, `table_lamp`, `floor_lamp` и их копиями `<имя>_lod`. Маска лежит в `metallicRoughnessTexture`: G — зона `b`, B — зона `c`, остальное — зона `a`. У каждого узла `extras.mean: [a, b, c]` — средняя линейная яркость зон.

- [ ] **Step 1:** тест читает JSON-часть GLB, как `tests/thingBudget.test.ts`, и проверяет: все 16 узлов есть; файл не больше 1 200 000 байт; треугольники в пределах таблицы «Бюджет»; `_lod` не больше трети; `extras.mean` — три числа, первые два больше 0; у `table` высота / ширина = 0,69 ± 0,01, у `coffee_table` 0,45 ± 0,01.
- [ ] **Step 2:** `npx vitest run tests/furniture-models.test.ts` — FAIL, файла нет.
- [ ] **Step 3:** написать `furniture.py` по образцу `split_pack.py`. Запуск: `blender -b --factory-startup -P tools/models/furniture.py -- <папка с GLB> content/decor/models/furniture.glb [preview.png]`. Порядок: упростить, развернуть UV, запечь цвет, рельеф и маску с исходной сетки (1024; маска 512 без потерь), затем скопировать сетки для вытянутых форм — развёртка и текстура у них общие. Экспорт: WebP 85, meshopt, `export_extras`.
- [ ] **Step 4:** правила зон. Кровать — по цвету точки: дерево `a`, зеленоватое `b`, светлое `c`. Лампа — абажур `b`. Табурет и стол — верх `a`, ножки `b`, граница по кромке сиденья и столешницы. Сундук — обвязка по краям, замок и боковые ручки `b`. Вытягивать только ножки, стойку лампы и нижнюю часть табурета.
- [ ] **Step 5:** посмотреть preview в трёх контрастных расцветках: границы ровные, на сундуке и столе нет зубцов. Тест из шага 2 — PASS.
- [ ] **Step 6:** commit `feat(decor): furniture model pack`.

### Task 2: Покраска зон в движке

**Files:** Create `src/engine/models/paintMaterial.ts`; Modify `defs.ts`, `MeshLibrary.ts`, `ModelLibrary.ts`, `characterMaterial.ts` (экспорт фрагмента узора), `tools/models/decor.py`, `content/decor/models.json5`; Test `tests/furniture-models.test.ts`

**Interfaces — Produces:**

```ts
// defs.ts, inside `mesh`
paint: z.object({ pattern: z.enum(['a', 'b', 'c']).default('a'), glow: z.enum(['a', 'b', 'c']).optional() }).optional()
// MeshModel
mask: Texture | null
mean: [number, number, number]
// paintMaterial.ts; a palette value 'own' keeps the picture's colour
export function paintMaterial(model: MeshModel, spec: NonNullable<ModelDef['mesh']>, colors: Record<'a' | 'b' | 'c', string>, pattern?: PatternUniforms): Material
export function paintKey(def: ModelDef, palette?: Record<string, string>, pattern?: Pattern): string
```

- [ ] **Step 1:** тесты: `paintKey` различает цвет любой зоны и узор, не зависит от порядка ключей и пуст для модели без `paint`; все девять моделей проходят `ModelDefSchema`, а их `node` и `lod` есть в GLB.
- [ ] **Step 2:** `npx vitest run tests/furniture-models.test.ts` — FAIL.
- [ ] **Step 3:** материал по образцу `leafMaterial`: цвет зоны × `clamp(pow(lum / mean, 0.75), 0.35, 1.7)`. Программа общая, у разных расцветок отличаются только uniform. Узор рисуется только в зоне `paint.pattern`, свет (`uGlow`) — в зоне `paint.glow`.
- [ ] **Step 4:** подключить в `materialOf`, в ключ пачек `voxelGeometry` и в иконки; геометрия для всех расцветок одна. Материалы освобождаются там же, где `fabricMaterials`; `disposeGltfPack` освобождает и маску.
- [ ] **Step 5:** в `decor.py` заменить шесть воксельных моделей записями `mesh` и добавить три новых, файл перегенерировать. При `scale: 0.0625` размеры `size`: кровать 16, сундук 14, столы 16, табурет 10, барный табурет 14, лампа 10, торшер 26, шкатулка 7 (узел `chest`). У ламп `pattern` и `glow` — `b`, у кровати `pattern` — `b`.
- [ ] **Step 6:** `npx tsc --noEmit`, тест — PASS. В браузере на «Высоком» и «Низком»: кровать изголовьем назад, лампы светятся вечером, иконки цветные, консоль чистая.
- [ ] **Step 7:** commit `feat(models): paint zones of glTF things`.

### Task 3: Отделки и сочетания

**Files:** Create `src/plugins/decor/finishes.ts`, `src/plugins/decor/strings.ts`, `content/decor/decor.finishes.json5`; Modify `src/plugins/decor/index.ts`, `content/decor/decor.pieces.json5`; Test `tests/furniture.test.ts`

**Interfaces — Produces:**

```ts
export interface FinishDef extends RegistryEntry { kind: 'wood' | 'cloth' | 'metal'; name: string; color: string; own: boolean; order: number }
export interface PartDef { zone: 'a' | 'b' | 'c'; kind: FinishDef['kind']; label: string }
// PieceDef: parts?: PartDef[]        Variant: choice?: Record<string, string>; combo?: boolean
export function expandVariants(piece: PieceDef, finishes: readonly FinishDef[]): Variant[]
export function variantWith(piece: PieceDef, choice: Record<string, string>): Variant | undefined
// service decor:pieces
itemId(pieceId: string, variantId: string, patternId?: string): string
```

`choice` — зона → короткое имя отделки: `{ a: 'walnut', b: 'navy' }` → вариант `walnut_navy`. В палитру кроме `a` и `b` попадают `p` и `P` (цвет и тень заметной части): по ним красятся лента свёртка и кружок выбора.

- [ ] **Step 1:** тесты на настоящих данных: число вариантов по предметам — как в таблице, всего 1032; все 18 старых id на месте, идут первыми и не помечены `combo`; сочетание, равное старому варианту, не повторяется, а `variantWith` возвращает старый; id уникальны и проходят `ID_PATTERN`; у поделки без `parts` варианты не меняются; `rareItemId('decor:bed', 'mint', 'decor:stars')` по-прежнему находится через `of`; у каждой отделки и части есть ключ ru и en.
- [ ] **Step 2:** `npx vitest run tests/furniture.test.ts` — FAIL.
- [ ] **Step 3:** написать чистый модуль, реестр `decor:finishes` и данные. Старые варианты набора получают `choice` вместо палитры. `get` и `all` сервиса отдают поделку с полным списком вариантов; он строится один раз и пересчитывается при изменении реестров.
- [ ] **Step 4:** название предмета: `Кровать (орех · тёмно-синяя)`, для девяти предметов набора и отделок — из ключей `dc.*` на языке, выбранном при запуске.
- [ ] **Step 5:** теги: сочетание — `decor:pieces`, `decor:combo`; с узором — `decor:pieces`, `decor:combo_rare`, без `decor:rare`. Старые варианты сохраняют свои теги. Команда `decor all` выдаёт только варианты без `combo`.
- [ ] **Step 6:** тесты, включая `tests/decor-fixed.test.ts` и `tests/look.test.ts` — PASS. Commit `feat(decor): finishes and combined variants`.

### Task 4: Лавка, соседи, рецепты

**Files:** Modify `src/plugins/shop/index.tsx`, `content/shop/shop.shelves.json5`, `src/plugins/villagers/index.tsx`, `content/villagers/villagers.homes.json5`, `content/crafting/crafting.recipes.json5`; Test `tests/furniture.test.ts`

**Interfaces — Produces:** `ShelfDef.exclude?: string | string[]`.

- [ ] **Step 1:** тесты: выборка полок `shop:daily` и `shop:special`, приза `quests:r_special` и писем не содержит ни одного `combo` и `combo_rare`; полка `shop:custom` берёт только `#decor:combo`; каждая пара `piece` и `variant` в домах соседей существует.
- [ ] **Step 2:** `npx vitest run tests/furniture.test.ts` — FAIL.
- [ ] **Step 3:** `shop:daily` исключает `#decor:unique`, `#decor:combo`, `#decor:combo_rare`; `letterSkip` дополняется двумя последними. Полка `shop:custom`, «На заказ»: `count: 1, levels: [-1, 1, 1, 1, 1], stock: 1, markup: 1.2, order: 12`.
- [ ] **Step 4:** рецепты: столик — 4 дерева и барный табурет — 3 дерева, `start`; шкатулка — 2 дерева и 1 железо, `card`, 480. Цены: столик 480, барный табурет 360, шкатулка 320.
- [ ] **Step 5:** в 12 домах соседей раздать разные сочетания под характер хозяина; раскладку не менять.
- [ ] **Step 6:** тест, `tests/content.test.ts`, `tests/shop.test.ts`, `tests/villagers.test.ts` — PASS. Commit `feat(decor): combined furniture in the shop and homes`.

### Task 5: Верстак

**Files:** Modify `src/plugins/crafting/bench.tsx`, `src/plugins/crafting/index.tsx`; Create `src/plugins/crafting/repaint.ts`, `src/plugins/crafting/strings.ts`; Test `tests/crafting.test.ts`

**Interfaces — Produces:** `repaint(inv: RepaintInventory, paint: string, from: string, to: string): 'done' | 'same' | 'no_paint' | 'missing' | 'full'`, где `RepaintInventory = { count(id): number; remove(id, n): number; add(id, n): number }`, а `add` возвращает, сколько не поместилось.

- [ ] **Step 1:** тесты `repaint`: удача тратит одну краску и меняет один предмет; без краски и при `from === to` ничего не меняется; когда места нет, прежняя вещь и краска возвращаются.
- [ ] **Step 2:** `npx vitest run tests/crafting.test.ts` — FAIL.
- [ ] **Step 3:** вынести правило из `Paint`. Если места нет, окно, как и сейчас, роняет новую вещь рядом с игроком.
- [ ] **Step 4:** у поделки с `parts` показывать ряд кружков на каждую часть с её подписью и названием выбранной отделки; у прочих — как сейчас. На вкладке «Перекрасить» сначала выбирается вещь, потом часть. Узор передаётся в `itemId`.
- [ ] **Step 5:** тест — PASS. В браузере: ряды видны при ширине 375, выбор работает мышью, касанием и контроллером, тексты есть на ru и en. Commit `feat(crafting): choose each part's finish`.

### Task 6: Проверка и документы

**Files:** Modify `docs/05-plugins.md`, `docs/04-roadmap.md`

- [ ] **Step 1:** собрать `npm run build`, сравнить `dist/index.html` со сборкой `origin/main`: рост не больше 1,6 МБ. Открыть файл по `file://`: мебель видна, ошибок нет.
- [ ] **Step 2:** команда `profile` и счётчики кадра: стартовый дом и комната с 20 разными сочетаниями, до и после. Если стартовый дом выходит за предел, уменьшить треугольники или отключить тень у вещей слоя `top`; предел не поднимать.
- [ ] **Step 3:** открыть копию старого сейва: мебель, узоры, содержимое сундука и вещи на столах на месте.
- [ ] **Step 4:** описать `mesh.paint`, `parts`, `decor:finishes` и `furniture.py` в `docs/05-plugins.md`, отметить пункт в roadmap. Commit `docs: furniture set`.
- [ ] **Step 5:** остановиться. Полный прогон, PR, слияние и релиз — по слову пользователя.

## Порядок

1 → 2 → 3, затем 4 и 5 в любом порядке, затем 6. После задачи 2 новые модели уже в игре, но все в цвете по умолчанию; задача 3 возвращает старые расцветки и добавляет сочетания, задача 5 даёт выбирать их на верстаке.
