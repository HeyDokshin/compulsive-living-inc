# Wildlife & Fishing Vertical-Slice Prototypes (HEY-118)

**Epic:** `HEY-109` (*R&D Epic: Wildlife AI, Creature Quality and Fishing*)  
**Prerequisite:** `HEY-117` (`docs/audits/10-wildlife-fishing-audit.md`)  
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

- **CPU Simulation Cost: not measured.** No 600-frame allocation or timing run was ever written (corrected by the HEY-172/174 audit). `tests/plugins/fishing/wildlife-slice.test.ts` checks behaviour only: fish paths stay in water, the scare rule by gait, the rod/line/bobber phases with an early cancel, and bug heading, landing, scale and flee modes. Per-frame allocations in `bugs` and `fishing` are tracked in HEY-173.
- **Stable Contracts:** Zero changes to species IDs, catalog availability rules, inventory stacking, or save schemas.
- **Ready for Rollout:** Unblocks `HEY-98`, `HEY-99`, `HEY-97`, and `HEY-49`.

---

## 3. Эталон насекомого (HEY-97 / HEY-162)

**Что сделано.** Сначала пилот на трёх видах с разным планом тела (махаон, божья коровка, стрекоза), затем по тем же правилам — **все 50 видов** насекомых из `content/collection/collection.species.json5`. У каждого новая модель и движение по плану тела. Насекомые экспедиций (`expeditions:*`, 9 видов) не переделаны: у них прежние модели на сетке 1/16.

> **Обновление 0.78.0.** Модели рисуются по правилам ниже на сетке 1/24, а затем `insects.fine` переводит их на сетку 1/48: ноги, усики и рога — нитью в один воксель с «коленом» на сгибе, крылья — толщиной в один воксель с каймой и жилками (оттенки их же цветов), блик в глазу, снятые углы тела. Скругление (`round`) снято: насекомые рисуются простыми воксельными гранями (`style: 'blocks'`); тест держит 300–3200 вокселей на вид. В `gaits` добавлены `glide` (планирование), `look` (оглядывание на месте), `breath` (дыхание в покое), `stretch` (растяжение ползущих) и `hopPitch` (наклон в прыжке).

> **Вблизи (зум 5,8).** Воксели сетки 1/48 вблизи выглядели кубиками, поэтому там, где включены круглые формы (`render.characters.round`), тело скругляется (`round` с `fine: true`), а крылья рисуются листами (`wing`). Простые грани остались для выключенных круглых форм. Шары тела рисуются на мелкой сетке заново, без ступеней в два вокселя; блик — только в глазах.

### Правила

1. **Сетка и бюджет.** Воксель — 1/24 блока (было 1/16), размер в мире прежний: размах или длина 0,5–1,1 блока до масштаба плагина. 80–400 вокселей на вид (тест держит эти границы). Сглаживание `round: { subdiv: 2, smooth: 1, iso: 0.38 }`: рисунок остаётся чётким «по вокселям», тонкие детали не пропадают. Цена — 2–6 тыс. треугольников на насекомое (раньше 150–550); на сцене около 1,5 млн, насекомых одновременно не больше `maxBugs` (по умолчанию 9), то есть до 3 % сцены. Отдельного дальнего LOD у насекомых нет.
2. **Силуэт узнаётся с игровой камеры.** Один главный признак на вид, преувеличенный: «хвостики» махаона, рог носорога, челюсти оленя, усы усача длиннее тела, колено кузнечика выше спины, клешни уховёртки, четыре ноги-весла водомерки. Проверять снимком с обычной дистанции, а не только крупным планом.
3. **Три отдела тела.** Голова, грудь, брюшко различаются толщиной или цветом (кольца на брюшке, щиток другого цвета, «талия» у осы и муравья). Тело лежит поверх крыльев, а не под ними: камера смотрит сверху.
4. **Глаза, усики, ноги — там, где их видно.** Глаза — отдельным цветом с блеском (`gloss` 0,55–0,85). Усики, ноги, рога — цепочкой вокселей, соединённых гранями (`limb`): диагональные при сглаживании распадаются на шарики. Ноги рисуем у ползающих (выходят из-под края панциря и опускаются до земли); у летающих — подобраны под грудь.
5. **Крылья по виду.** Форма задаётся контуром (`OUTLINES`: парусник, круглые, угловатые, «лист», дельта совки, узкие бражника, пестрянка) или узкой лопастью (`blade`), а не овалом; рисунок крупный, 1–2 вокселя на элемент: кайма, перевязи, глазок. Крылья красятся ЗАГЛАВНЫМИ символами палитры — по ним генератор собирает риг с `wingL`/`wingR`.
6. **Зеркальность.** Модель симметрична относительно линии тела (z = 0), включая крап: шум берём от `|z|`. Тест проверяет каждую модель.
7. **Палитра.** 4–9 цветов: основной, тёмный контур, один-два акцента и небольшая вариация основного (шов панциря, жилка крыла, светлое брюшко). Панцири и глаза блестят сильнее тела. Два вида могут делить строитель, но не форму и цвета сразу (тест).
8. **Движение по плану тела** — `gait` у вида, числа в `gaits` конфига плагина `bugs` (панель F2):

   | gait | как движется | виды |
   | --- | --- | --- |
   | `butterfly` | редкий глубокий взмах, покачивание двумя волнами, без остановок; на цветке крылья «дышат» | 10 дневных бабочек, златоглазка |
   | `moth` | взмах чаще и мельче, полёт ровнее | мотылёк, зимняя пяденица, бражник, пестрянка, мёртвая голова, муравьиный лев |
   | `bee` | крылья размыты, короткие зависания, почти без покачивания | шмель, пчела, оса, журчалка, светлячок |
   | `dragonfly` | зависает на 0,7–2 с, бросок с разгоном и торможением, в броске наклон вперёд; стрекоза-красотка так летает низко над водой | 3 стрекозы |
   | `beetle` | короткие перебежки с паузами, раскачивается только на ходу; на цветке ходит по нему | жуки, цикада, богомол, паук |
   | `scurry` | быстрые перебежки, короткие паузы | муравей, жук-скакун, жужелица, уховёртка, клоп-солдатик |
   | `hopper` | долгая пауза, затем прыжок дугой | кузнечик, сверчок, саранча, снежная блоха |
   | `skater` | быстрые скольжения по воде | водомерка, плавунец |
   | `creeper` | медленно и почти без остановок | улитка, гусеница, мокрица, палочник |

   Без `gait` вид получает `butterfly` (порхающие крылья), `bee` (жужжащие) или `beetle` (без крыльев). Чистая логика — `src/plugins/bugs/behavior.ts`, тесты — `tests/plugins/fishing/wildlife-slice.test.ts`. В кадре ничего не выделяется.

9. **Генератор.** `tools/models/insects.py` — строители семейств и список видов; `tools/models/collection.py` пишет из него `content/collection/models.json5` и `rigs.json5` (руками их не правим).

### Семейства и строители

| строитель | что задаётся | видов |
| --- | --- | --- |
| `lepid` | контур крыльев, масштаб, функция рисунка, толстое тело, тип усиков | 15 бабочек и мотыльков |
| `bee` | размеры брюшка и груди, полосы, «талия», глаза, крылья | 4: шмель, пчела, оса, журчалка |
| `netwing` | длина брюшка, плотная грудь, тип глаз, две пары лопастей со стреловидностью | 5: две стрекозы, красотка, златоглазка, муравьиный лев |
| `beetle` | надкрылья, щиток, голова, ноги, усики, добавка (рог, челюсти, вёсла, фонарик) | 12: одиннадцать жуков и клоп-солдатик |
| `hopper` | длина, высота, усики, церки, крап, крылья за брюшко | 3: кузнечик, саранча, сверчок |
| свои | цикада, снежная блоха, богомол, палочник, уховёртка, муравей, гусеница, паук, мокрица, улитка, водомерка | 11 |

### Что осталось

- Сидящие на деревьях и камнях (цикада, жуки-носорог и олень, майский жук, усач, оса, паук, палочник, гусеница, жужелица, уховёртка, мокрица, улитка) по-прежнему неподвижны: своё движение у них видно только при бегстве.
- Ноги не анимируются: шаг передаётся раскачкой корпуса.
- Прозрачности у крыльев нет (материал моделей непрозрачный): «стеклянные» крылья — светлые с жилкой.
- Производительность измерена только числом треугольников, времени кадра на устройствах не снимали.

Не менялись: id видов, ловля, коллекция, музей, сохранения.
