# HEY-134 · Тёплая лавка Тоши: план

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Выполняется в одной сессии.

**Goal:** играбельный прототип интерьера `shop:room` по дизайну.

**Architecture:** планировка — чистый модуль; декор — реестр данных, нарисованный инстансами; `room.ts` связывает их с комнатой.

**Tech Stack:** TypeScript strict, zod, JSON5, three.js через SDK, Vitest, Playwright.

**Spec:** [дизайн](../specs/2026-12-17-hey-134-shop-interior-design.md)

## Global Constraints
- Плагин импортирует только `@sdk` и свою папку. Id — `namespace:name`.
- `economy:market`, `rooms:kit`, id и формат сейва не меняются.
- Каждый кадр не аллоцирует. Числа — в данных или zod-конфиге.
- В работе `tsc --noEmit` и точечный vitest; `npm run check` и `npm run e2e` — один раз в конце.
- Не пушить и не писать в Linear без разрешения.

## Review Focus
1. Сейв v0.60.0: старая касса записана блоками — клетки очищаются (задача 4).
2. Игрок сохранён там, где теперь мебель — оказывается у двери (задача 4).
3. Камеру повернули — декор срезанной стены не висит в воздухе (задача 4).
4. Высокий товар уровня 5 под полкой — не пересекается (задача 3, тест данных).
5. Знакомство: игрок не встаёт в остров (задача 4, e2e onboarding).

### Task 1: Планировка
Files: create `src/plugins/shop/layout.ts`; modify `room.ts`; test `tests/shop.test.ts`.
Produces: `SHOP_W=12`, `SHOP_D=10`, `planShop(x0, z0): ShopPlan` — `{ x0, z0, door, shelves, tables, counter, props }`, массивы `{x,z}`.
- [x] Тесты: 18 полок + 8 мест острова; первые 22 места прежние; касса на z=3; мебель не повторяется; от двери доступна соседняя клетка каждого товара и кассы.
- [x] Реализация, vitest, commit.

### Task 2: Кадр и «до»
Files: modify `tools/shots.mjs`.
- [x] Геймпады отключены; `11-interior-shop` (вся комната), `11-interior-shop-hud` (обычный зум с HUD), `11-interior-shop-l5`.
- [x] Снять «до» на сборке `main`, commit.

### Task 3: Реквизит и данные декора
Files: modify `tools/models/shop.py`, `content/shop/models.json5`; create `content/shop/shop.dressing.json5`; test `tests/shop.test.ts`.
Produces: запись `{ id, model, wall?: 'north'|'west'|'east', palette?, lamp?, flat?, at: [x, y, z, deg?, scale?][] }`; координаты от угла комнаты, y от пола.
- [x] Тест: модели существуют; над клетками товара ниже 2,3 пусто; в проходе ниже 1,8 только `flat`.
- [x] Модели, данные, commit.

### Task 4: Комната
Files: modify `room.ts`, `index.tsx`, `src/plugins/onboarding/index.tsx`.
- [x] Реестр, инстансы по стенам, скрытие со стеной, лампы, материалы.
- [x] Очистка старых клеток, перестановка застрявшего игрока, свободная сторона в сценке.
- [x] Кадры, правка композиции, commit.

### Task 5: Проверка и итоги
- [x] Скрипт в игре: покупка с полки, распродано, новый день, уровни 1 и 5, касса, путь Тоши, выход, старый сейв.
- [x] `npm run check`, `npm run e2e`.
- [x] `docs/19-shop-interior-slice.md`: решения, кадры, цифры, следующие задачи; roadmap, `05-plugins.md`; commit.
