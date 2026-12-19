# Wildlife & Fishing Vertical-Slice Prototypes (HEY-118)

**Epic:** `HEY-109` (*R&D Epic: Wildlife AI, Creature Quality and Fishing*)  
**Prerequisite:** `HEY-117` (`docs/10-wildlife-fishing-audit.md`)  
**Date:** 2026-12-13

---

## 1. Vertical-Slice Prototypes Implemented

1. **Fish Organic Swimming & Water-Safe Scare (`src/plugins/fishing/swim.ts`):**
   - Replaced straight-line stepping with `stepOrganicSwim()` (turn-rate limited heading interpolation, lateral sinusoidal sway, turn-slowdown/straight-acceleration, and `isWater(cellX, cellZ)` shoreline clamping).
   - Added `shouldScareByPlayer()` (configurable `runRadius`, default `2.0` blocks, non-disruptive walking/standing, hysteresis cooldown) and `pickWaterFleeTarget()` (fan-search around escape vector so fleeing fish never clip into land).
2. **Synchronized Rod, Line & Bobber Presentation (`src/plugins/fishing/rodAnim.ts`):**
   - `updateRodAnim()` mirrors authoritative fishing state (`hasCast`, `hasFish`, `biting`, `dip`) across `'idle' | 'casting' | 'floating' | 'nibbling' | 'biting' | 'reeling'` phases.
   - `bobberArcPosition()` animates a parabolic cast arc from rod tip to water surface; `writeFishingLine()` writes an 8-segment catenary/taut fishing line into a preallocated `Float32Array` (0 allocations/frame).
   - `resetRodAnim()` guarantees clean recovery on early cancel, failed catch, or successful catch.
3. **Insect Silhouette, Smooth Transitions & Species Scare (`src/plugins/bugs/behavior.ts`):**
   - `smoothBugHeading()` eliminates instant direction snapping.
   - `stepSmoothLanding()` replaces instant flower-landing teleportation with a smooth perch settle.
   - `bugScaleForSpecies()` differentiates silhouette scale from `species.size` (0.86×–1.18×) for gameplay-distance readability without oversizing.
   - `computeBugPosture()` adds smooth body pitch/roll/bob and wing-beat transitions for idle, crawl, flight, and flee; `bugFleeModeForPlace()` selects habitat-specific escape behaviors (`'takeoff' | 'dart' | 'skitter' | 'hide'`).

---

## 2. Performance & Regression Evidence

- **CPU Simulation Cost: not measured.** No 600-frame allocation or timing run was ever written (corrected by the HEY-172/174 audit). `tests/wildlife-slice.test.ts` checks behaviour only: fish paths stay in water, the scare rule by gait, the rod/line/bobber phases with an early cancel, and bug heading, landing, scale and flee modes. Per-frame allocations in `bugs` and `fishing` are tracked in HEY-173.
- **Stable Contracts:** Zero changes to species IDs, catalog availability rules, inventory stacking, or save schemas.
- **Ready for Rollout:** Unblocks `HEY-98`, `HEY-99`, `HEY-97`, and `HEY-49`.

---

## 3. Эталон насекомого (HEY-97 / HEY-162, пилот)

**Что сделано.** Пилот на трёх видах с разным планом тела: бабочка **махаон** (`collection:swallowtail`), жук **божья коровка** (`collection:ladybug`), **стрекоза** (`collection:dragonfly`). У них новые модели и своё движение. **Остальные 47 видов не переделаны:** у них прежние модели; из движения им досталось только общее (паузы и раскачка шага из конфига, плавный разгон и торможение в воздухе).

Правила, по которым сделаны эти три и по которым делать остальных:

1. **Сетка и бюджет.** Воксель — 1/24 блока (у старых моделей 1/16), размер в мире прежний: размах/длина 0,6–1 блок до масштаба плагина. 140–220 вокселей на вид. Сглаживание `round: { subdiv: 2, smooth: 1, iso: 0.38 }`: рисунок остаётся чётким «по вокселям», тонкие детали не пропадают. Цена — 3–5 тыс. треугольников на насекомое вблизи (сцена — около 1,5 млн; насекомых одновременно не больше `maxBugs`, по умолчанию 9).
2. **Силуэт узнаётся с игровой камеры.** Один главный признак на вид, преувеличенный: у махаона — треугольные передние крылья и «хвостики», у стрекозы — длинное брюшко и две пары узких крыльев с просветом между ними, у коровки — круглый купол и светлые пятна на щитке. Проверять снимком с обычной дистанции, а не только крупным планом.
3. **Три отдела тела.** Голова, грудь, брюшко различаются толщиной или цветом (кольца на брюшке, тёмная «спинка» на груди). Тело лежит поверх крыльев, а не под ними: камера смотрит сверху.
4. **Глаза, усики, ноги — там, где их видно.** Глаза — отдельным цветом с блеском (`gloss` 0,55–0,8). Усики и ноги — цепочкой вокселей, соединённых гранями: диагональные при сглаживании распадаются на шарики. Ноги рисуем у ползающих (выходят из-под края панциря); у летающих — подобраны под грудь.
5. **Крылья по виду.** Форма задаётся контуром, а не овалом; рисунок крупный, 1–2 вокселя на элемент: кайма, перевязи, пятно. Всё зеркально относительно линии тела (z = 0) — случайный шум по крылу не используем.
6. **Палитра.** 5–9 цветов: основной, тёмный контур, один-два акцента и небольшая вариация основного (шов панциря, жилка крыла, светлое брюшко снизу). Панцири и глаза блестят сильнее тела.
7. **Движение по плану тела** (`gait` у вида, числа — в `gaits` конфига плагина `bugs`, панель F2):
   - `butterfly` — редкий глубокий взмах, заметное покачивание по высоте двумя волнами, без остановок в воздухе; на цветке крылья медленно «дышат»;
   - `dragonfly` — зависает на 0,7–2 с, затем бросок с разгоном и торможением; частый мелкий взмах, почти без покачивания, в броске наклоняется вперёд;
   - `beetle` — ползёт короткими перебежками с паузами, раскачивается только на ходу; на цветке ходит по нему, а не сидит неподвижно;
   - заготовлены также `moth`, `bee`, `hopper` (прыжок дугой), `skater`, `creeper` — ими пока пользуются только водомерка, плавунец и стрекоза-красотка (`skater`) и виды по умолчанию (`bee` — с жужжащими крыльями, `butterfly` — с порхающими, `beetle` — без крыльев).
   Чистая логика — в `src/plugins/bugs/behavior.ts` (`computeBugPosture`, `easeBugSpeed`, `bugHopHeight`, `bugPause`, `bugGaitFor`), тесты — `tests/wildlife-slice.test.ts`. В кадре ничего не выделяется.
8. **Генератор.** Модели и риги пишет `tools/models/collection.py` (раздел «batch 6»): `add_bug(..., scale=FINE, rounding=CRISP, gloss=…)`. Файлы `content/collection/models.json5` и `rigs.json5` руками не правим.

Не менялись: id видов, ловля, коллекция, музей, сохранения.
