# 05 · Как сделать плагин

Плагин = папка `src/plugins/<id>/` с файлом `index.ts`. Игра находит её сама, регистрировать нигде не нужно.
Живые примеры: [terrain](../src/plugins/terrain/index.ts) (шаги генерации, конфиг, команды), [flora](../src/plugins/flora/index.ts) (инстансы, стиль, реакция на события), [player](../src/plugins/player/index.tsx) (ввод, физика, камера, компоненты, свои события), [characters](../src/plugins/characters/index.ts) (система анимации для любого рига).

```ts
import { definePlugin, z } from '@sdk'          // только @sdk, никогда engine/*

declare module '@sdk' {                          // расширяем общие типы
  interface Components { growable?: { stage: number } }
  interface GameEvents { 'garden:grown': { uid: number } }
}

export default definePlugin({
  id: 'garden',                                  // = namespace: garden:rose, garden:grow …
  version: '0.1.0',
  dependsOn: ['terrain'],

  setup(api) {                                   // регистрация
    const cfg = api.config.define(z.object({
      growSpeed: z.number().min(0).max(5).default(1).meta({ step: 0.1 }),   // → ползунок в панели F2
    }))
    api.components.define('growable', z.object({ stage: z.number().default(0) }))
    api.systems.add({ id: 'grow', phase: 'update', run: ({ dt }) => {
      for (const e of api.entities.query('growable')) e.growable.stage += dt * cfg.growSpeed
    }})
    api.commands.register({ name: 'grow', description: 'Вырастить всё', run: () => 'ok' })
  },

  start(api) {                                   // реестры и контент уже загружены
    api.entities.spawn('garden:rose', { transform: { x: 0, y: 1, z: 0, rotY: 0 } })
  },
})
```

## Что даёт `api`

| | |
|---|---|
| `api.registry('blocks')` / `api.createRegistry('garden:seeds', schema)` | контент: `register`, `modify`, `tag`, `get`, `tagged('#ns:tag')`, `onChange` |
| `api.entities.spawn(prefabOrComponents, overrides)` | создать сущность; `despawn(e)` — убрать, `has(e)` — жива ли |
| `api.entities.query('a', 'b')` | сущности с этими компонентами: живой список (`for…of`, `size`, `first`, `onAdded`, `onRemoved`); повторный вызов даёт тот же список |
| `api.entities.set(e, 'blocker', value)` / `unset(e, 'blocker')` | дать сущности компонент (проверяется схемой, заменяет прежний) или забрать его |
| `api.services.get('items:inventory')` / `find('weather:forecast')` | сервис жёсткой зависимости (есть всегда) / необязательной (`undefined`, если плагина нет) |
| `api.components.define(name, schema, { version, migrations })` | объявить компонент (валидация, сохранения, инспектор); при смене формы — новая версия и шаг миграции, как у `save.register` |
| `api.entities.player()` | кто играет: сущность игрока с местом, где он стоит (`undefined`, пока остров не открыт). Спрашивать можно каждый кадр — ничего не выделяет. Запрос `api.entities.query('player', 'transform')` — только тому, кому нужны все игроки |
| `api.deeds.did(kind, { actor, id, of, count, facts })` / `.on(fn)` / `.fits(deed, params)` / `.byPlayer(deed)` | что кто-то сделал. Плагин, которому принадлежит действие, сообщает дело; задания, истории, праздники слушают все дела сразу и не подписываются на события каждого плагина — новое занятие, и мода тоже, засчитывается везде. `of` — реестр, из которого `id` (тогда задание может спросить по тегу: `tag`, `ids: ['#core:digs']`), `facts` — что ещё спросить по имени (`{ kind: 'fish' }`). Дела игры названы коротко (`catch`, `pick`, `craft`, `cook`, `sell`, `buy`, `talk`, `gift`, `help`, `donate`, `harvest`; от движка — `interact`, `open`, `visit`), дела мода — своим именем (`mymod:dance`). Ничего не хранит: счёт ведёт тот, кто считает |
| `api.random()` | случайность того, что происходит на острове (кто въедет, что вырастет, что выпадет): число в [0, 1) из своего ряда плагина — от зерна острова, сохраняется с ним; `pick(list)`, `chance(p)`, `range(a, b)`, `int(n)`. Тот же остров идёт так же. Для украшения кадра (искры, звук, жест) — `Math.random` |
| `api.systems.add({ id, phase, after, before, run })` | фазы: `input → preUpdate → update → postUpdate` (тик 20 Гц), затем каждый кадр `frame` (что происходит) и `render` (как выглядит). Порядок внутри фазы — по именам: `after: ['characters:biped']`, `before: ['faces:faces']`; без них — как добавлены |
| `api.events.on/emit` | «что-то случилось» |
| `api.hooks.tap(name, fn, { priority })` | «что-то вот-вот случится» — изменить значение или отменить |
| `api.config.define(schema)` | живые настройки, файл `config/<id>.json5`, панель F2. `api.config.onChange` зовут, только когда значения действительно изменились; неверное значение в файле заменяется умолчанием (и названо в логе), остальной файл действует |
| `api.input.action('jump', ['Space', 'Pad0'], 'Прыжок')` | действие ввода; `isDown`, `wasPressed`, `on`; с подписью — игрок может переназначить в настройках |
| `api.input.keyLabel('jump_mod:jump')` | что написать на клавише (следует за привязками и устройством) |
| `api.input.device` | чем играют сейчас: `'keyboard'`, `'gamepad'` или `'touch'` (сигнал) |
| `api.input.hold('jump_mod:jump', down)` | кнопка на экране держит действие, как клавиша |
| `api.input.capturePad(fn)` | нажатия контроллера сначала получает `fn` (свой режим, как фоторежим); вернуть `true` — забрать нажатие |
| `api.ui.captureEscape(fn)` | Esc без открытого окна сначала получает `fn`; вернуть `true` — забрать себе, и меню не откроется (фоторежим) |
| `api.input.onGesture(fn)` | касание оказалось жестом двумя пальцами: отменить то, что оно начало |
| `data-pad-layer` на оверлее | вне окон: контроллер выбирает кнопки внутри него; `="quiet"` — только когда игрок сам нажмёт направление; `data-pad-last` — не выбирать первым; `data-pad-asks` — слой ждёт ответа, и стрелки с Enter на клавиатуре тоже выбирают в нём |
| `<ui.Button tab>` | вкладка окна: LB и RB переключают соседние |
| окно с `onBack` | A и Esc сначала спрашивают его: `true` — сделан шаг назад внутри окна |
| сервис `emotes:show` | `show(entity, 'emotes:joy')`, `say(entity, 'Привет!')` — эмоция или реплика над головой; событие `emotes:shown`; эмоции — реестр `emotes:emotes` |
| `biped.action = { name, t: 0 }` | анимация: `swing`, `pickup`, `wave`, `cheer`, `nod`, `sad`, `clap` |
| `api.commands.register(...)` | команда консоли (`` ` `` / `ё`) |
| `api.render.add(object3D)` | объект сцены three.js; при выгрузке плагина убирается, а его геометрии, материалы и canvas-/data-текстуры освобождаются сами. Одолженное у движка (`render.material(id)`, материалы моделей) помечено `userData.shared` и остаётся; часть со своим `userData.dispose` освобождает себя сама |
| `api.render.remove(object3D)` | убрать насовсем то, что добавил `add` (вид строится заново): движок больше не держит объект, освободить его геометрии и материалы — дело плагина. Спрятать на время — `visible` |
| `api.render.models.voxel(id, { scale?, palette?, shadow? })` / `api.render.models.instanced(id, places, { palette? })` | модель как объект three.js (`shadow: false` — без своей тени); много неподвижных копий одной модели одним вызовом отрисовки на часть модели (`places`: `{ x, y, z, rotY?, scale? }`), освобождать — `obj.userData.dispose()` |
| `api.render.ground.flatten(id, cells, over?)` | клетки (`x + z * sizeX`), где поверхность рисует сам плагин (настил пирса, доски): земля там ровная и без снега; у каждого `id` свои клетки, `null` убирает; `over` — на сколько выше земли на этом стоят |
| `api.render.models.still(things)` | много разных неподвижных вещей (`{ model, x, y, z, rotY?, rotX?, scale? }`) одним объектом: по отрисовке на материал; `userData.dispose()` освобождает |
| `api.world.getBlock / setBlock / isSolid / surfaceY / topAt` | воксельный мир (`surfaceY` — где стоят, `topAt` — верх столбца вместе с водой); `setBlock` проходит через хук `world:beforeSetBlock` |
| `api.walk.stand(x, z)` / `floorAt(x, z)` / `path(from, spec)` / `walker(rules)` | ходьба по нарисованной земле: высота, где можно встать (`null` — нельзя) / высота под ногами в точке / путь (`nearest` — хотя бы до ближайшей достижимой клетки) / тело-круг с `move`, `inside`, `rescue` |
| `api.world.regenerate(seed?)` / `regenerateSoon()` | пересоздать остров |
| `api.world.sketch(run)` | заново просчитать карты генерации острова из его зерна, не трогая мир: `run` получает контекст `worldgen`. Нужен тому, что генерация знает, а сейв не хранит. Годится, пока генератор тот же, что сделал остров: остров старого сейва по зерну не узнать, поэтому такое лучше хранить в сейве (так `terrain` хранит виды воды и зоны) |
| `api.registry('worldgen').register({ id, order, run(ctx) })` | шаг генерации мира |
| `api.textures.pattern(name, fn)` | свой процедурный паттерн текстур |
| `const shot = api.render.camera.shot(seconds, { clip })` | кинокадр поверх обычного вида: начинается с того, что камера показывает сейчас; двигать — писать в `shot.target`, `zoom`, `pitch`, `yaw`, `clip` (срезать всё ближе к камере); `shot.end(seconds)` возвращает вид. Кадры разных плагинов складываются стопкой: виден последний, и никто не выключает чужой |
| `api.render.camera` | остальное о камере — только чтение (`target`, `viewYaw`, `shownZoom`, `quarter`, `forwardXZ()`), плюс `rotate(steps)`, `tiltBy`, `jumpTo(x, y, z)` |
| `api.render.add(obj, { cull: true })` | всё, что лежит в объекте сейчас или попадёт в него позже, рисуется только в кадре — по изогнутому миру (камни по острову, жуки, рыбы) |
| `api.render.inView(x, y, z, r)` | попадает ли шар в кадр — с изгибом мира и линией горизонта; меш, который прячется по этой проверке, ставит `frustumCulled = false` (проверка three.js считает мир плоским) |
| `api.render.scatter({ geometry, far, full, material, casts, order })` | тысячи одинаковых вещей, стоящих на месте (трава, цветы): места отдаются по частям — `put(ключ, matrices, tints)` кладёт часть (или заменяет только её), — а движок каждый кадр рисует из них только те, что в кадре и не за холмом, — одним вызовом на модель, сколько бы их ни было по острову; где вещь мелка на экране (блок меньше `full` пикселей), берётся лёгкая копия `far`, она же даёт тень. `hidden[i] = 1` у части (её возвращает `put`) и `changed()` убирают отдельные, `visible` — все, `dispose()` — насовсем |
| `api.render.pixelsPerBlock` / `api.render.models.eachEyes(fn)` | детализация по зуму; глаза и рот персонажей, которые сейчас видны: веки, взгляд, брови, губы |
| `api.render.vegetationDensity` / `api.render.grassDensity` | сколько растений рисовать геометрией (доля от полного числа) и во сколько раз гуще одна трава; задаёт уровень качества |
| `api.render.shadeByAlpha` | можно ли материалу самому решать, сколько тени углов (AO) на него ложится: тогда доля пишется в альфу непрозрачного пикселя (0 — без тени, 1 — вся; так трава светлее у кончиков). `false` — альфу никто не читает, пишите 1 |
| `api.control.hold('мой:повод', { hideHud, controls, freeze })` | Занять игрока на время: спрятать HUD, забрать управление, везти его; возвращает функцию «отпустить». Поводы разных плагинов складываются |
| `api.control.free` | Игрока никто не занял (нет окна, сцены, чужого повода) — можно начинать своё |
| `ui.Quiet watch={значение}` / `api.ui.peek` | «тихая» часть HUD: видна несколько секунд после изменения и пока HUD «подглядывают» (телефон) |
| `api.ui.window({ …, bare: true })` / `api.ui.hasWindow(id)` | окно без листа (рисует себя само) / есть ли такое окно |
| `api.ui.window({ …, sheet, wide, align, closable })` | лист стекла: `sheet` — `'card'` (по умолчанию: заголовок и содержимое), `'narrow'` (колонка), `'full'` (весь экран); `wide` — карточка пошире; `closable: false` — выхода нет |
| `api.ui.window({ …, get sheet() {…}, get back() {…}, onBack })` | лист, который меняется: геттеры читают сигнал; `onBack` — шаг назад внутри окна (`true` — остались в нём), `back` — как он назван |
| `api.ui.portrait(model, px)` / `ui.Face src size` | портрет: голова и плечи с модели (`{ shape: 'skinned', ref, … }`); соседа — `villagers:bond.portrait(id, px)` |
| `ui.useActions([{ button: 'go', label }, { button: 'x', label, key: 'KeyF', run }, { button: 'pad', label, turn }])` | что можно сделать, под листом: B — применить выбранное, Y и X — свои, `rt` — третья своя (правый курок), `pad` — крестовина (PageUp и PageDown), `start` — «готово» (+ на контроллере): белая кнопка в конце ряда |
| `ui.Picks` из `ui.Pick picture name taken onTake` / `ui.Dabs label colors value onTake` | выбор, который применяется сразу по нажатию: картинки того, что получится, и пятна цвета; `lead` у `ui.Dabs` и `ui.FinishPicker` — что стоит перед цветами |
| `api.ui.portrait(model, { px, of })` | портрет персонажа картинкой (адрес, как у `itemIcon`): `of` — `face` (по умолчанию), `features`, `bust`, `whole`, `legs`, `back`; рисуется в стороне от кадра и хранится по облику. Лицо соседа, одетого как сегодня, — `villagers:bond.face(id, px)` |
| `ui.Icon name="coin"` / `ui.Coins value={120}` / `ui.AnyIcon value={def.icon}` | своя картинка; цена; картинка из поля `icon` — имя, адрес или эмодзи |
| `ui.Picture api item icon color size` / `ui.Sign icon color` / `ui.Drawing api id width` | картинка вещи, а если такой вещи нет — значок на поле своего цвета; рисунок с табличек (`drawings`) |
| `ui.Steps of={[{ label, note, state }]}` / `ui.Progress name count value note` / `ui.Note icon` | дорожка из ступеней со звёздами (`done`, `now`); как далеко всё дело — полоска со словами; строка, которую стоит знать |
| `<ui.Heading end={…}>` / `useActions([{ button: 'back', label, run? }])` / `ui.Look beside` | вкладки и кошелёк на одной строке с заголовком; куда сейчас ведёт «назад» (само действие — `run` или `onBack` окна); картинка рядом со словами |
| `api.ui.modelIcon(ref, px)` | картинка модели, которая не вещь: фонтан, причал |
| реестр `calendar:events`, сервис `calendar:show(день)` | что бывает в какой день — в календарь (ниже); открыть календарь на этом дне |
| реестр `phone:apps` | приложение телефона (`icon` — имя картинки или эмодзи): `{ id, name, icon, color, order, window }` — открывает окно любого плагина; из кода — `open` (действие) и `waiting` (сколько ждёт: число на плитке, при нуле приложение скрыто) |
| сервис `quests:progress` | `points` (листики), `milestones()` — достижения как дорожки ступеней (окно `quests:milestones`) |
| сервис `faces:control` | `show(who, 'joy', сек)`, `mood`, `talk(who, on)` — реплика началась или кончилась, `letter(who, i, text)` — сказана буква: губы принимают её форму (без букв рот шевелится сам), `listen(who, on)` — слушает с закрытым ртом, `look(who, at)` — глаза и голова, `ofLine(text)` — мимика (`neutral happy joy sad worried angry surprised sleepy love shy thinking wink`) |
| сервис `cutscene:talk` | `conversation(windowId, () => собеседник)` — окно-разговор крупным планом; `line(text, кто?)`, `typing(on, кто?)` (без «кто» говорит собеседник), `letter(i, text)`; `cheat(rotY)` — повернуть лицом к камере, `with(кто)` — говорят ли сейчас именно с ним (кто может стоять рядом с чужим разговором, спрашивает перед `cheat`); третий аргумент `conversation` — `(shot, aspect) => …`: кто знает место, сам ставит кадр |
| `api.ui.slot('hud.bottomLeft', Component)` / `api.ui.window({ id, title, component })` / `api.ui.toast(text)` / `api.ui.notify(text, { icon })` | интерфейс на Preact (TSX): слоты HUD, окна, короткие сообщения, уведомления в телефон; компоненты `ui.Pill`, `ui.Button`, `ui.ItemSlot`, `ui.Grid`, `ui.Cell` (большая ячейка карманов), `ui.GlassPill`… из `@sdk`; `ui.useSlotDrag` — перетаскивание вещей между ячейками мышью и пальцем; `const [line, say] = ui.useLine(первая)` и `<ui.Dialogue {...line}>` — реплики собеседника: повторённая теми же словами печатается и звучит снова |
| `api.registry('interactions').register({ id, tool, block, entity, when, run, label, button })` | ячейка матрицы взаимодействий; `button: 'secondary'` — второстепенное (повернуть, забрать): кнопка действия одна, и если есть и главное, игрок выбирает; `button: 'hold'` — начинается удержанием кнопки действия (клавиша, контроллер, мышь, палец; `player.holdAct`), тап его не вызывает, а длится оно, пока кнопку держат; `inPlace` — клик делает с места, `reach` — издалека, `near` — только вплотную |
| `api.interactions.at(actor, x, z)` → `find` / `perform` | что произойдёт / сделать действие в клетке |
| теги действий (`tags` в записи `interactions`) | чужой плагин узнаёт действие по тегу, а не по id (`api.registry('interactions').isTagged(id, '#core:digs')`), так что действие мода с тем же тегом считается так же. Теги игры: `core:digs` (копание: под ним сходит снег) · `core:holes` (выкопать ямку: первая проба лопаты) · `core:hole_fills` (закопать ямку: превью лопаты) · `core:lifts` (снять дорожку или настил: превью лопаты) · `core:net_swings` (взмах сачком впустую: жуки разлетаются) · `core:weeding` (вырван сорняк: трава рядом примята) · `core:flower_watering`, `core:tree_shakes`, `core:placing`, `core:paving` (числа достижений и задания `place`, `pave`) |
| `api.services.provide(name, impl)` / `get(name)` | API для других плагинов (тип — через `interface Services`) |
| `api.audio.play(id, { at, volume, pitch })` | звук из реестра `sounds` (синтез или файл); `at` — тише вдали от камеры |
| `api.audio.note({ wave, freq, duration, at, bus })` / `api.audio.loop({...})` | отдельные ноты (генеративная музыка) и непрерывные звуки (прибой); `api.audio.ready` / `time` |
| `api.fx.burst(id, at, { color, amount, scale })` | частицы из реестра `particles` |
| `api.time.now()` / `hour` / `sunHour` (час света: как если бы солнце вставало в 6 и садилось в 18 — для звёзд, светлячков, красок заката) / `season` / `seasonOn(dayIndex)` (сезон любого дня: для вчерашнего и пропущенных, `season` — сегодняшний) / `dayIndex` / `shift(ms)` | часы игры; события `time:hour`, `time:day` (`catchUp` для пропущенных дней), `time:season` |
| хук `light:adjust` | поправить свет каждый кадр (погода) |
| хук `interior:way` | кто-то входит в комнату (`to`) или выходит (`null`): сколько секунд видно дорогу до занавеса. Плагин `doors` за это время распахивает дверь; сервис `doors:way` (`pass(building)`) открывает её для соседа и отвечает, через сколько секунд она открыта (0 — двери нет или её не видно): столько сосед ждёт у порога |
| `api.content` | контент как данные: `registries()`, `schema(name)`, `get`, `without(name, id, mod)`, `check(name, entry)` — для редакторов |
| `api.mods` | моды игрока: `list`, `create`, `read`, `write` (сразу в игре), `exportZip` |
| слот `menu` | кнопка в Esc-меню (`api.ui.slot('menu', …)`) |
| `api.render.views.offset(entity, x, y, z, roll?, tall?, size?)` / `offset(entity, null)` | нарисовать сущность в стороне от её места (падающий фрукт) и вернуть обратно; `tall` — доля высоты (сплющить при ударе о землю), `size` — во сколько раз больше: только картинка, подбор и сейв — по настоящей клетке |
| `api.render.views.turn(entity, part, x?, y?, z?)` / `turn(entity, null)` | повернуть часть вещи `made` (дверцу, флажок) вокруг её петли, радианы; вернуть все части в покой |
| `api.render.views.leaveTo(entity, taker)` | вызвать перед `despawn`: картинка сущности улетит в руки тому, кто её взял, а не сожмётся на месте |
| `api.render.views.prop(model, { above }?)` / `handTo(prop, taker)` | картинка вещи, которой на острове уже нет (падающее срубленное дерево, сорванный цветок): рисуется в общем батче, двигается записью в поля, `drop()` убирает; `above` — только то, что выше этой высоты (спиленное дерево над пнём); `handTo` — улетает в руки |
| `api.render.views.place(who, { radius, opacity })` | персонаж (из `models.character`), который стоит в комнате предметом, а не сущностью: движок сам проигрывает его движения, ставит ноги на землю, кладёт тени, меряет мех и меняет файл вместе с графикой. Возвращает функцию «убрать навсегда» |
| `api.render.views.expect(models)` | что может появиться на острове в любой миг (пень, полено): всё нужное для рисования (на земле и в руке) готовится при загрузке острова, и первое появление не останавливает картинку |
| `api.render.weather.wind(strength)` | как сильно качаются растения (1 — лёгкий ветерок) |
| `api.render.weather.daylight({ sunrise, sunset } \| null)` | когда по часам встаёт и садится солнце: весь световой день (цвета, путь солнца, окна) ложится между ними; `null` — часы движка (`light.sunrise`, `light.sunset`: 6 и 20). Погода с реальным прогнозом ставит настоящие восход и закат |
| `api.render.weather.set({ snow?, ice?, litter?, litterColors?, stars?, wet?, rain?, frost?, clouds?, overcast?, mist? })` | что лежит на острове (0…1): снег на всём, что смотрит вверх, лёд от берегов, листья или лепестки двух цветов; звёзды в воде; мокрая земля с лужами, дождь по ним, иней; пасмурность (приглушает цвета); туман у земли, вдали гуще — рисует проход дымки, если он есть (`api.render.weather.drawsMist`), иначе плагин рисует свой |
| `api.render.ground.puddleAt(x, z)` | сколько воды стоит в этой точке ровной земли (0…1; под снегом — 0) |
| `api.render.ground.addTreads(boards)` | точные верхи ступеней, которые рисует комната: ступни встают на них; возвращает функцию снятия (при выгрузке плагина снимаются сами) |
| `api.render.water.surfaceAt(x, z)` | высота, на которой нарисована вода в этой клетке (чуть ниже верха блока), или `null`, если воды нет или она чем-то накрыта |
| `api.render.ground.version` | растёт, когда холмы острова легли иначе: то, что стоит на `ground.lift`, пора переставить |
| `api.render.water.impulse(x, z, radius, strength, heading?)` | круг на воде, а с курсом (радианы) — клин следа за лодкой; только на острове и при локальных волнах (Ultra) |
| `api.session` | имя острова и игрока (`name`, `player`), `rename(...)`; событие `session:created` — новый остров показан, пора создавать персонажа |
| `api.save.hasData` | в сейве есть данные этого плагина (нет — новый остров или плагин появился позже: пора засеять; нет и тогда, когда данные не прочитались, — поэтому сначала проверьте, что ваших сущностей на острове ещё нет) |
| `api.render.views.refresh(entity)` / `api.render.setZoom(z)` | пересобрать модель сущности после смены `model` / плавный зум |
| события `ui:opened` / `ui:closed` | окно открыто или закрыто |
| `api.world.pick(clientX, clientY)` / `api.input.pointer` | клетка под мышью (с учётом изгиба мира) |
| `api.world.pickThing(clientX, clientY, within, wants)` | предмет или житель, нарисованный под мышью ближе `within` (это `t` из `pick`), из тех, кому `wants` говорит «да»; в ответе — клетка, к которой идти |
| `api.render.stylize(material, { sway, flowUv })` | дать своему материалу стиль игры: изгиб мира, покачивание, течение |
| `api.render.blockSurface(blockId, rects, y, { depth? })` | плоская поверхность с текстурой блока; у воды `depth` — глубина для цвета (так сделано море вокруг острова) |
| компонент `blocker: { w, d, h, round? }` / `api.world.blockerAt(x, z)` / `updateBlocker(entity)` (после переезда сущности) | персонажи обходят сущность; `w × d` клеток вокруг её центра (дерево 1×1, музей 5×5); `round` — радиус ствола или камня в середине клетки, мимо которого проходят боком; взаимодействие находит её из любой клетки |
| `api.placement.sizeX` / `sizeZ` | размер острова в клетках, где бы ни был игрок (`api.world.sizeX` — размер мира, в котором он сейчас: в комнате это сама комната). Середина острова — половина этого размера |
| `api.placement.land` | сколько на острове клеток, где можно стоять: от этого числа считают, сколько чего рассыпать |
| `api.placement.fits(x, z, spec?)` / `find(near, spec?, from?, to?)` / `relax(attempt)` / `clear(site, spec)` / `mark(component, as)` | можно ли поставить сюда (высота или `null`) / ближайшее место / свой способ искать / убрать сорняки с участка / кем считать сущности. См. «Где можно ставить» |
| `api.placement.keep(id, cells \| null)` | сюда игра не ставит здания, пока есть место в другом (`cells(x, z)` — да или нет; `null` — больше не беречь); игрок строит где угодно. Так берегут поляну старого дерева |
| `api.interiors.define(id, { name, icon, size?, echo?, open?, backdrop?, zoom? })` / `area(id)` / `bounds(id)` / `outdoors` / `enter(id, actor, at)` / `exit(actor)` / `current` / `changing` / `roomAt(x, z)` / `back` (где игрок стоял на острове до входа, иначе null) | помещения — отдельные миры, загружаются при входе: шторка с названием и значком закрывает экран, мир комнаты создаётся пустым (постройте её в `area(id)` на `interior:changed`), игрок переносится, шторка открывается, когда сетка готова; на выходе — обратно к двери, лицом от неё. `size` — комната больше обычной (до 48 × 48), `echo` (0…1) — насколько в ней звенят шаги и звуки (по умолчанию `engine → interior.echo`). `open: true` — место под открытым небом (островок экспедиции): там день, погода, следы и звуки улицы; `api.interiors.outdoors` — игрок под небом (на острове или в таком месте), им пользуются погода, ночь, звуки, сезоны и следы. `bounds(id)` — весь мир места с полями вокруг (открытое место заливает его морем). Комнаты лежат далеко от острова (свои координаты), поэтому всё поставленное в комнате просто стоит там; `api.world` внутри — мир комнаты, рисуется только она; остров не меняется и ждёт |
| `decor:pieces.place(piece, variant, x, z, rot, pattern?, floorY?)` | поставить вещь по правилам её слоя (ковёр под мебель, чайник на стол, картину на стену) — для обстановки комнат |
| `api.systems.add({ …, outdoors: true })` | система острова: пока игрок в помещении, она стоит (жители, насекомые, рыба, рост) |
| `api.render.material(id, size?)` | процедурный материал как готовая текстура (sRGB, повтор, мипмапы) — для своих поверхностей; общая, не удаляйте |
| сервис `rooms:kit` → `build({ box, floorY, height, doors, windows, look, floorAt?, flights?, wells?, foundation?, lamps?, underground?, night?, mood?, dressing?, tent? })` | вид помещения поверх невидимых блоков: обои, панели, плинтусы и карнизы, пол из материалов с тенью у стен, окна с небом часа (звёзды ночью, капли в дождь), шторы (`setCurtains`), свет из окон и пыль в лучах, бра (`setLights`), дверь с наличником и коврик; ближние к камере стены низкие. `flights` — лестница вдоль стены (срезается вместе с ней), `wells` — проём в полу со ступенями вниз, `foundation` — на чём стоит пол, `lamps` — бра без окон, `underground` — свет не зависит от часа (`plugins/rooms/stairs.ts`) |
| реестр `daily:sections` | строка в сводке дня: `{ id, order, line(api) → { icon, text, today? } \| null }`; `today: true` — новость дня или то, что ждёт игрока (письмо, созревшая грядка): рассказчица говорит не больше восьми строк, и такие идут раньше того, что верно каждый день |
| сервис `economy:wallet` | колокольчики: `bells` (сигнал), `add(n)`, `spend(n)` |
| сервис `economy:market` | цены дня: `demand(category)`, `sellPrice(item)`; категории — реестр `economy:market` (тег, размах колебаний) |
| `ui.Dialogue` / `ui.Choices` / `voiceBlip(api, pitch)` | персонаж говорит: текст печатается, «голос», варианты ответа — `[слова, что сделать, картинка?]` (`even` — ни один ответ не выделен: для выбора, где подсказывать нельзя). `speaker="Мира, смотрительница"` — после запятой тише; `about` — что стоит рядом с именем (`<ui.Hearts value={3} />`); `next` вместо ответов — знак «Дальше»; `ui.Under` — вещи и бумаги под словами, с прокруткой |
| `api.render.views.setModel(entity, model)` | выдать или сменить модель сущности (не присваивайте `e.model` новой сущности напрямую — её не нарисуют) |
| `api.render.models.rig(id)` / `api.render.shake(amplitude, seconds)` | риг как объект three.js (части — дочерние группы по имени, их можно вращать) / лёгкая тряска камеры |
| `api.render.models.character(id, { palette?, clothing? })` | персонаж (модель со `skinned`) как объект three.js, пустой, пока не загрузился его файл; движения — `skinned(obj)`. Стоит в комнате — `views.place` (пример — `src/shared/keeper.ts`), иначе каждый кадр `update(dt)`, в конце `dispose()` |
| `api.render.models.skinned(view)` | анимации скиннед-персонажа (`shape: 'skinned'` у модели): `gait(speed)` — стойка / ходьба / бег по скорости, `loop(name, rate?)`, `once(name)` — роль из `skinned.clips`, имя клипа или движение из `skinned.moves`, `glad(доля)` — обрадовать (хвост виляет, сходит само), `seconds(name)` — длительность, `hit(name)` — миг срабатывания, `has`, `names`; null для других видов |
| `api.onDispose(fn)` | своя очистка |

**Всё, что зарегистрировано через `api`, удаляется автоматически**, когда плагин выгружается или перезагружается. Поэтому при сохранении файла плагин перезапускается вместе с зависимыми от него, а мир продолжает работать.

## Контент без кода

`content/<pack>/<registry>.json5` — имя файла выбирает реестр: `blocks.json5` → `blocks`, `garden.seeds.json5` → `garden:seeds`.

```json5
{
  entries: [{ id: 'garden:rose', tags: ['core:flowers'], components: { … } }],
  tags: { 'core:fruits': ['garden:mango'] },   // добавить чужие id в теги
}
```

## Генерация мира

Остров строится шагами из реестра `worldgen` по возрастанию `order`:

| order | шаг (плагин `terrain`) | что делает |
|---|---|---|
| 50 | `terrain:plan` | остров на бумаге: силуэт, холмы, вода, достопримечательности, зоны → `ctx.data.plan` (`IslandPlan`) |
| 100 | `terrain:shape` | суша плана на двух уровнях — земля (вровень с морем) и `world.tier` выше, дно моря с отмелью → `ctx.heightMap` |
| 200 | `terrain:rivers` | реки к морю с водопадами → `ctx.waterMap` |
| 210 | `terrain:ponds` | озеро и пруды |
| 250 | `terrain:paths` | мосты через реки и проливы, пока вся земля нижнего уровня не проходима и обход не длиннее `paths.detour`; мостик и на островок озера |
| 300 | `terrain:surface` | верхний блок колонны: пляжи примерно на половине берега, скалы, почва зон, дно → `ctx.surface` |
| 400 | `terrain:voxels` | запись колонн и воды в воксели |
| 500+ | (свободно) | декор: деревья, камни, постройки — работают с вокселями |

Мир один и конечный: 160×160 (10×10 чанков, `config/world.json5`; старые острова остаются 128×128). Остров каждый раз другой по форме, но занимает одну и ту же долю мира (`terrain → island.size`) и никогда не касается края. Море за краем мира — только фон (`terrain → seaBackdrop`). Команда `island` показывает форму, мосты, достопримечательности и зоны. Острова многих зёрен рядом, картами: `node tools/islands.mjs --seeds 1-24 [--zones]`.

Свой шаг между существующими: `order: 350`. Заменить шаг: `api.registry('worldgen').modify('terrain:ponds', s => ({ ...s, run: myPonds }))`. Выключить: `modify(id, s => ({ ...s, enabled: false }))`.
`ctx.rng('salt')` и `ctx.noise('salt')` детерминированы по сиду и имени — новый шаг не меняет результат остальных.

Примеры: `terrain` (остров и море), `flora` (шаг `order: 500`, инстансы травы и цветов, реакция на `world:blockChanged`).

### Где можно ставить

`api.placement` — всегда остров, `api.world` — мир, где сейчас игрок. День начинается и сохранение открывается и тогда, когда игрок в комнате, поэтому на `time:day`, `session:started` и по таймеру середину и размер острова берут у `api.placement.sizeX / sizeZ`, а высоту — из ответа `find` и `fits`. Кто читает или меняет сами блоки острова (`api.world.getBlock`, `surfaceY`, `setBlock`), ждёт, пока `api.interiors.current` станет `null`: откладывает дело до `interior:changed` с `id: null`. Сколько чего-то рассыпать по острову — от `api.placement.land` (клеток, где можно стоять), а не числом на остров: `@shared/onLand`. Половину `api.world.sizeX` в плагинах не пропускает `tests/architecture/island-size.test.ts`.

Всё, что игра ставит на остров сама (здания, деревья, камни, находки, жителей), спрашивает место у `api.placement`:

1. **Дома не слипаются.** Между домом (участок больше одной клетки) и любым другим зданием — не меньше `engineConfig.placement.gap` свободных клеток (2). Это правило не отпускается никогда. Одно послабление — здание, которое растёт на своём месте на старом сейве: одноклеточное здание (доска, ящик для продажи) может оказаться у его стены ближе `gap`, лишь бы не в ряду перед фасадом; от других домов отступ прежний.
2. **Кольцо.** Вокруг здания — `clearance` свободных ровных клеток; в чужое кольцо тоже ничего не ставится. Здание — всё крупнее одной клетки, либо `building: true`.
3. **Ничего внутри другого**, в том числе внутри игрока и жителей.
4. **Не у края.** В `edge` клетках от обрыва или воды пусто.

```ts
const spec = { w: 3, d: 3, front: 1, ground: ['core:grass'] } // front — свободные ряды перед входом
const site = api.placement.find({ x, z }, spec) // { x, y, z } — левая задняя клетка
if (site) {
  api.placement.clear(site, spec)
  // …api.entities.spawn(…)
}
```

Если места нет, правила отпускаются по порядку `engineConfig.placement.relax`: сначала край, потом кольцо. Вода, неровная земля под вещью и место внутри другой вещи — никогда. Искать по-своему (список мыслимых мест, случайные точки) — `relax(fits => …)`: верните `null`, и его спросят снова с правилами помягче. Искать надо детерминированно, от зерна мира.

Здание, участок которого вырос после сохранения острова, растёт через `api.placement.grow(building, { w, d, h }, spec)` на `session:started`: фасад остаётся на месте, если земля под новым участком свободна (сорняки убираются; вещи игрока и деревья — нет), иначе здание встаёт на свободное место в пределах `engineConfig.placement.growReach` клеток, а если такого нет — где угодно на острове. Кто стоял на новом участке, оказывается перед дверью. Ответ — `'same' | 'grown' | 'moved' | 'stuck'`; при `'stuck'` здание остаётся на прежнем участке — модель под новый размер рисуйте уменьшенной (`drawOnPlot` из `@shared/smallPlot`). Вывеску с названием над дверью вешает `hangSigns` из `@shared/signboard`: место — в конфиге плагина (`signboard`), это только картинка — в сейв не попадает и никому не мешает.

Исключения: `shore: true` — вещь с берега, вода рядом ей не край (ракушки); `anywhere: true` — без края и колец (люди); `apart` — дальше от зданий, чем кольцо; `level` — только на этой высоте; `stood` — дом уже стоял здесь на меньшем участке (так растит `grow`). `mark('weed', 'wild')` — вещь никому не мешает, здание её сменит; `'body'` — тот, кто ходит; `'building'` — одноклеточное здание.

Правила — для новых вещей: стоящее на старых островах не двигается. Поставленное игроком руками не обязано держать кольцо и край, но внутрь чего-то не встанет. Застрявшего игрока плагин `player` переносит на ближайшую свободную клетку (`rescueEvery`).

## Блоки и текстуры

```json5
// content/my_pack/blocks.json5
[{ id: 'my_pack:brick', color: '#b5543c', textures: { all: 'my_pack:brick' } }]
// content/my_pack/textures.json5
[{ id: 'my_pack:brick', pattern: 'planks', colors: ['#b5543c'], params: { boards: 4 } }]
```

Положите `content/my_pack/textures/brick.png` (16×16), и картинка заменит процедурную текстуру `my_pack:brick`.
`transparent: true` — блок рисуется в прозрачном проходе (вода, стекло); `liquid: true` — поверхность чуть ниже края блока и текстура течёт; `tint: true` — верх блока получает мягкие солнечные и тенистые пятна (настройка `engine → render.tint`); `solid: false` — сквозь него можно пройти.
Мягкие паттерны: `soft`, `grass_top`, `grass_side` (волнистая кромка), `strata` (слои скалы), `water`.

**Материалы вблизи.** У текстуры может быть `material` — процедурный материал из `materials.json5`; издалека остаётся пиксельный паттерн, а когда камера приближается (от `materialFrom` текселей на блок, по умолчанию 32), блок плавно получает настоящую поверхность:

```json5
// content/my_pack/materials.json5
[{ id: 'my_pack:brick', shading: 1, occlusion: 0.5, layers: [
  { kind: 'boards', colors: ['#8e3f2c', '#b5543c', '#c96a4e'], params: { rows: 6, lengths: 3, gap: 0.06 }, relief: 0.8 },
  { kind: 'grain', colors: ['#7a3424', '#e4a08a'], scale: 128, blend: 'overlay', opacity: 0.35 },
  { kind: 'noise', colors: ['#9fbf7a'], scale: 2, opacity: 0.6, mask: { scale: 3, threshold: 0.65, softness: 0.05 } },  // мох пятнами
] }]
// textures.json5: { id: 'my_pack:brick', pattern: 'planks', colors: ['#b5543c'], material: 'my_pack:brick' }
```

**Пятна на острове.** У текстуры с `material` могут быть `variants: [{ material, tint, share }]` — другие материалы мягкими пятнами по земле (клевер, луг, сухая трава): `tint` окрашивает пятно (умножением), `share` — доля земли под ним. Размер пятен и сила оттенка — `engine → render.terrain.varietyScale / varietyTint`.

Слой — узор (`fill noise ridged cells cracks strata wood boards grain fibers knit pebbles twill weave`, мотивы `stripes dots stars hearts flowers checker waves marble terrazzo scales herringbone zigzag`) через цветовую рампу `colors`, наложенный режимом `blend` (`normal multiply screen overlay soft add darken lighten`) с `opacity` и маской; `scale` — сколько деталей на тайл (целые — без швов), `octaves`, `roughness`, `warp`, `contrast`, `relief` (рельеф для запечённого света). Настройки детализации — `engine → render.detail`.

**Невидимые блоки.** `invisible: true` у блока — его не рисуют, но по нему ходят и в него упираются (если `solid`). Так устроены стены и полы помещений: их рисует набор `rooms`, а блоки дают столкновения и звук шагов.

**Поверхность у каждой модели.** Модель без своей ткани получает материал по цвету вокселей (светлое — штукатурка, серое — камень, коричневое — дерево, зелёное — листва, остальное — крашеная поверхность), сдвинутый на каждый экземпляр, чтобы соседние предметы не были одинаковыми.

**Узор поверх.** `ModelSpec.pattern: { material, color, tile }` накладывает маску материала-мотива цветом `color` поверх обычной текстуры (`tile` — повторов на модель). Так сделаны редкие предметы `decor`: узоры — данные (`content/<pack>/decor.patterns.json5`: `id`, `name`, `material`, `colors`, `weight`), каждый новый предмет мебели с шансом `decor.rareChance` выпадает узорным (`decor:<piece>_<variant>_rare_<pattern>`, тег `#decor:rare`, цена ×`rarePrice`). «Новый предмет» — хук `items:fresh` (`add(..., { fresh: true })` в магазине, крафте, подарках, событиях, заданиях): тапните его, чтобы подменить id того, что получил игрок.

## Предметы и взаимодействия

Предмет — это данные (`content/<pack>/items.json5`): `name`, `stack`, `model`, `tags`. Что он *делает*, задают взаимодействия — ячейки матрицы «инструмент × цель → действие»:

```ts
api.registry('interactions').register({
  id: 'garden:water_flower',
  tool: '#core:watering_cans',   // id, #тег, null = пустые руки, не указан = что угодно
  entity: 'flower',              // или block: '#core:diggable'
  priority: 10,                  // побеждает самое высокое
  label: 'Полить',               // текст подсказки (может быть функцией от контекста)
  when: (ctx) => !ctx.target!.flower!.watered,
  run: (ctx) => { ctx.target!.flower!.watered = true },   // false = ничего не произошло
})
```

У взаимодействия могут быть эффекты прямо в данных: `sound: 'core:dig'`, `particles: 'core:clods'`, `particleColor: 'block'` (частицы цвета блока).

Препятствия без блоков: хук `movement:blocked` (`(blocked, { x, y, z }) => boolean`) — так ямки от большой лопаты нужно обходить; `movement:round` отвечает радиусом круглого препятствия в клетке (яма, ствол): его обходят сбоку, а не по углам клетки, `movement:link` разрешает шаг через слишком высокий уступ (лестница). Что значит точка земли под курсором, решает хук `world:pick` (`(hit, { passed }) => hit`; `passed` — пустые клетки, через которые луч прошёл перед встречей с блоком, от первой к последней): так щелчок в яму попадает в неё, а не в стенку за ней.
Иконки предметов рисуются из модели: изометрией или плоским диагональным спрайтом (для высоких тонких вещей вроде инструментов; задаётся `icon.style`).

Как предмет держится в руке и лежит на земле — тоже данные: `held: { grip: [x, y, z], tilt, scale }` (воксель модели в кулаке и наклон вперёд/назад), `ground: { lie: true }` (лечь; по умолчанию ложатся высокие тонкие предметы). Без `grip` вещь лежит на открытой ладони, а с `hang: true` висит в кулаке ручкой вверх (лейка, фонарь).

Карманы — сервис плагина `items`: `api.services.get('items:inventory')` → `add`, `give`, `remove`, `count`, `held`, `equip`, `drop`, `split` (часть стопки в другую ячейку), `sort` (навести порядок: по тегам `config.sortTags`), `spawnDrop`. `add` возвращает, сколько не поместилось, — это нужно проверить; то, что нельзя потерять, отдавайте через `give`: остаток ляжет рядом с героем. Движение: `toss(drop, from, { arc?, seconds?, delay?, size?, land? })` — вещь уже лежит на месте, а её картинка прилетает из точки `from` и приземляется; `lift(actor, id, from, finish?)` — сорванное или снятое с места (цветок, мебель) улетает в руки. Добавьте `items` в `dependsOn`.

## Сохранения

Движок сам сохраняет воксели и все сущности (их компоненты, кроме служебных вроде `view`). Плагину нужно сохранять только то, что живёт в его памяти:

```ts
api.save.register({
  version: 2,
  save: () => [...holes],                        // обычные данные (структурно клонируемые)
  load: (data) => { holes = new Map(data) },     // вызывается до start()
  migrations: { 1: upgradeV1 },                  // шаг с версии 1 на 2; у версии 3 появится ещё `2: …`
  schema: HolesSchema,                           // необязательно: проверить то, что загружается
})
```

Плагин может перезагрузиться посреди игры (правка кода в dev или контента в редакторе): его сейверы отдают и получают данные, но `session:started` и `world:generated` не приходят. Внешний вид сущностей обновляйте на `plugin:loaded` со своим id. Если сейвер не смог прочитать или записать данные, движок сохраняет прежние.

Вместе с плагином перезагружаются те, кто без него не может (`dependsOn`), и те, кто на нём построен: взял его сервис или прочитал его реестр во время своей загрузки (`setup`, `start`). Плагин, который только назвал другого в `optionalDependsOn` и спрашивает его сервис по ходу игры (`api.services.find(…)` в системе или обработчике), остаётся как есть — поэтому сервис необязательного плагина не сохраняйте в переменную при загрузке. Реестр плагина переживает его перезагрузку: то, что в него добавили другие, остаётся. Добавить в реестр плагина, который загрузится позже, тоже можно — запись дождётся его и будет проверена его схемой.

В `start()` проверяйте `api.save.loaded`: если сессия загружена из сейва, сущности уже на месте и создавать их заново не нужно. Например, игрок и ракушки появляются только в новой игре.

## Звуки и частицы

Звуки синтезируются в браузере из слоёв, файлы не нужны (`content/core/sounds.json5`):

```json5
{ id: 'my:boop', bus: 'sfx', pitchJitter: 0.1, layers: [
  { wave: 'sine', freq: 600, freqEnd: 900, duration: 0.08, gain: 0.2 },
  { wave: 'noise', duration: 0.05, gain: 0.1, filter: { type: 'lowpass', freq: 1200 } },
] }
```

Шаги берутся из блока под ногами (`sounds: { step }` в `blocks.json5`). Громкость каналов sfx, ui и ambient задаётся в `config · engine → audio`. Частицы (`particles.json5`) — это маленькие кубики: `count`, `colors`, `size`, `speed`, `spread`, `gravity` (отрицательная — всплывают), `life`, `glow`.

## Внешность, звуковой фон

- **Внешность героя** — записи реестра `wardrobe:options` (`content/wardrobe/wardrobe.options.json5`, вещи мастерских — `content/workshops`): `kind: 'look'` — готовое тело (`skin`; причёска и покрой у каждого свои), `kind: 'color'` — краска канала (`h s e t u p o a`; `a` красит и надетые вещи), `kind: 'thing'` — вещь в слот (`slot`, `model` из `content/worn`; без `model` — «ничего»). Окно само предлагает только те каналы и слоты, которые есть у тела (`surfaces[].dye`, `attachment` его модели). В `model` героя: `skin`, `palette`, `clothing` (ткань по букве канала или по слоту), `wear`.
- **Музыка** — плагин `ambience`: аккорды, бас и мелодия по пентатонике, днём мажор, ночью тише и в миноре; после ~4 минут музыки пауза. Своя мелодия плагина просит тишины: `ambience:music`.hush() возвращает функцию, которая отдаёт музыку обратно. Громкость: Esc → Настройки → «Музыка» и «Природа».

## Первый день: ателье, сценки, знакомство

- **Сценки** (`scenes`) — сценарии в реестре `scenes:scripts` (`content/<пакет>/scenes.scripts.json5`): `{ id, cast: { kapa: { name, title, voice, speed } }, steps }`. Шаг делает одно: `say` + `text` (реплика; `touch` / `pad` — другой текст на этих устройствах; `ask` — ответы с `goto`; `wide` — сказать поверх общего вида, без крупного плана двоих), `task` (задание «сделай сам» с карточкой: `text`, `keys`, `who`), `walk` + `to`, `face` + `at`, `emote` + `id`, `act` + `anim`, `wait`, `run` (действие плагина, сценка ждёт его), `label` / `goto`; `devices` — только на этих устройствах. В тексте: `{player}`, `{island}`, `{key:<действие>}` (клавиша, как у игрока сейчас), в начале — тег лица `[joy]`. Сервис `scenes:play`: `play(id, { actors, spots, actions, tasks, vars, skippable, interrupt })` → `{ skipped, how }` (`how`: `played`, `skipped`, `interrupted` — прервала другая сценка, `failed` — сыграть не вышло), `tell(новость)`, `current`, `skip()`. Сценка играет одна: следующая ждёт, пока закончится та, что идёт, и никто никого не обрывает; `interrupt: true` — пропустить идущую (для того, что игрок попросил сам). Если посреди сценки загрузили другой остров, `play` не завершается никогда: ждущий её код не продолжится на чужом острове. Поэтому награду выдают вместе с отметкой о ней, а не после сценки. Пропуск не ждёт долгого `run`, но и не останавливает его: прибирает за собой тот, кто играл сценку. Общие задания — реестр `scenes:tasks` (`scenes:walk`, `near`, `run`, `sneak`, `turn`, `zoom`). Команда `scene <id> | skip | list`. Роль, которую играет кто придётся (сосед), получает своё имя и голос через `cast` в `play`.
- **Новости одним рассказом** (`scenes`) — о том, что случилось на острове, рассказывают не `play`, а `scenes:play.tell({ topic, order, teller, as, script, key, facts: { what, done, place }, vars, stage })`. Рассказ ждёт, пока игрок `gatherFor` секунд свободен на улице, и собирает всё, что накопилось: у каждого рассказчика это одно выступление `scenes:told` — один приход, одна кнопка «Пропустить», одно прощание; камера перелетает от одного `place` к другому (`cutscene:talk.show`). Одна новость играет своей сценкой, как есть. Порядок тем — `topics` в конфиге; та же новость (`key`), рассказанная снова до своей очереди, заменяет прежнюю. Слова между новостями — реестр `scenes:links` (`<пакет>:<рассказчик>`, у кого своих нет — `scenes:anyone`; `content/scenes/scenes.links.json5`), по нескольку вариантов на день. Шаг сценария может сказать о себе `role: 'greeting' | 'farewell'` (в общем рассказе звучит один раз, в начале или в конце) и `extra: true` (опускается, когда новостей `brief` и больше). Больше `most` новостей не рассказывают, остальные называют одной строкой; их `run` всё равно выполняются. Сценарий с вопросом, заданием или прогулкой не вплетается: он играет сам, сразу после общего рассказа: вместо прощания рассказчик говорит `stays` из своих связок. Другой рассказчик приходит через `between` секунд. Очередь не сохраняется: нерассказанное помнит тот, кто рассказывает (`@shared/savedNews`), а награда выдаётся до рассказа. Склейка (`weave.ts`) и очередь (`director.ts`) — чистые модули с тестами.
- **Управление игроком из сценария** — забрать управление — `api.control.hold(повод, { controls })`, с `freeze` игрок не ходит и не падает — его везут (лодка); сервис `player:control` ведёт его: `walkTo(x, z, { gait })`, `walking`, `stop()`.
- **Ателье** (`wardrobe`) — студия-комната `wardrobe:studio` и сервис `wardrobe:atelier.create()`. Страницы: «Облик» (пять тел с картинками; «Снять всё, вернуть свои цвета»), «Лицо» (волосы, кожа, глаза), «Одежда» (цвет, плетение, отделка, узоры, в том числе свои), «Вещи», «Образы» (восемь сохранённых с картинкой и именем; код образа `LOOK1-…`, чтобы послать другу: в нём только облик, испорченный ничего не меняет, лишнее для этой игры пропускается), «Примерка» (настроение, шаг на месте, взмах рукой, в студии — день и вечер). Первый цвет в ряду — собственный; «плюс» перед ним — свой цвет тремя ползунками, последние запоминаются. Под окном — «Отменить» и «Вернуть» (сохранённых образов это тоже касается) и «Случайно»; замок у страницы оставляет её как есть. Раскладка окна — данные в `wardrobe/pages.ts`: новый выбор — это раздел там, а для нового вида раздела (`kind`) — компонент в `wardrobe/pages/`. Образы и свои цвета хранит плагин (`closet.ts`); что добавилось к образу, повышает версию и сейва, и кода (`outfit.ts`, `code.ts`). Герой, собранный по частям в старом сохранении, получает ближайшее тело (`engine/save/heroBody.ts`). `model.face` (`eyeColor`, `eyeGap`, `eyeY`, `eyeSize`, `lids`, `blush`, `brows`, `mouth`, `mouthY`, `mouthWide`, `mouthColor`) осталось только рисованным лицам рига. Событие `wardrobe:created`.
- **Настилы** (`decking`) — блоки с полем `decking: { boards: 3 }` (деревянные дорожки, береговой настил) рисуются досками на лагах: доски лежат поперёк хода, длиной в 1–3 клетки, стыки вразбежку над балкой. Раскладку считает `@shared/decking`, треугольники — `@shared/deckingMesh`; остров разбит на куски по 16 клеток, и снятая доска пересобирает только ближние. Земля под досками идёт дальше сама (мешер такие блоки не замечает). Краску клетки спрашивают у того, кто её знает: сервис `decking:boards` → `dyes(fn)`, `dyed()`; свои доски той же работы — `build({ at, x0, z0, x1, z1, wood, top })`. Зимой доски выметены: снег только в щелях и по краю. Настройки — толщина, щели, тон, гвозди, тень — в F2.
- **Пирсы** (`piers`) — доски кладёт `decking`, сваи и столбы — модели (`content/piers/models.json5`), а не земля. Блок `piers:deck` только держит идущего и сам выглядит водой. Строить — сервис `piers:deck` → `lay(x, y, z)`; сваи, балки и причальные столбы ставятся сами (`layout.ts`; вода обтекает их по размерам самих моделей). Пирсы из досок в старых сохранениях заменяются при загрузке.
- **Знакомство** (`onboarding`) — этапы `create → arrive → shop → home → done` хранятся с островом; стартовый набор лежит у Тоши до сценки `onboarding:kit`. Пристань ищется чистой функцией (`landing.ts`), путь лодки и камера — `arrival.ts` (ключи кадра в конфиге `shot`). В лодке оба сидят (`characters:pose`); вёсла лежат в уключинах и идут за руками Оси, выход на пристань по шагам — `ashore.ts` (встать, пройти на нос, шагнуть на пирс; конфиг `boat`, `oars`, `ashore`). Пока знакомство идёт, утренняя карточка ждёт (хук `daily:wait`). Новый остров без вступления — `title.create({ …, intro: false })`. После лавки Капа ждёт снаружи и провожает до дома (`onboarding:home`): отстал — ждёт, за экраном на неё указывает стрелка. Команда `intro` · `intro skip` · `intro ride` · `intro shop` · `intro home`.
- **Герои истории** (`visitors`) — Капа, Ося и Мира на острове, пока нужны. Сервис `visitors:people`: `put`, `come` (подойти к игроку), `lead` (вести за собой), `release`, `dismiss`, `busy(id)` — нужен ли он сейчас кому-то (стоит по просьбе, идёт, играет сценка; кто просто уходит там, где игрока уже нет, — свободен), `look(id)` — как он выглядит (для портрета). Роли в сценках без исполнителя закрывает реестр `scenes:actors` (`role`, `come()`): кто говорит, тот сначала приходит. Игрок поворачивается к тому, кто подошёл; рассказав своё, гость стоит ещё `lingers` секунд и уходит сам, а исчезает уже за кадром.
- **Голоса** (`voices`) — настройка «Голоса: речь / звуки / выключены». `voiceBlip(api, pitch, i, text)` из SDK в `onBlip` любого `ui.Dialogue`; слоги (и форму рта для `faces`) считает чистый модуль `@shared/babble`, звук синтезируется.

## Время, погода, природа

- **Время** идёт по часам устройства: за ночь деревья отрастят фрукты. Для тестов: `time 6:00`, `time +2d`, `time mode scaled` (быстрые сутки).
- **Небо** — реестр `sky:showers` (`content/sky`): `{ from: [месяц, день], to, rate }` — ежегодные звездопады, `rate` звёзд в минуту; событие `sky:meteor`; команда `sky`.
- **Свет сезонов** — `seasons:looks` (`content/seasons`): `{ season, sun, ambient, sunTint, skyTint, airTint, amount }`.
- **Голоса природы** — `ambience:calls`: `{ kind: birds | crickets, sounds, every: [от, до] сек, hours, seasons: { spring: 1, … }, volume, near, dry }`.
- **Погода** — реестр `weather:types`: `clouds` (0…1, тени облаков), `cover` (0…1, сколько неба закрыто облаками; без него — как `clouds`: в дождь теней нет, а небо закрыто), `codes` (коды WMO для настоящей погоды), веса по сезонам и часам для своей (`weights`, `hours`), свет, осадки с `intensity`, `mist`, `lightning`, `wind`, `frost` (иней на земле и траве). Настоящую погоду берёт `plugins/weather/live.ts` (место по IP, округлённое до `real.placeStep`, хранится только в браузере), числа и адреса — в конфиге `weather.real`. `weather` показывает день по часам, `weather rain` фиксирует погоду, `weather auto` возвращает прогноз. Сервис `weather:forecast`: `current()`, `rainedOn(day)`, `live()`, `temperature()`, `wind()`, `ground()`. Последнее — что погода оставила на земле (`wet`, `snow`, `frost`): чистый `plugins/weather/ground.ts` считает это из последних часов (`weather.ground`), поэтому в сейве ничего нет, а загрузка и возврат на ту же дату дают ту же землю.
- **Настройки плагина** — реестр `options`: `{ id, label, choices, default, hint }`, значение — `api.options.get(id)`; показываются в «Настройки → Остров» и хранятся на устройстве, не в сейве.
- **Деревья** — реестр `nature:trees` (фрукт, модель фрукта на ветках, саженец, цвета кроны по сезонам). `away: true` — само растёт только на островках экспедиций; `stick: { chance }` — может уронить палку, если потрясти (раз в день). Логика роста — чистая функция `plugins/nature/growth.ts`: число фруктов считается от даты (`fruitDay` — день следующего фрукта), по одному за `fruitDays` дней до `fruitMax`; плод летит на землю через `items:inventory`.`toss` (чистый путь — `@shared/toss`), крона качается по `nature/sway.ts`, срубленное дерево падает в `nature/motion.ts`. Сервис `nature:trees`: `fruitOf(kind)` — предмет-фрукт, `grow(kind, { x, y, z }, { native })` — поставить взрослое дерево (`native` — рубится на древесину, но не валится). Утро, наступившее вне острова, выдаётся при возвращении (`morningDue` в сейве). Команда `trees`. `places: { wood: 4, meadow: 2, old_tree: 1 }` — насколько охотно порода растёт в каждой зоне нового острова (`green`, `meadow`, `wood`, `wetland`, `heights`, `dunes`; сад — из своего фрукта острова) и какое дерево стоит у достопримечательности (`old_tree`, `lake`, `fork`, `stacks`); без поля порода сама не растёт. `aged: { name, look }` — как зовут и выглядит вековое дерево этой породы.
- **Цветы** — реестр `garden:species` (цвета, базовые цвета, правила скрещивания). Предметы «вид × цвет» и семена создаются из этих данных. Команда `flowers`.

## Коллекции: рыбы, насекомые, окаменелости

- **Виды** — реестр `collection:species` (`content/collection/collection.species.json5`): `kind` (fish · bug · fossil), `place` (fish: river · pond · sea; bugs: flowers · trees · air · ground · rocks · water · beach), `months` (1–12, северное полушарие), `hours` ([с, до), через полночь), `weather` (any · rain · dry) — эти три только у насекомых: рыба клюёт круглый год, частоту задаёт редкость, `rarity` 1–5, `size` (тень рыбы), `price`. Для каждого вида создаётся предмет с тем же id и тегом `#collection:fish` / `#collection:bugs` / `#collection:fossils`. Места обитания — тоже теги: `#collection:fish_sea`, `#collection:bugs_air` и т. д. `zones: ['heights']` — у насекомых: где на новом острове вид встречается чаще (`collection.zoneLiking`).
- **Сервис `collection:catalog`**: `available(kind, place)` — кто водится сейчас, `pick(kind, place)` — взвешенный выбор, `celebrate(actor, id)` — отдать улов (карманы, энциклопедия, сообщение, мелодия, искры). Новая механика ловли — это плагин, который решает, *где и как* ловить, и вызывает `celebrate`. `since(id)` — день первой находки. Свои места ловли называют в реестре `collection:places` (`{ id, name }`) — так их пишет энциклопедия.
- **Сервис `terrain:water`**: `kindAt(x, z)` → `'sea' | 'river' | 'pond' | null`.
- **Сервис `terrain:zones`**: `zoneAt(x, z)` → `'green' | 'meadow' | 'wood' | 'orchard' | 'wetland' | 'heights' | 'dunes' | null` (море, скалы в нём, остров старше 0.94); `landmarks()` → `{ kind, x, z, r }[]`, главная первой. Во время генерации то же лежит в `ctx.data.plan`.
- **Модели** видов (референсы — `docs/24-species-references.md`) генерирует `python3 tools/models/collection.py` (рыб — `fish.py` и `fish_sea.py`: профиль вида, плавники, рисунок; насекомых — `insects.py`: форма на костях и риг с крыльями), здание музея и мебель зала — `tools/models/museum.py`. У вида можно задать `glow` (свечение ночью) и `flap` (`flutter` / `buzz`).
- **Смотрительница** — реплики в `content/museum/museum.dialogue.json5` (темы `museum:greet`, `museum:thanks`…, подстановки `{name}`, `{description}`, `{count}`, `{total}`). Пока Миры нет за столом, вместо темы берётся та же с `away_` (`museum:away_thanks`), а первая — `museum:away`: это написано, а не сказано; скорость текста и высота «голоса» — в настройках плагина.
- **Залы музея** — реестр `museum:layouts` (`content/museum/museum.layouts.json5`): холл с Мирой и пять залов, план каждого символами (комната такого размера, как план). `doors` — какие символы — двери и куда ведут, `cases` — символы, в которых живут: `{ holds: 'fish', places?: ['sea'], stand }`, `behind` — символы задней стенки. Соседние клетки одного символа — одна витрина. Место каждый вид получает сам: по роду и среде (`places.ts`), по порядку видов, по кругу; больше видов, чем клеток, — в клетке несколько, осмотр перебирает их по очереди. Кого ещё нет — стоит тенью. Мира за столом — та же, что приходит в сценки (`@shared/seatedKeeper`, как Капа в администрации): нужна в другом месте — стул пуст, на стойке карточка (`props.away`), а стол принимает находки и без неё. Что лежит на стойке — `props.desk`. Щелчок по самой Мире — то же, что по стойке (`overDesk`; так же у Капы). Настройки — `museum.hall.curator` (F2).
- **Витрины** — реестр `museum:stands` (`museum.stands.json5`): цоколь, стекло, вода, грунт, полки, вещи внутри и насесты (`perches`). Рисуются одним-двумя вызовами на зал: `cases.ts` (формы — `forms.ts`), рыбы — все одной сеткой из лёгких копий (`shoal.ts`; путь — `swim.ts`: овал, который не касается стекла; кто где плывёт — `lanes.ts`: вода аквариума поделена на непересекающиеся комнаты, в каждой один овал, и рыбы идут по нему друг за другом, так что никто ни сквозь кого не проходит; твёрдое — камни, коряги, кораллы — `snags.ts` режет на слои, и овалы идут над ним, вокруг или мимо; у мягких `things` (водоросли, кувшинки) в стенде стоит `soft: true`), насекомые — `render.models.together`, их поза — `@shared/insectSits`. Витрины у срезанной стены прячутся вместе с ней.
- **Экспозиции, исследования, подарки музея** — `museum:exhibits` (`hallId`, `slotIndex` — номер витрины, `speciesIds`: готова, когда подарены все), `museum:research` (цепочки: `steps`, `artifacts` с `model` и `lore`; артефакты встают на `A` по порядку цепочек), `museum:keepsakes` (`goal` — зал или цепочка, `item` — что дарят один раз). Шаги цепочек выводятся из того, что уже сделано на острове (`reconcileResearch`), поэтому новая цепочка засчитает и прошлые дары. Сервис `expeditions:progress` (`arrived()`, `notes()`, `finished()`) — где игрок был, что прочёл и что прошёл.
- Команды: `now fish river` (кто клюёт сейчас), `catch collection:carp` / `catch fish` / `catch all`, `fish`, `bugs`, `museum` (`museum place` — найти место заново).

## Магазин, крафт, поделки

- **Валюты**: свистульки 🪙 (Whistles — кошелёк `economy:wallet`, в коде и сейвах `bells`) и пабблы 💠 (Pubbles — за задания дня и достижения, в коде `points` плагина `quests`).

- **Поделки** — реестр `decor:pieces` (`content/decor/decor.pieces.json5`): модель, цена, `variants` (палитры — символ `p` перекрашивается), `blocker`, `glow` (ореол ночью; в комнатах ещё и пятно света на полу и ближних стенах — `lampPool`, `lampReach` в конфиге), `sound` (`{ id, every, jitter }` — звук раз в `every` с: часы тикают, костёр трещит). Каждый цвет — предмет `decor:<поделка>_<цвет>` с тегом `#decor:pieces`. Id самой поделки — тег всех её обычных цветов: `#decor:stool` — табурет любого цвета (с редким узором — нет). Сервис `decor:pieces`: `of(item)`, `itemId`, `freeCell`, `place`. `unique: true` — вещь не продаётся в лавке и не попадает в случайные награды (тег `#decor:unique`).
- **Рецепты** — реестр `crafting:recipes`: `piece` (поделка, цвет выбирают при крафте) или `item`, `ingredients` (`item` или `tag`), `learned: start | card`. Для `card` создаётся открытка `crafting:card_<имя>`. Верстак — поделка `decor:workbench`; на новом острове его даёт урок `crafting:lesson` (сцена в `content/crafting/scenes.scripts.json5`, рецепт урока — `lessonRecipe` в конфиге) после знакомства — один раз, `time.claim`. `learned: shared` — рецептом делятся (открытки нет, учит сервис `crafting:book.learn`).
- **Лавка** — реестр `shop:shelves`: полка берёт товары по тегу или списку, `exclude` — тег того, что не продаётся, `count` в день, `stock` на день, `markup`, `levels` — сколько показывать на каждом из 5 уровней лавки (0 — всё, −1 — ещё нет). Улучшения — `shop:levels` (`level`, `bells`, `items`), у Тоши «Расширить лавку». Каждую покупку Тоша сначала называет и спрашивает (`shop.ask`), первый вход за день начинается с новинок; внутри она ходит за игроком (`levels.ts`: `followSpot`). Реплики Тоши — `shop:dialogue`.
- **Товар на прилавке** — реестр `shop:display` (`content/shop/shop.display.json5`): первое по `order` правило, подходящее по тегу (или `flat`), решает, как показать вещь: `as: thing` (её модель, вписанная в `size`), `packets` (пакетики с картинкой того, что вырастет, — поле `pictures` у предмета), `roll` (обои с рулона), `board` (образец пола или дорожки; материал дорожки — `look` в `landscaping:paths`). `stand` — подставка. Цена — на грифельной табличке рядом.
- **Убранство лавки** — набор `shop:room` реестра `rooms:dressing` (`content/shop/rooms.dressing.json5`; поля — в [06-modding.md](06-modding.md)). На прилавках и острове стоит только товар. Планировка — чистый модуль `plugins/shop/layout.ts`; `tests/plugins/shop/shop.test.ts` следит, чтобы убранство не задевало товар и проход. Итоги — `docs/audits/19-shop-interior-slice.md`.
- **Зал администрации** (`administration:hall`) — дверь здания ведёт внутрь. План — `administration/layout.ts`, убранство — набор `administration:hall` (`content/administration/rooms.dressing.json5`): каждая ступень администрации добавляет вещи, при повышении прямо на глазах. Капа за столом — та же, что ходит по острову (`@shared/seatedKeeper`; пока пишет, перо у неё в лапе, иначе — в чернильнице): нужна сценке или уроку — кресло пустует, на столе «Скоро вернусь!», окно открывается и без неё. Карта на стене и макет на столе сделаны из настоящего острова (`island.ts`, `chart.ts`). Настройки — `administration.hall` (F2), команда `office in`.
- Модели: поделки — `python3 tools/models/outdoor.py` (уличное, ящик для продажи, сваи), `indoor.py` (мебель и вещи на стену), `tabletop.py` (ковры и мелочи), `cloth.py` (гамак и палатка для чтения); общие мелочи (подушки, пуговицы, гвозди) — `touches.py`. `tools/models/shop.py` — лавка, Тоша, открытка, краска, наживка; зовёт `market.py` (убранство лавки и подставки под товар).
- **Подвижные части** — `plugins/decor/moving.ts`: поле `moves` поделки (`{ lantern: { as: 'sway' } }`; `sway | fire | hour | minute`) поворачивает части модели `made`. Вещь с подвижной частью рисуется отдельно, поэтому качаются только `moving.most` ближних к камере; часы идут всегда. Крышка ящика для продажи (`economy/lid.ts`) открыта, пока открыто его окно.
- **Слои поделок**: `layer: floor | rug | top | wall`, у столов `surface` (высота столешницы), `indoor` — только дома. Правила — чистый модуль `plugins/decor/layers.ts`.
- **Дом** — реестры `house:levels` (модель, размер комнаты, `attic` — мансарда, `basement: { w, d, cost }` — подвал, который можно выкопать, кредит) и `house:finishes` (обои и полы → блоки). Комнаты лежат одна над другой: `house:attic`, `house:home`, `house:basement`, у каждой свои обои и пол. Подвал — отдельная постройка у почтового ящика: один кредит и одна стройка за раз, порядок с мансардой любой.
- **Лестницы дома** — раскладка в `plugins/house/room.ts` (`stairsUp`, `atticWell`, `basementWell`, `basementStairs`: клетки, клетка перед первой ступенью, направление, стена). Наверх — вдоль задней стены, в подвал — вдоль левой. Входят только спереди; дальше персонажа ведёт сам плагин по нарисованным ступеням, комната меняется на середине пути. Клик по лестнице — идти и подняться, кнопка действия — ещё и свет. Под лестницей и на двух клетках подхода мебель не ставится; вещи, оказавшиеся там (старый остров, расширение), при входе в комнату переезжают на ближайшее свободное место вместе с тем, что на них стоит. Вид — `stairStyle: closed | open`. Команды: `house up`, `house down`, `house basement`. Модели дома снаружи: `python3 tools/models/house.py`.
- **Дорожки** — реестр `landscaping:paths` (предмет → блок дорожки). Терраформинг — большая лопата (`landscaping:big_shovel`, у Тоши): копает ямки и клады, поднимает ровную клетку, срывает уступ и снимает дорожку; правила — `plugins/landscaping/terraform.ts`. Обычная лопата чистит снег (плагин `snow`), с голой дорожки снимает покрытие и отдаёт его, выкапывает кусты и цветы. Доски троп общих проектов снимает любая лопата (`plugins/projects/lift.ts`); скалу (блоки с тегом `#core:rock`) и полы построек не берёт ни одна. Правила лопаты доступны другому инструменту — сервис `landscaping:ground`: `job(ctx, 'hole' | 'raise' | 'lower')` — что будет сделано в клетке (`{ op, step }`) или почему нет, `work(ctx, mode)` — сделать, `reason(отказ)` — отказ словами.
- **Толкание** — плагин `push`: мебель с `push: true` в `content/decor` берётся кнопкой действия: пока её держат, вещь толкают от себя или тянут на себя, по полклетки (поза — `biped.grip`). Сервис `decor:pieces`: `pushable(x, z)` — что тут можно толкать, `shift(piece, x, z)` — передвинуть вместе с тем, что на нём стоит. Запретить — хук `decor:canPush`.
- **Возвышенности и лестницы** — ярус острова 2 блока (`world.tier`; у островов до формата сейва 3 — 1 блок), запрыгнуть нельзя. Постройки и люди ставятся только на связной суше (`mainland` в `siteRules.ts`). Лестницы — плагин `ladder`: переносная в руках и стационарная у уступа.
- **Минералы** — плагин `minerals`: редкая находка при ударе по камню (`nature:rock_hit`), раздел в энциклопедии и музее.
- **Обычные сетки** — `mesh: { file, node, size }` в модели (`MeshLibrary.ts`); наборы режет `tools/models/split_pack.py` по `packs.json`.
- **Растения луга** — списки `bushes.models`, `blooms.models`, `lily.models` в настройках `meadow`; `kinds` — сколько видов растёт на одном участке. В `packs.json` у вещи можно задать `weld` (склеить близкие вершины, если сетка не прореживается) и `bright` (сделать картинку светлее).
- **Покраска по зонам** — `mesh.paint: { pattern, glow?, light }`: у набора glTF в канале металла и шероховатости лежит маска зон (зелёный — `b`, синий — `c`, остальное — `a`), в `extras.mean` узла — средняя яркость зон. Палитра модели даёт цвет каждой зоне (`a`, `b`, `c`; `'own'` — как на картинке), свет и тень картинки остаются. `pattern` — зона редкого узора, `glow` — что светится вечером, `light` — насколько ярко (`engine/models/paintMaterial.ts`). Набор мебели собирает `tools/models/furniture.py` (запуск в Blender, исходники в репозиторий не кладём).
- **Отделки мебели** — реестр `decor:finishes` (`content/decor/decor.finishes.json5`): `kind` (`wood`, `cloth`, `metal`), `color`, `own`, `order`. Поделка с `parts: [{ zone, kind, label, main }]` получает вариант на каждое сочетание отделок, например `decor:bed_walnut_navy`; варианты с `choice` в самой поделке хранят свои id. Сочетания помечены `#decor:combo` (с узором — `#decor:combo_rare`): их делают на верстаке и продают на полке «На заказ», а в поделки дня, письма и подарки они не попадают. `decor:pieces.choices(piece, variant)` — что можно выбрать и каким вариантом вещь станет. Новая отделка — одна строка в файле и ключ `dc.<kind>.<имя>` в `src/plugins/decor/strings.ts`. `glow.shade: true` — свет лампы берёт цвет абажура.
- **Сундук** — поделка `decor:chest` (плагин `storage`): у каждого свои ячейки (компонент `storage`). Хук `decor:canTake` не даёт унести непустой. Хук `decor:fixed` — вещь принадлежит острову: её не предлагают забрать или повернуть, не толкают и не считают в рейтинге.
- Команды: `shop`, `market`, `bells 5000`, `recipes [all | lesson]`, `decor [all]`.

## Жители

- **Характеры** — `villagers:personalities`: `voice`, `speed`, `likes` / `dislikes` (теги), `gives` (теги того, что кладут в письма), `schedule` ([с, до, занятие]: sleep · home · wander · plaza · garden · shore · visit), `moods` (настроение → как часто), `wardrobe` (что надевают время от времени: шарфы из `villagers:outfits`). Занятия вне дома — реестр `villagers:activities` (из кода: `{ id, place(ctx) → { to, beside, face } | null, emote }`; `ctx` — `{ id, entity, home, door, near(x, z, r) }`): свои `plaza`, `visit`, `shore`, `own` расписание зовёт коротко, занятие мода — по id (`[9, 12, 'mymod:dance']`); `null` или неизвестное занятие — прогулка у дома. `sleep`, `home` и `garden` — собственные у жителей.
- **Жители** — `villagers:villagers`: имя, `she`, животное, характер, присказка, цвета дома, `favourite` / `hated` (`{ of: id или #тег, label }` — свой самый любимый подарок и то, что житель терпеть не может; проговариваются в болтовне). `bio` — предыстория (видна в журнале историй). `skin` — модель со скелетом, которой житель нарисован (обязательна); одна модель может быть у двоих: `colors` — краски по её каналам (`dye`), `scale` — рост рядом с её собственным, `face: { lashes }` — ресницы, `scarf` — канал шарфа, который у модели уже есть (в день с шарфом он красится). `wear` — свои вещи поверх модели в любом наряде: `{ hat: 'worn:chef_hat' }`, модель по слоту; цвет вещи — в `colors` буквой слота (слоты и буквы — `WEAR`, `07-graphics.md`), нет цвета — как в файле вещи. Вещь видна, только если у модели есть посадка на этот слот; платок и бант (`neck`) в день с шарфом не надевают. `fur` — цвет на фотографии, если краски `s` нет. `prop` — что у него в руке. Наряды (`villagers:outfits`) — то, что надевается поверх: `wrap` — модель шарфа, `colors` — её краски (`k`, `c`); `skins` у жителя — его модели для других нарядов (наряд → модель, с вещью наряда `prop` в руке). Наряд, который жителю не подходит или которого больше нет, ничего не меняет; `villagers outfit <id> own` возвращает к своему. Для шарфа достаточно `wrap` в наряде и посадки со `slot: 'wrap'` в `skinned.attachment` модели (на теле он — `model.wear.wrap`). Поле `bone` задаёт имя кости после импорта в Three.js, `at`, `scale` и `turn` — положение, масштаб и поворот (градусы) вещи в координатах модели до анимации; остальные слоты — в `07-graphics.md`.
- **Дружба** — очки → сердечки (0–5) → уровни (`levels` в конфиге: Незнакомец … Лучший друг). Подарок: свой любимый > любит характер > нравится (дорогое) > всё равно > не любит характер > свой нелюбимый (`giftPoints`). Наутро после любимого подарка или выполненной просьбы, при новом уровне дружбы и иногда просто так приходит письмо (через плагин `mail`), бывает с подарком из `gives`; на прощание при переезде — тоже письмо.
- **Реплики** — `villagers:lines`: `{ topic, personality?, villager?, when?: { hours, weather, minHearts, maxHearts, seasons, mood, flag }, lines }` (`flag` — метка из хука `villagers:flags`). Темы: hello, greet, chat, gift_favourite/love/like/neutral/dislike/hated, gift_full, gift_back, hint_favourite/hated, photo, request_ask/waiting/none/thanks, leaving, stay, farewell, bye; письма — letter_thanks, letter_help, letter_level, letter_chat, letter_farewell, letter_ps (без лиц-тегов). Выбор — чистая функция `plugins/villagers/talk.ts`.
- **День жителя** — чистый `plugins/villagers/day.ts`: остров + дата + житель → настроение (`villagers:moods`: имя, лицо, эмоции) и наряд. Хранится в сейве; на просьбы и истории не влияет.
- **Вопросы** — `villagers:questions`: `{ personality? | villager?, text, answers }`. Ответов всегда три, по одному каждого вида (`fit: good | neutral | bad`, проверяет `checkAnswers`), порядок в данных — порядок на экране; `reply` объясняет реакцию. Очки — `answerPoints` в конфиге: ответ меняет только дружбу.
- **Просьбы** — `villagers:requests`: `{ personality? | villager?, item, count, label, text, reward: { bells?, item?, count? } }`: вещь и награда названы сразу.
- **Хуки** — `villagers:activity` и `villagers:spot` (занятие `own` и своё место), `villagers:flags` (метки для реплик), `villagers:choices` (свой пункт в разговоре), `villagers:first` (кто заселяется раньше других; `firstOverLimit` — и сверх `maxResidents`), `villagers:mayLeave`, `villagers:mayWake` (ночью выйдет на стук). Сервис `villagers:bond`: сердечки, `respond(id, fit)`, кто живёт на острове; для сценок — `hold(id, да/нет, куда смотреть?)` (стоит на месте, без точки — лицом к игроку) и `put(id, клетка?)` (сразу поставить на клетку, хоть из постели; без клетки — к своей двери). Уехавший житель, вернувшись, помнит дружбу.
- Команды: `villagers`, `villagers add [id]`, `villagers friend <id> <очки>`, `villagers leave <id>`, `villagers visit [id]`, `villagers post` (утренняя почта сейчас). `villagers day` — настроение и наряд дня.
- **Почта** (`mail`) — письма в почтовом ящике у дома; сервис `mail:box`: `send({ from, fromId?, text, gift?: { item, count } })`, `letters`, `waiting()`. Письма хранятся с островом (`keep` прочитанных), ящик открывает их сразу, если есть новые. Команды: `mail`, `mail test`, `mail open`.

## Истории соседей (`stories`)

- **Истории** — `stories:arcs` (`content/stories`): `{ villager, order, title, about, place, keepsake, recipe, endings: { a, b } }`. `place` — личное место: вид (`PLACE_KINDS`), два куска декора рядом и часы, когда житель там бывает; у развязки — свой `variant` большого куска.
- **Главы** — `stories:chapters`, по три на историю: разговор с выбором (три ответа, как у `villagers:questions`) → одно дело → сцена-итог, письмо и награда. `task.ways` — способы сделать дело, годится любой: `bring` (`item` — id или `#тег`), `visit` (`place` — вид места или `spot`), `act` (дело: `ids` взаимодействий, или `deed` — любое другое дело из `api.deeds` с `params`), `talk` (другие соседи). `minHearts` — более лёгкий способ для друзей, единственным быть не может. `bring` просит личную вещь соседа: не то, что просят обычные просьбы (`villagers:requests`), не базовые материалы и не то, что просит другая история (`tests/plugins/stories/stories-content.test.ts`). Развязку решает `ending` у способа в третьей главе.
- Состояние и переходы — чистый `story.ts`, сборка сцен — `script.ts`. Ответ хранится и ничего не закрывает; пропущенная сцена — нейтральный ответ; награда — один раз на остров (`time.claim`), не влезло в карманы — лежит у ног.
- Метки для реплик: `stories:<имя>_1`, `_2` (глав позади), `_a`, `_b` (развязка). События `stories:chapter`, `stories:finished`.
- Нужна ещё одна история — добавить запись в `stories.arcs.json5`, три главы и реплики; `tests/plugins/stories/stories-content.test.ts` проверит, что ничего не забыто.
- **Истории на двоих** — `stories:crossovers` (`stories.crossovers.json5`): `{ host, guest, needs: [арки], order, title, about, hours, chapter }`. Одна глава той же формы, без развязок; открыта, когда обе арки из `needs` окончены, при любых развязках. В репликах есть вид `{ other: '…' }` — говорит гость (простая строка — хозяин). После истории гость в часы `hours` бывает на месте хозяина; у обоих появляется метка `<id>`, а в день праздника ещё и `<id>_festival`. Правила проверяет `checkCross`.
- **Обмен рецепта** — `stories:exchanges`: `{ villager, recipe, wants, count, after, offer, need, thanks }`. Кнопка «🔁» в разговоре открыта с главы `after`, пока рецепт не выучен; `wants` — id или `#тег`. Тот же рецепт может достаться даром по удачному броску беседы (хук `villagers:recipe`). Событие `stories:exchanged`.
- **По переписке.** Если те, кто рассказывает историю, не живут на острове, а глава уже есть, приходит одно письмо (`time.claim('stories:away:<глава>')`), и главу читают и сдают из журнала. Сервис `stories:archive`: `waiting()` — сколько историй ждёт ответа, `open()` — журнал; его зовёт смотритель музея в разделе архива.
- **Броски беседы** (`villagers`, `rolls.ts`): первая беседа за игровой день с каждым жителем — два отдельных броска, `talkGiftChance` и `talkRecipeChance` (по 0,1). Бросок считается из зерна острова, жителя и даты, поэтому вторая беседа, загрузка и возврат на дату его не меняют; выданное отмечается `time.claim`. Рецепт даёт тот, кто ответит на хук `villagers:recipe` (`stories`, затем `kitchen`). Событие `villagers:lucky`.
- Команды: `stories`, `stories open <id>`, `stories next <id> [a | b]` (глава целиком), `stories do <id> [способ]`, `stories go <id>`, `stories trade <id>` (обмен), `stories reset [id]`.

## Общие проекты (`projects`)

Остров строит что-то сообща, по этапам. Первый проект — береговая тропа.

- **Проект** — запись `projects:projects` (`content/projects/projects.projects.json5`): `title` и `about` (ключи переводов), `place` (вид места, см. `PLACE_KINDS`), `length` (клеток тропы), `picture` (рисунок на табличках, запись `drawings`; без него — молоток с листом), `reward` (`bells`, `items`; выдаётся один раз).
- **Этап** — запись `projects:stages`: `project`, `order`, `need` (сколько помощи нужно), `accepts`, `build` — что появляется: `markers` (колышки), `deck` (настил вместо колышков), `furnish` (фонари и скамейки), `open` (табличка на дальнем конце); порядок и число этапов любые, `scene` (сценка из `scenes:scripts`), `did` — что после него осталось («колышки»): всё, что игрок собрал сразу, появляется вместе и рассказывается одной новостью на проект, прошлые этапы — одной фразой (`{before}`; фразу задаёт `before` проекта, а `what` — как его назвать среди других новостей).
- **Виды помощи** (`accepts`): `{ do: 'item', item, worth }` (id или `#тег` с `label`), `{ do: 'bells', per: 100, worth }`, `{ do: 'talk', worth }` (каждый сосед — раз за этап). Любого одного вида должно хватать на весь этап; только редкое просить нельзя — это проверяет `tests/plugins/projects/projects.test.ts`.
- **Оранжерея** рисуется по частям (`glasshouse.ts`, модели `projects:glasshouse_*` пишет `tools/models/greenhouse.py`): внутри крыша и стены между камерой и игроком растворяются (`glassFade`), вечером горят фонари у двери (`glassLamp`, `glassReach`). После `markers` на её месте колышки (`_plot`), после `deck` — начатая кладка (`_start`); это выводится из числа показанных этапов и не сохраняется. Участок на время стройки ровный и чистый: без травы (`meadow:cover`) и снега (`snow:cover`).
- Собранный этап сохраняется сразу, а строится и празднуется, когда игрок на острове и ничего не открыто. Вещи игрока на маршруте не трогаются; когда их уберут, настил там дорастёт.
- **Табличка** (`plugins/projects/signs.ts`) показывает рисунок проекта и четыре солнца — сколько сделано: доля всех этапов, начатое солнце закрашено наполовину; у готового проекта розетка. Всё это — палитра модели `projects:sign`, она выводится из состояния при загрузке и после каждой помощи, а не берётся из сейва.
- Сервис `projects:progress`: `all()` → `{ id, stage, stages, done }`. События `projects:given`, `projects:stage`, `projects:finished`.
- По вечерам на готовой тропе гуляют соседи (`strollers`, `strollFrom`, `strollTo` в конфиге `projects`).
- Команда `projects` — состояние; `projects fill` — закрыть этап, `go` — к табличке, `reset` — начать заново.

## Задания, достижения, праздники

- **Задания** — `quests:tasks`: `{ text, track, params, count: [min, max], step, points, weight, note }`; `note` — рисунок листка на доске острова (`drawings`, без него — лист). На доске висят задания дня, на сделанном — зелёная наклейка, и стройка, которая будет к утру (`plugins/quests/notices.ts`). `track` — любое дело (`api.deeds`), `params` — каким оно должно быть: catch {kind} · interact {ids} · pick {tag} · sell · craft · talk (каждый сосед раз в день) · gift · help · donate · buy · harvest · cook, свои `place` и `pave`, дело мода (`mymod:dance`). Новое занятие засчитывается без правок в `quests`: его плагин сообщает дело.
- **Достижения** — `quests:achievements` (stat, tiers, points, `item` — чья картинка у вехи, без неё `icon` на поле цвета `color`); окно «Вехи» — `quests:milestones`; **каталог за пабблы** — `quests:rewards` (`item` + `count`, или `bells` — свистульки, или `tag` + `pick` — столько вещей с тегом, новые каждый день); **проекты** — `quests:projects` (`build: fountain | pier`).
- **Календарь** (`calendar`, окно `calendar:month`) сам ничего не знает: дела дней приносят источники — `api.findRegistry('calendar:events')?.register({ id, order, events: (from, to) => [{ id, name, note, icon, item, color, from, to, mark, open }] })`. Дни — номера (`dayIndex`), последний включительно; `mark: true` — значок у числа (погода), `item` — картинка вещи в списке, `open` — куда ведёт «Открыть». Источники игры: праздники и гости (`events`), рыба и насекомые (`collection`), сезоны, звездопады (`sky`), погода (`weather.known` дней вперёд), соседи и туристы (`villagers`), стройки (`house`, `quests`). Раскладка месяца — чистый `month.ts`; числа и даты — `@shared/days`, словами — `sayDay`, `sayDays` из SDK. Команда `calendar 2027-01-15`.
- **Праздники** — `events:calendar` (`icon` и `color` — вид в календаре; `from`/`to` или `weekdays`, гость, часы, украшения, лавка) и `events:guests` (`skin` — модель персонажа, обязательна; реплики по темам, привычки). Команда `event <id>` включает праздник для проверки.
  - `season: 'winter'` — сезонный праздник: даты записаны для северного полушария, на южном он идёт на полгода позже (`shifted` в `events/calendar.ts`). `prep: 7` — гость приезжает за столько дней до начала, без украшений и без лавки.
  - Сервис `events:now`: `event()`, `phase(id?)` (`'prep' | 'on' | null`; с id — по календарю, даже если площадь сегодня занята другим событием), `year(id)` (год текущего или последнего праздника: окно через Новый год — один год), `days(id)` (его дни: идущие или следующие), `about(id)` (что о нём сказать, без названия), `guest()`. Событие `events:talked` — игрок заговорил с гостем. Хуки `events:choices` (свои кнопки в разговоре с гостем; то, что вернёт `run`, гость скажет) и `events:greet` (первая реплика).
- **Истории праздников** (`festivals`) — у события календаря может быть арка из трёх частей: подготовка → вечер → послевкусие.
  - **Арки** — `festivals:arcs`: `{ event, name, intro, parts: { prep, evening, after }, memoryNote, hours }`; часть — `{ title, greet, scene, letter, reward: { items, bells, recipes } }`. Все тексты — ключи `fest.*` (`src/plugins/festivals/strings.ts`, ru и en).
  - **Шаги** — `festivals:steps`: `{ arc, part, order, title, track, params, count, optional, memory, scene, reward }`, идут по одному. Трекеры: deliver {tag | item, name} (отдать гостю) · craft {recipe} · talk (разные соседи) · guest (поговорить с гостем) · visit {place} · collect {tag} (пойманные рыба, насекомые) · cook {dish} · light · catch · morning (наступил новый день). Свои у праздника — deliver, guest, light, catch, morning; остальное — дела (`api.deeds`), в том числе дела модов; пойманное для коллекции здесь зовётся `collect`. `optional` — занятие праздника: не нужно для истории, открыто рядом с шагами своей части и до первого шага следующей, вживую — только в свои часы (`hours` арки, иначе `evening` в конфиге, по умолчанию 17–24) и только в них засчитывается, со своей наградой (`reward`). `memory: { track, params, count, title, note }` — чем шаг заменяется при прохождении по памяти (`note` — что смотрительница музея читает, когда шаг выполнен у неё).
  - Шаги подготовки считаются, пока гость на острове, шаги вечера — в дни события (в любой час), послевкусие — и после конца. Награда части выдаётся один раз (`time.claim('festivals:<арка>:<год>:<часть>')`); если в карманах нет места, она ждёт (`owed`) до нового дня или открытия журнала. Письмо части приходит следующим утром.
  - Рецепт в награде (`recipes`) — из `crafting:recipes` или блюдо из `kitchen:dishes` (`learn: 'gift'`, своё имя ключом `name`; учит сервис `kitchen:book`: `knows(id)`, `learn(id)`).
  - Занятия, которые ставят вещи в мир (`activities.ts`, чистый `lights.ts`); как вещи выглядят и называются — данные шага (`params`, схема проверяется при загрузке): `light` — вещи в местах острова (конец причала, площадь, двери построек, дальше — где есть место; `lights` в конфиге: сколько, как далеко друг от друга), делаются взаимодействием — `{ model, done: модель сделанной, dim: цвета до того, name, label, scale, twinkle }` (фонари зажигают, кадки засаживают, пугала наряжают); `catch` — вещи летают вокруг игрока и ловятся сачком (`snow` в конфиге) — `{ model, palette, name, label, scale }` (снежные светлячки, летние светлячки). Сохраняется только прогресс шага.
  - Четыре праздника года (`content/festivals`): «Зимние огни» (Пип), «Весенний цвет» (коза Мята), «Летний фестиваль» (выдр Плёс), «Ярмарка урожая» (лосиха Корица) — у каждого 4 шага истории, письмо наутро, 2 занятия, 4 предмета и 2 рецепта. Остальные события календаря не пересекаются с праздниками и неделями их подготовки ни в одном полушарии (`tests/plugins/events/festival-calendar.test.ts`).
  - У соседей появляется флаг реплик `<id арки>_evening`, когда вечер праздника сыгран (`villagers.lines` → `when.flag`).
  - Пропущенный праздник проходят по памяти: `festivals:arcs`.remember(id) — в любой день, пока праздник не идёт; шаги и награды те же. В музее у смотрительницы — «Праздники»: список праздников с годом и состоянием, «Пройти по памяти» у пропущенного, там же отдаются материалы шага `deliver` и читается письмо вместо шага, которому нужна площадь; у пройденного — пересказ из названий трёх частей.
  - Сервис `festivals:arcs`: `list()` (`never | live | memory | missed | finished`), `active()`, `remember(id)`, `progress(step)`, `track(track, by, match)`, `wanted(arc)`, `deliver(arc)`. События `festivals:step`, `festivals:part`. Сохранение `festivals` v1: `{ arcs: { <id>: { year, mode, done, progress, talked, owed, scenes, finished } } }` (чистый `arc.ts`). Команда `festival [journal | next | remember <id>]`.
- Команды: `quests`, `quests points 500`, `quests done`, `quests build fountain`, `quests rating`, `event`.

## Сюжет маяка и атлас

- **Главы** — `lighthouse:chapters`: `{ order, title, start, end, opens, reward, letter }`. `start`/`end` — сценки; `opens` — что меняет финал главы: `atlas` (вход в маяк, атлас), `hints` (круги на карте), `tower` (башня цела, паром знает дорогу), `light` (свет по ночам); `letter: { from, text, gift }` — письмо рассказчика.
- **Задания** — `lighthouse:quests`: `{ chapter, order, title, track, params, count, scene }`, идут по одному. Трекеры: visit {evening} · deliver {item} (отдать у маяка) · find (страниц найдено всего) · catch {kind} · pick {tag} · talk · gift · donate · craft · cook {dish} · sell · open {window} · interact {ids}. Свои у истории — visit, deliver, find, invite (соседи, позванные на ночь маяка; на острове, где их меньше, хватает всех), night (ночь маяка увидена); остальное — дела (`api.deeds`), в том числе дела модов. Сделанное или накопленное до задания засчитывается (`settled` в `story.ts`): найденные страницы, подарки музею (`museum:donations`.count), подходящие под `pick {tag | ids}` вещи в карманах — иначе то, что делается один раз, запирало бы историю.
- **Находки** — `lighthouse:finds`: `{ kind, page, title, note }`; `kind` — какое место искать на острове (`cape shore river_mouth river pond falls peak cliff grove meadow far`, `PlaceFinder` из `@sdk`); **страницы атласа** — `lighthouse:pages` (`reward` за все находки страницы).
- Тексты — ключи (`src/plugins/lighthouse/strings.ts`, ru и en): сценки переводят `text`, имена и ответы через `t`, а текст без ключа показывают как есть. `run: 'choose:<ключ>:<значение>'` в сценке запоминает ответ.
- **После ночи маяка** (`afterNight.tsx`): что остаётся на мысе, следует из выполненных заданий, а не из сохранённого признака. `lighthouse:f3_garland` — гирлянда висит, `lighthouse:f3_night` — горит каждый вечер, луч теплее, Ефим стоит у двери. Гирлянда (`festive.ts`) и луч (`light.ts`) только рисуются; Ефим (`efim.ts`) — персонаж самого маяка с компонентом `lightkeeper`, не сосед и не гость: после загрузки его ставят заново. Его слова — `lighthouse:efim`: `{ text, when: { hours, weather, seasons } }`, часы — по свету (рассвет в 6, закат в 18).
- **Ночь маяка** (`night.ts`, сценка `lighthouse:f3_night`): слова — в сценарии, шаги `run` — в `night.ts`. Засчитывается, когда досмотрена или пропущена; прерванную начинают заново. Что бы её ни закончило, всё возвращает одна функция (`clear`). Кто где стоит и откуда идёт лодка — чистый `nightPlaces.ts`; сбор соседей — `gather.ts` (занятие `lighthouse:night`), лодка и Ефим в ней — `ferry.ts`, камера — `film.ts`, настройки — `night` в конфиге (`nightConfig.ts`).
- **Финал** — `lighthouse:finale`: главы, которые открываются по мере того, как растёт остров: условия (`exploration`, `friendship`, `projects`), из них обязательные и на выбор. Открытая глава остаётся открытой. Сервис `lighthouse:finale`: `chapters()`, `open(id)`, `check()` (посмотреть на сделанное ещё раз); событие `lighthouse:finale` — глава открылась.
- **Сосед и ночь маяка** — `lighthouse:guests`: `{ villager, say, brings, gives, thanks, first }`. `say` — ответ на приглашение, `brings` — что принесёт, `gives` — что говорит Ефиму, вручая вещь, `thanks` — что тот отвечает, если вещь его собственная, `first` — сосед подходит к Ефиму раньше других. Без записи сосед говорит `lh.g.any` и `lh.n.any`. Вспоминает он ночь репликой с `when: { flag: 'lighthouse:was' }` в `villagers.lines.json5`.
- **Мыс к празднику** (`cape.ts`): ракушки по краям дорожки после `lighthouse:f2_path`, общий стол после `lighthouse:f2_table`. Раскладываются заново при каждой загрузке, обходят то, что поставил игрок; размеры и модели — `cape` в конфиге.
- **Титры** (`creditsText.ts` — что в них, `credits.tsx` — окно `lighthouse:credits`, `nightTune.ts` — мелодия): имя автора — `night.author` в конфиге. При уменьшенной анимации листаются кнопкой.
- Сервис `lighthouse:story`: `has('atlas' | 'hints' | 'tower' | 'light' | 'ferry')`, `chapter()`. События `lighthouse:quest`, `lighthouse:chapter`, `lighthouse:found`.
- **Отметки на карте** — реестр `minimap:marks`: `{ color, places() }` (точка, или пунктирный круг с `ring`) или `of: '<компонент>'` вместо `places` — все сущности с ним; подписаны они `label`, а с `named: true` каждая своим именем. Ещё: `icon` (эмодзи), `label` (текст или ключ перевода, для карты и легенды), `order` (меньше — важнее), `minor` (только на полной карте), `quiet` (имя только в легенде), `always` (видна сквозь туман и ждёт у края карты); сервис `minimap:island`: `picture()` — картинка острова для своих карт, `land()` — его земля по клеткам (высота, что за клетка), читается и из комнаты. «Служба спасения» полной карты — первая годная запись реестра `minimap:rescue`: `{ when(), run(actor) }` приводит игрока домой (её даёт `house`; нет записи — нет и кнопки).
- Команды: `lighthouse`, `lighthouse start`, `lighthouse next`, `lighthouse chapter`, `lighthouse find [all]`, `lighthouse night` (всё до ночи маяка), `lighthouse go`, `lighthouse reset`; `atlas` — сколько сделано, `atlas all` — вся история сразу, со всеми страницами, наградами и письмами (из сценок остаётся только последняя).

## Грядки и общая кухня

- **Культуры** — `farm:crops` (`content/farm`): `{ short, seasons, stageDays, thirst, regrow, yield, price }`. Плагин сам заводит предметы урожая `farm:<short>` (теги `#farm:crops`, `#farm:<сезон>`) и семян `farm:seeds_<short>` (`#farm:seeds`, полка «Семена овощей» в лавке). Сеют на траву только в сезон; культура растёт на стадию за `stageDays` «хороших» дней (в сезон и с водой — лейка или дождь за последние `thirst` дней), иначе ждёт и не вянет (чистый `growth.ts`, тест `tests/plugins/farm/farm.test.ts`). Спелое собирают рукой (`regrow` — отрастает), лопатой выкапывают; урожай с места и дня фиксирован. Компонент `crop`, событие `farm:harvested`. Команда `farm [seeds|ripe|grow]`. Культура мода — запись в том же реестре под своим id: имена берутся из id (`mymod:radish` собирают как `mymod:radish`, сеют из `mymod:seeds_radish`, зрелая модель `mymod:plant_radish`, имя `mymod.c.radish`) или задаются полями `item`, `seeds`, `name`, `plant`, `stages` (модели стадий до зрелой). Стадий столько, сколько чисел в `stageDays` (1–8). Своё правило роста — хук `farm:grows`: значение — ответ обычного правила (сезон или теплица и вода), контекст `{ crop, entity, day, season }`.
- **Кухня** — плита `kitchen:stove` (кусок декора; одна ставится у середины любого острова, в том числе в старых сейвах — ключ `kitchen:stove` в `api.time.claim`). Реестры: `kitchen:dishes` (24 блюда и напитка: `{ short, kind, ware, f, F, learn, seasons, tags, ingredients }`, каждое — предмет с тегами `#kitchen:dishes`/`#kitchen:drinks`, `#kitchen:<сезон>`, супы `#kitchen:soups`), `kitchen:errands` (12 разовых поручений соседей, открыты по два по порядку), `kitchen:tastings` (4 дегустации: `distinct` разных вещей тега), `kitchen:orders` (сезонный стол: открыт в свой сезон, сданное копится). Рецепты: `learn: start` — с начала, `errand` — награда поручения, `villager` — сосед рассказывает, когда ему дарят урожай или блюдо (не чаще конфига в день), `explore` — на полях находок маяка и при пожертвовании в музей. Счёт ингредиентов — общий с верстаком: `have`/`plan`/`tally` в `@sdk`. Сохранение `kitchen` v1 (`book.ts`, тест `tests/plugins/kitchen/kitchen.test.ts`). События `kitchen:cooked`, `kitchen:errand`, `kitchen:tasting`, `kitchen:order`, `kitchen:learned`. Команда `kitchen [all|stove|reset]`.
- Тексты — ключи `farm.*` и `kitchen.*` (ru и en); модели грядок — рецепты растений из `tools/models/crops.py`, посуды и плиты — `tools/models/kitchen.py`.

## Экспедиции

- **Места** — `expeditions:places` (`content/expeditions`): `{ order, name, icon, shape (caves | cape | spring), seed, echo, look { tint, tintAmount, mist, light }, decor { all/spring/summer/autumn/winter: [{ model, count }] }, arrive, goal { model, label, locked, story[], reward { bells } } }`. Каждое — помещение под открытым небом: островок строится заново при каждом приезде из формы и зерна (чистый `gen.ts`, тест `tests/plugins/expeditions/expeditions.test.ts`), домашний остров не трогается, сам островок не сохраняется. `trees: [{ kind, count }]` — деревья островка: сажаются один раз (`grown` в прогрессе), дальше это обычные деревья — растут и сохраняются; расстояние между ними — `treeGap` в конфиге. Новому островку фрукт даётся только данными. Вокруг — море до горизонта; свет и туман места ложатся поверх погоды дня (хук `weather:mist`).
- **Виды** — обычные `collection:species` с `place: ['expeditions:<место>']`, ловятся удочкой у воды и сачком на суше в любое время года; пойманный уходит на время конфига.
- **Загадки** — `expeditions:puzzles`: `{ place, kind: all | order, near: water | cover | open | any, name, count, model, doneModel?, label, colors?: [{ name, color?, scale? }], done }`. `all` — привести в порядок каждую вещь; `order` — тронуть по порядку `colors` (неверный — всё гаснет; подсказка в заметках). Цель маршрута открывается, когда решены все загадки места: история Норы и награда один раз.
- **Заметки** исследовательницы Норы — `expeditions:notes`: `{ place, order, title, text }`, лежат бутылками на островках, читаются в окне «Записки Норы».
- Ося зовётся на причале (на старых островах без причала — с пляжа у воды) после знакомства с островом и починки маяка (`lighthouse:story`.has('ferry')); окно лодки показывает места и прогресс. С причала островка — «Домой». Сохранение `expeditions` v1 (заметки, загадки, маршруты, приезды; чистый `progress.ts`); сейв, сделанный на островке, загружается прямо туда, а если места больше нет — игрок возвращается домой. События `expeditions:arrived`, `expeditions:solved`, `expeditions:finished`, `expeditions:note`. Команда `expedition [caves|cape|spring|home|solve]`.
- Модели генерирует `tools/models/expeditions.py` (виды — `tools/models/collection.py`).

## Модели и персонажи

Модель можно нарисовать прямо в данных (`content/<pack>/models.json5`): `layers` снизу вверх, в слое — ряды от задней стороны (-z) к передней (+z), в ряду — символы слева направо, `.` — пусто. `palette` сопоставляет символы цветам. 12 вокселей = 1 блок, перед модели смотрит в +z.

**Как строится вещь.** Из вокселей — не кубиками: модель раскладывается на прямоугольные бруски с мягко скошенными рёбрами (мебель, ящики, постройки), а маленькие круглые вещи, из которых выходит много мелких брусков (горшки, вазы, лампы), — мягко скругляются (`style: 'auto'`). `style: 'bevel'` или `'blocks'` выбирает способ явно. Соседние оттенки одного материала (светлая и тёмная полоска досок) сливаются в один брусок — фактуру даёт материал; явно — `parts: { seat: 'pP' }`. Настройки — `engine → render.models` (`style: 'blocks'` на низком качестве, `bevel`, `maxBoxes`, `merge`); тест `tests/engine/models/thingBudget.test.ts` держит каждую вещь в бюджете треугольников (маленькие — 2000, большие — 16 000). Иконки предметов рисуются самими моделями так, как их показывает игра. Плоские вещи толщиной в воксель (ковры, картины, часы на стене) рисуются одной картинкой по цветам вокселей: мягкие цвета, ровный контур, вязка на коврах и холст на картинах (своя `fabric` у модели — сильнее).
Файлы MagicaVoxel `content/<pack>/models/<name>.vox` регистрируются автоматически как `<pack>:<name>`.

Риг (`rigs.json5`) собирает подвижную вещь или насекомое из частей (люди и звери — модели со скелетом, `shape: 'skinned'`): `pivot` — точка вращения внутри модели, `at` — где она стоит в риге, `parent` — родительская часть. Части двигает тот плагин, чей это риг, — по именам. Персонажа двигает плагин `characters`: у любой сущности с компонентом `biped` он играет клипы её модели (`speed`: 0 — стоит, 1 — идёт, больше 1 — бежит). Посадить персонажа — сервис `characters:pose`: `set(e, 'seated' | 'rowing' | 'seatedWave' | 'seatedWaveL' | 'writing')`, `null` — встать, `gaze(e, точка | null | undefined)` — куда смотреть (`null` — ни на кого, `undefined` — как сам: на игрока, когда тот рядом); кивки и взмахи сидящего играются сидя (`seatedNod`, `seatedCheer`, …); позы скелетных персонажей описаны в `moves` (`content/player/models.json5`) и не сохраняются. Там же привычки — `habits(e, { tempo, moves } | null)`: во сколько раз чаще других (не больше `MOST_TEMPO`) и какие жесты без дела вероятнее (`moves: { yawn: 3 }`; 0 — никогда; список жестов и общие веса — `src/shared/idle.ts`). Привычки соседей записаны у характеров (`villagers.personalities.json5`), гостей — в `events.guests.json5`, наставников — в `workshops.trades.json5`, героев истории — в конфиге `visitors`; персонаж-предмет комнаты (`src/shared/keeper.ts`) получает их полем `habits`. Сущности с `biped` находят себе дело сами, а за предмет комнаты каждый кадр зовут `idle(вещь, skinned, стоит ли без дела, dt)`.

```json5
model: { shape: 'skinned', ref: 'player:boy', palette: { t: '#ffc4d6' }, scale: 0.95 }  // персонаж: рубашка другого цвета, чуть ниже своего роста
silhouette: { color: '#fff6fb', opacity: 0.5 }  // виден сквозь рельеф
blobShadow: { radius: 0.36 }                     // мягкая круглая тень
```

**Гладкое и тканое.** `round: { subdiv: 3, smooth: 2, iso: 0.42 }` у модели или у рига — она рисуется гладкой и мягкой вместо кубиков (так сделаны деревья). Ткань видна вблизи:

```json5
// символ палитры → материал: берётся только его светотень, цвет остаётся из палитры
fabric: { keys: { t: 'core:knit', p: 'core:linen' }, tile: 2.5, strength: 0.7 },
```

Готовые ткани: `core:knit` (вязка), `core:linen` (полотно), `core:canvas` (парусина), `core:felt` (войлок); саржу свой материал получает слоем `twill`.

**Лица.** Глаза и рот — у модели персонажа (`skinned.eyes`, `skinned.mouth`), а что они делают, решает плагин `faces`: моргают, смотрят на собеседника, губы двигаются, пока печатается реплика, выражение меняется — по эмоциям (`emotes:shown`), по словам реплики или по просьбе любого плагина (`faces:control`). Реплика может начинаться с тега `[joy]` — его увидит только лицо. Мягкость, мех и ткань выключаются в `engine → render.characters` (`round`, `fur`, `fabric`).

**Рыбы.** У модели поле `fish` (схема — `src/engine/models/fish.ts`): тело по профилю вида (`body`: линии `back`, `belly`, `wide` и `line` по длине, жабры, чешуя, рисунок `marks`), плавники из перепонки на лучах (`fins`: `edge` — вдоль спины или брюха, `tail`, `pair`), глаза с хрусталиком и бликом, усы и щупальца (`tubes`, `hulls`, как у насекомых). `size` — размер в вокселях, нос смотрит в +x. Сетка неподвижна, гребёт она в шейдере (`@shared/fishStroke`), блеск мокрой чешуи — по `gloss` цвета (`@shared/scaleSheen`): кожа 0.3…0.77, плавники ниже 0.2, зрачок выше 0.88. У каждой рыбы есть лёгкая копия (точек вдвое-втрое меньше, но края рисунка вырезаны так же чисто): её берут музей (`models.still(…, { light: true })`), вода на рыбалке (`models.voxel(id, { far: true })`) и дальний план.

**Насекомые.** У модели поле `insect` (схема — `src/engine/models/insect.ts`): выпуклые части тела (`hulls`: кольца, пятна, полосы, панцирь, мех), нити (`tubes`), ноги (`legs`: бедро, колено, щиколотка, носок; `use` — шаг, мягкая ножка, прыжок, весло, передняя «рука») и усики (`feelers`). Всё это одна сетка на костях; в значке, музее и руках она стоит неподвижно, в риге (`api.render.models.rig`) у каждой ноги свои кости. Крыло — отдельная модель толщиной в один воксель с полем `wing: { veins, clear }`: тонкий лист с гладким рисунком. `winged: true` — неподвижной модели нужны крылья рига с тем же id; часть рига с `hidden: true` не видна, пока её не покажут (крылья под надкрыльями), `turn` — поворот в покое.

Движение разложено так: `src/plugins/bugs/life.ts` — чем насекомое занято (отдых, перебежка, прыжок, полёт, бегство), `spots.ts` и `surface.ts` — где ему сидеть и какой толщины там ствол или камень, `posture.ts` — как оно при этом держится. Ноги ставит общий модуль `@shared/insectLegs`: стопа стоит, где встала, пока тело не уйдёт дальше шага, а кости по ней ставит `@shared/insectBody`. Тому, кто сидит на месте (островок, музейная витрина), достаточно `@shared/insectSits`: насекомое осматривается, переступает на месте, бабочка открывает и закрывает крылья. Шаги, скорость, паузы и взмахи — в `gaits` конфига `bugs` (F2).

**Разговоры крупным планом.** Окно диалога становится сценой одной строкой: `api.services.get('cutscene:talk').conversation('my:talk', () => собеседник)` (сущность или объект рига). В компоненте передайте `ui.Dialogue` `onTyping`, `onLine` и `onBlip` в `typing`/`line`/`letter` сервиса — и губы пойдут за буквами. Говорит собеседник; если реплика чужая (игрока), назовите говорящего вторым аргументом `line` и `typing`: второй в это время слушает с закрытым ртом, смотрит и кивает. Соседи на улице поворачиваются к игроку сами, в комнатах (жизнь острова там стоит) их поворачивает сцена. Если собеседник появится позже окна, сцена начнётся, как только функция его вернёт. `show(place)` — посреди разговора показать то, о чём говорят (`{ x, y, z, reach, height, front, bothWays }`; `bothWays` — сзади видно не хуже): говорящий показывает рукой, камера плавно перелетает туда, а от одного места сразу к другому; `show(null)` — назад к лицам, `away` — камера ещё не вернулась. Игрок может выключить крупные планы в настройках.

Статичные сущности, которых много (цветы, поделки), помечайте `model.instanced: true` (воксельные модели и риги): они рисуются одной пачкой на модель и палитру, но у них нет своего `view`. Чтобы такую сущность оживить, на время смените модель на обычную, как дерево, когда его трясут. Поверхности `api.render.blockSurface` с опцией `cull` рисуются, только когда попадают в кадр.

## Управление в dev-режиме

| Клавиша | |
|---|---|
| `W A S D` / стрелки / левый стик | идти (камера следует за игроком) |
| `Space` / `Pad0` (нажимать; держать — красться) | бежать; двойной клик — бежать в клетку |
| `E` / `Enter` / `Pad1` | действие с клеткой перед персонажем (подсказка внизу экрана); срабатывает, когда отпускаешь, а пока держишь — персонаж крадётся (насекомые не замечают) |
| ЛКМ | дойти до клетки и сделать с ней действие (или просто дойти); новые клики подхватываются на ходу, путь идёт по прямым; если держать — персонаж крадётся за курсором; наведение показывает, что произойдёт |
| `I` / `Tab` / `Pad3` | карманы |
| `R` / `Pad5` (`Pad4` — назад) | сменить инструмент в руках |
| `G` | выбросить предмет из рук |
| `C` | внешность персонажа |
| `F4` | редактор контента |
| `T` / `Pad10` | эмоции |
| стрелки, `Enter` / крестовина или стик, B, A, X, LB/RB, правый стик | меню и окна без мыши: выбрать (B), назад (A), второе действие (правый клик), вкладки, прокрутка; B на поле ввода — экранная клавиатура |
| `B` | энциклопедия (рыбы, насекомые, окаменелости) |
| `Esc` / `Pad9` | закрыть окно, а если окон нет — меню (сохранения, новый остров) |
| `Z` / `X` | повернуть камеру на 90° (раньше `Q` / `E`; `E` теперь — действие) |
| колесо мыши | зум |
| касание | как ЛКМ: коснуться — дойти, дважды — бежать туда, держать палец — красться за ним (дважды и держать — бежать за ним) |
| щипок / поворот двумя пальцами | зум / повернуть камеру |
| два пальца вверх или вниз | наклонить камеру |
| `` ` `` / `ё` | консоль (`help` — все команды) |
| `F2` | показать/скрыть панель настроек |

Полезные команды: `plugins`, `reload <id>`, `reload content`, `registries [name] [#tag]`, `spawn <prefab> [x y z]`, `entities`, `config <id> [path] [value]`, `pause`, `step`, `systems`, `actions`.
Игрок: `tp x z`, `tp spawn`. Предметы: `give core:apple 5`, `items [#tag]`, `holes`. Остров: `island` (площадь, лестницы, мосты, проходимость).
Мир: `seed [n]`, `regen [seed]`, `worldgen`, `getblock x y z`, `setblock x y z id`, `time 18.5`, `time speed 0.5`, `atlas`, `chunks`.
В devtools браузера доступен объект `game`.
