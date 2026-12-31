# Переход на WebGPU: инвентарь (HEY-262, 31.12.2026)

Все места, которые зависят от WebGL, и задача эпика HEY-261, которая их переводит. Снимок `v0.98.0` вместе с пилотом (HEY-336, HEY-337), three r187. Прочитано по коду; что проверено запуском, сказано отдельно. Первый вариант (v0.96.6) лежит в Linear, в документе эпика.

## Коротко

- **Своего GLSL около 6000 строк:** примерно 4500 в материалах (деревья, 270 строк, уже переведены) и 1400 в проходах кадра. Ещё около 650 в `n8ao` и шейдеры библиотеки `postprocessing`.
- **Мешает прежде всего число вершинных буферов.** WebGPU даёт 8, и это потолок самой видеокарты на обоих Mac. У мебели и сделанных вещей их 9–11. Земля, люди, трава и отдельные листья стоят ровно на восьми.
- **Текстур хватает.** Больше 14 не берёт ни один шейдер, предел 16, а попросить можно до 48.
- **Непереведённое не падает, а молча рисуется неправильно.** Поэтому сравнение снимков (HEY-263) нужно раньше всего остального.
- **Часть работы можно выпустить на нынешнем рендерере и без узлов:** точки, упаковку атрибутов, превью рыбы.

## Пределы

Спрошено у Chrome 159 на M1 и M5 Pro, ответы одинаковые.

| Предел на один шейдер | Без просьбы | Сколько есть | Сколько нужно игре, «Ультра» |
| --- | --- | --- | --- |
| Вершинные буферы | 8 | **8** | до **11** |
| Текстуры на стадию | 16 | 48 | до 14 |
| Семплеры на стадию | 16 | 16 | до 14 |
| Переменные между стадиями | 16 | 28 | не считали; у мебели с краской, рисунком и погодой близко к 16 |

three сам не просит больше, чем дают без просьбы (`requiredLimits` пуст). У телефонов и Windows пределы не спрашивали.

**Что где занято.** «Ультра», лес, лето и зима, дождь, ночь; 114 разных шейдеров.

| Материал | Буферы | Текстуры |
| --- | --- | --- |
| Сделанные вещи (`hardSurface`) с краской, рисунком или светом, по одной | 9 | 11 |
| Они же в наборах (`InstancedMesh`) | **9–11** | 11 |
| Земля | 8 | до 14 |
| Кожа и мех людей | 8 | 12 |
| Отдельные листья | 8 | 11 |
| Трава | 8 | 10 |
| Ткань одежды | 6 | 13 |
| Вода | 5 | 14 |

Всего над пределом 9 шейдеров из 114, и все они — `hardSurface`. Лишнее там `surfacePosition`, `surfaceNormal`, `hardSurface`, `seam`, `dyed`, `glow`, `face`: их надо сложить в общие буферы, в воркерах и в `still.ts`.

## Что делает three r187 с непереведённым

| Что | Что будет в `WebGPURenderer` |
| --- | --- |
| `onBeforeCompile`, `defines` | молча пропустит, нарисует обычный материал |
| `ShaderMaterial`, `RawShaderMaterial` | ошибка в консоли и пустой материал |
| `customDepthMaterial` | не читается: тени только из самого материала (`castShadowPositionNode`, `maskShadowNode`) |
| `Points` | точка в 1 пиксель, и на WebGL2 тоже |
| `onUpload` у буферов | не вызывается: память земли перестанет освобождаться, без предупреждения |
| `renderer.compile` | то же, что `compileAsync`: сборка идёт потом, а свет к тому времени уже вернули |
| `DynamicDrawUsage` | буфер отправляется каждый кадр, даже если не менялся |
| `PMREMGenerator`, `WebGLCubeRenderTarget`, `ShaderChunk`, `WebGLRenderer` | их нет в `three/webgpu`, у первых двух есть свои замены |

## Кто что переводит

Проверка: каждый файл, который находят команды из раздела «Как обновить», есть в этой таблице.

| Задача | Файлы | Что мешает |
| --- | --- | --- |
| **2.1 HEY-269** Свет | `gi/giShader.ts`, `style.ts`, `nodes/bridge.ts`, `nodes/shadow.ts`, `SceneLighting.ts`, `SkyDome.ts`, `RoomBackdrop.ts`, `RoomReflections.ts`, `rooms/windowSun.ts` | Отсвет, лампы, облака и тени уже есть в узлах для `lambert`; `standard` и `physical` их не имеют. Куб комнаты и PMREM меняются только вместе с рендерером |
| **2.2 HEY-271** Погода на вещах | `surfaceWeather.ts`, `SnowPrints.ts`, `player/footprints.ts` | Семьи включают её через `#define` (`SNOW_STAYS`, `SNOW_LIES_ON` и другие): в узлах это поля материала. После неё готовы и деревья зимой |
| **2.3 HEY-266** Земля | `terrainMaterial.ts`, `voxelMaterial.ts`, `LandMaterials.ts` | 850 строк, 8 буферов ровно, до 16 текстур по объявлению. Функция с uniform не бывает общей: `groundOf` вписывается в каждый вызов. Сначала замер урезанной земли на M1 |
| **2.4 HEY-268** Вода | `terrainMaterial.ts`, `LocalWaterWaves.ts` | 570 строк. Читает три картинки в порядке строк и глубине WebGL |
| **2.5 HEY-289** Отделка | `hardSurface.ts`, `finishMaterial.ts`, `opticalFinish.ts`, `glow.ts` | **Сначала упаковать атрибуты.** Правка текста `envmap_physical_pars_fragment` становится узлом окружения |
| **2.6 HEY-267** Вещи и дома | `ModelMaterials.ts`, `paintMaterial.ts`, `FaceAtlas.ts`, `boulders/view.ts`, `decking/view.ts` | `paint` нужен свой способ не разворачивать циклы теней: компилятор Metal на нём уже ломался |
| **2.7 HEY-270** Трава и растения | `meadow/paint.ts`, `plantMaterial.ts` | 8 буферов ровно. `Scatters` помечает буферы `DynamicDrawUsage` |
| **2.8 HEY-272** Люди и звери | `characterMaterial.ts`, `skinSurface.ts` | 8 буферов ровно. Шейдер узлов зависит от числа костей, а мост этого не знает. Первой нужна сцена с костями в `tests/ci/nodes` |
| **2.9 HEY-290** Переходы и тени | `dissolve.ts`, `lodTransition.ts`, `ghost.ts`, `depthKinds.ts`, `leafMaterial.ts`, `Batches.ts` | Копии оборачивают GLSL чужого материала: каждой переведённой семье нужна своя маска. Лучше одна на всех, **до** домов и мебели |
| **2.10 HEY-273** Частицы и осадки | `weather/particles.ts`, `weather/gpuField.ts`, `weather/eaveDrops.ts`, `motes/index.ts`, `puffs/index.ts`, `night/index.ts`, `lighthouse/festive.ts`, `lighthouse/light.ts`, `rooms/windows.ts`, `halo.ts` | Пять `Points` превратить в квадраты; это можно сразу, на GLSL. Сами осадки переводятся легко |
| **2.11 HEY-276** Рыбы и музей | `fishing/body.ts`, `fishing/waterMarks.ts`, `museum/shoal.ts`, `museum/waterLook.ts`, `collection/portraitMaterial.ts`, `collection/catchPreview.tsx` | Общий текст `fishStroke` в трёх местах. Второй `WebGLRenderer` превью проще убрать сразу: рисовать через `TurnView` |
| **3.1 HEY-264** Запуск | `Renderer.ts`, `session/settings.ts` | `await renderer.init()` до первого кадра, а игра собирает всё сразу |
| **3.2 HEY-265** Кадр и тени | `SceneLighting.ts`, `pcss.ts`, `nodes/pcss.ts` | Нет `shadowMap.needsUpdate`; карта рисуется раз в кадр браузера |
| **3.3 HEY-284** Одна цепочка | `framePipeline.ts`, `PostFX.ts`, `StretchPass.ts` | Библиотека `postprocessing` уходит целиком. Своя цепочка из целей и квадратов ближе к нынешнему коду |
| **3.4 HEY-274** Эффекты | `HdrFX.ts`, `CornerShadePass.ts`, `volume.ts` | Готовые AO и bloom в three выглядят иначе. Перенести `n8ao` точно или перейти на GTAO — решать владельцу |
| **3.5 HEY-286** Облака и воздух | `CloudLayer.ts`, `volume.ts` | Глубина 0…1, строки сверху, область отсечения сверху |
| **3.6 HEY-287** Что видит вода | `WaterOptics.ts`, `WaterHistory.ts` | То же |
| **3.7 HEY-285** Яркость | `LuminanceProbe.ts` | Становится проще: одно чтение без ожидания |
| **3.8 HEY-288** Стекло интерфейса | `GlassPass.ts` | Копия с канвы работает только при одинаковом формате |
| **3.9 HEY-275** Иконки и портреты | `IconRenderer.ts`, `Portraits.ts`, `ItemView.ts`, `ReadBack.ts` | Строки читаются снизу или сверху в зависимости от способа. Пока иконки на GLSL, GLSL переведённых семей удалить нельзя |
| **3.10 HEY-291** Память | `letGo.ts` | Нет `onUpload`: землю отпускать по-другому |
| **3.11 HEY-277** Настройки и замеры | `renderStats.ts` | Нет `info.programs`, `calls` считает за всё время |
| **3.12 HEY-293** Без рывков | `Rehearsal.ts`, `LandMaterials.ts` | Репетиция комнаты включает лампы только на время одного вызова |

## Тесты, которые смотрят на GLSL

Каждый переписывает та задача, которая убирает его шейдер: проверять поведение или числа, а не строки.

| Задача | Тесты |
| --- | --- |
| 2.1 | `bent-normal`, `lamp-shade`, `lighting-switch`, `lit-zones`, `room-probe`, `scene-lighting`, `scene-uniforms`, `sheen`, `ultra-light`, `wind`, `reflections.e2e` |
| 2.2 | `snow-cap` |
| 2.3 | `ground-kinds`, `shader-fast-paths` |
| 2.4 | `water-field`, `water-light`, `water-waves.e2e`, `wave-compute` |
| 2.5 | `finish-materials`, `hard-surface`, `model-weave-quality`, `optical-finish` |
| 2.8 | `figures`, `skinned`, `skin-surface` |
| 2.9 | `depth-kinds`, `dissolve`, `ghost`, `leaf-shadow`, `lod-transition` |
| 2.10 | `airDots`, `fall`, `halo`, `motes-plugin` |
| 2.11 | `fish-body`, `fish-water`, `fishing-visuals` |
| 3.2 | `pcss` |
| 3.4 | `corner-shade`, `smaa` |
| 3.6 | `water-optics`, `water-optics.e2e` |
| 3.12 | `rehearsal` |

`tests/ci/nodes*` и `node-materials` сравнивают узлы с GLSL. Они живут, пока живы оба, до 4.3 (HEY-283).

## Предлагаемые правки порядка

Порядок эпика остаётся, три вещи стоит сдвинуть вперёд:

1. **Подготовка без узлов**, каждую можно выпустить отдельно: точки в квадраты (часть 2.10), упаковка атрибутов мебели (часть 2.5), превью рыбы через `TurnView` (часть 2.11). Для игрока ничего не меняется, а крупные семьи перестают упираться в пределы.
2. **Маска для копий** (часть 2.9) — сразу после погоды, до домов и мебели: иначе они не смогут растворяться и сменять дальние копии.
3. **Запуск на новом рендерере только для разработки** (3.1) — раньше конца материалов: непереведённое там видно сразу.

## Решать владельцу, но не сейчас

- Углы (AO): перенести точно или взять готовый GTAO, который выглядит иначе. Понадобится к 3.4.
- Браузеры без WebGPU: тот же новый рендерер через WebGL2 (советую, один набор шейдеров) или старый рядом. Понадобится к 4.1.
- Моды со своим GLSL после смены рендерера работать не будут. Эпик обещает их не ломать. Понадобится к 4.3.

## Как обновить

```bash
grep -rnE "\.onBeforeCompile = |new (T\.)?(Raw)?ShaderMaterial|ShaderChunk\.|RenderTarget\(" src
```

```bash
grep -rnE "new (T\.)?Points\(|getContext\('webgl|getContext\(\) as|renderer\.getContext\(|readRenderTargetPixels|BasicShadowMap" src
```
