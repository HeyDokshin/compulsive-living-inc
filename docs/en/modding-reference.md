# Modding reference

For a walkthrough, see [Start modding](modding-getting-started.md). For ready-made snippets, see the [cookbook](modding-cookbook.md).

**Contents:** [files](#files) · [manifest](#manifest) · [data](#data) · [registries](#registries) · [common fields](#common-fields) · [tags](#tags) · [code](#code) · [API](#api) · [saves and safety](#saves-and-safety) · [troubleshooting](#troubleshooting)

## Files

```
my_mod/
  mod.json5                   manifest (required)
  main.js, lib/*.js           code
  types.d.ts                  your types, for the editor only
  content/<registry>.json5    data
  content/textures/*.png      textures  → my_mod:<name>
  content/drawings/*.png      pictures of `drawings` → my_mod:<name>
  content/models/*.vox        MagicaVoxel models → my_mod:<name>
  config/<plugin>.json5       overrides for any plugin's settings
```

Only `.json5`, `.json`, `.js`, `.md`, `.txt`, `.png` and `.vox` files are used. Models in `.glb` format and audio files don't work in mods. An unpacked mod may be up to 64 MB.

## Manifest

| Field | Default | Meaning |
|---|---|---|
| `id` | required | 2–32 characters: `a-z`, `0-9`, `_`, starting with a letter. Must match the folder's name and can't be the id of a built-in plugin or content pack |
| `name` | required | shown to players, up to 60 characters |
| `version` | `'1.0.0'` | your mod's version |
| `author`, `description` | `''` | shown in the list of mods |
| `sdk` | `1` | the SDK version it was made for; the current one is 5, and a new mod should say `5` |
| `main` | none | the code's entry file; leave it out for a data-only mod |
| `dependsOn` | `[]` | plugins and mods that must be there; they load first |
| `enabled` | `true` | for mods in `mods/`: on until the player decides otherwise |

## Data

The file's name picks the registry: `items.json5` → `items`, `garden.species.json5` → `garden:species`.

A file is either a list of entries or an object with any of these parts:

```json5
{
  // new entries; ids start with your mod's id
  entries: [{ id: 'my_mod:jam', name: 'Jam', price: 300 }],
  // changes to existing entries
  patch: { 'core:apple': { price: 150, held: { scale: 1.2 } } },
  // add entries to tags
  tags: { 'core:fruits': ['my_mod:jam'] },
}
```

In a `patch`, objects are merged; everything else, lists included, is replaced whole. If the patched entry is invalid, the game keeps the original.

Prefer a tag to a patch where both would do. Tags from several mods add up, while patches to the same field compete.

## Registries

Type `registries` in the console for the full list, and `registries <name>` for the entries of one. The `F4` editor shows the fields of each. The game's own files in [`content/`](../../content) are the best examples.

| Registry | What it holds |
|---|---|
| `items` | items |
| `models`, `rigs`, `prefabs` | models (characters too: a model with `skinned`), moving things made of parts, entity templates |
| `drawings` | pictures on made things (signs, plates, dials), drawn in ink or taken from a PNG |
| `marks` | what is drawn on characters' faces: a blush, freckles, a heart ([below](#faces-and-builds)) |
| `blocks`, `textures`, `materials` | blocks and how they look |
| `sounds`, `particles` | effects |
| `decor:pieces`, `decor:patterns`, `decor:finishes` | furniture, rare patterns, finishes |
| `crafting:recipes` | recipes |
| `kitchen:dishes`, `farm:crops` | cooking and growing |
| `collection:species` | fish, bugs, fossils, minerals (`zones` of a bug: where it is met more often) |
| `garden:species`, `nature:trees` | flowers and trees (`places` of a tree: how well it does in each zone of a new island) |
| `villagers:villagers`, `villagers:personalities`, `villagers:outfits`, `villagers:moods` | villagers. A neighbour's `wear: { hat: 'worn:chef_hat' }` puts things of their own over their model in any outfit, a model by slot; the slot's letter in `colors` (`H` for a hat, see `WEAR`) colours one. It shows where their model has a place for the slot (`skinned.attachment`); what is round the neck (`neck`) comes off on a day with a scarf. The photo a neighbour gives is the drawing `<mod>:photo_<name>`; without one there is a heart in the frame |
| `villagers:lines`, `villagers:questions`, `villagers:requests` | what they say and ask for |
| `stories:arcs`, `stories:chapters` | neighbours' stories |
| `scenes:scripts` | cutscenes. A step may say `role: 'greeting'` or `'farewell'` (heard once when several pieces of news are told together) and `extra: true` (left out when there is a lot to tell); a line with `wide: true` is said over the picture as it is, without the close-up |
| `scenes:links` | what a teller says between several pieces of news: `<pack>:<teller>`, several variants of each; `stays` instead of goodbye when a question or a task comes next |
| `shop:shelves`, `economy:market` | the shop and daily prices |
| `quests:tasks`, `quests:achievements`, `quests:rewards`, `quests:projects` | goals and rewards |
| `events:calendar`, `events:guests`, `festivals:arcs`, `festivals:steps` | holidays and guests |
| `calendar:events` | what the calendar shows, from code: `{ id, order, events: (from, to) => [{ id, name, note, icon, item, color, from, to, mark, open }] }`; days are `dayIndex` numbers, `mark` puts the icon beside the number |
| `house:levels`, `house:finishes`, `landscaping:paths` | house and paths |
| `rooms:dressing` | what dresses rooms: shelves, lanterns, things by the walls ([below](#rooms)) |
| `wardrobe:options`, `weather:types`, `emotes:emotes`, `phone:apps` | appearance, weather, emotes, phone apps |

Two registries are filled from code, because their entries contain functions: `interactions` and `worldgen`.

## Common fields

### Items

| Field | Default | Meaning |
|---|---|---|
| `id`, `name` | required | |
| `description` | | |
| `stack` | `10` | how many fit in one pocket slot |
| `price` | | sell price |
| `model` | | id of a model, also used for the icon |
| `palette` | | recolours the model: `{ a: '#ff0000' }` |
| `tags` | | list of tags, without `#` |
| `held` | | in the hand: `grip` (voxel in the fist; without it the thing lies on the open palm), `tilt`, `scale`, `hang` (hangs from the fist, like a watering can) |

### Models

| Field | Default | Meaning |
|---|---|---|
| `layers` | | slices from the ground up; rows from back to front; `.` is empty |
| `palette` | `{}` | letter → colour |
| `scale` | `1/12` | size of a voxel in blocks |
| `style` | `'auto'` | `'bevel'` for sharp things, `'blocks'` for plain voxels |
| `round` | | `{}` makes it smooth |
| `made` | | boards, turned pieces, cloth and panels instead of voxels: see [made things](#made-things) |
| `plant` | | stalks, leaves, fruit and loose earth, moved by the wind: see [plants](#plants) |
| `glow` | | letters that light up at dusk: `{ w: 1 }` |
| `surface` | | what each letter of a voxel thing is made of: `{ w: 'wood', m: 'metal' }`. What isn't named is guessed from its colour, often wrongly: grey becomes stone, beige becomes wood |

A model's front faces the last row of each layer. Files from [MagicaVoxel](https://ephtracy.github.io) in `content/models/` need no entry of their own.

#### Made things

`made` builds a model the way a joiner would: boards with their edges taken off, turned legs, bent wire, cushions, cloth and cut-out panels. It needs no `layers`. Lengths are voxels; `x` and `z` count from the middle of the thing, `y` from the ground, and the front looks to +z. The telescope (`content/projects/models.json5`), the mailbox (`content/house/models.json5`) and the furniture (`content/decor/models.json5`) are worked examples.

```json5
{
  id: 'my_mod:table', scale: 0.0625,        // a voxel is 1/16 of a block
  palette: { w: '#a8703f' },
  made: {
    of: { w: 'wood' },                      // what each colour is made of: required
    shapes: [
      { is: 'board', key: 'w', from: [-8, 10.5, -3], to: [8, 10.5, -3], size: [2.9, 1], repeat: { count: 3, step: [0, 0, 3] } },
      { is: 'board', key: 'w', from: [6.5, 0, 3.4], to: [6.2, 10, 3.2], size: [1.2, 1.2], end: [1.7, 1.7], mirror: 'xz' },
    ],
  },
}
```

Materials: `wood`, `painted`, `bark`, `stone`, `brick`, `plaster`, `clay`, `cloth`, `linen` (fine thread: ribbon, muslin), `leather`, `wicker`, `paper`, `wax`, `iron`, `enamel`, `peel` (pored rind: an orange, a lemon), `flame` (fire: it shines by day as well), `plain`, and, each kind drawn separately, `brass` and `steel`, `glaze`, `glass`.

| Shape | Fields |
|---|---|
| `board` (board, beam, leg) | `from`, `to` (the grain runs along it), `size: [width, thickness]` (width is level; along x for an upright one), `end` (the size at `to`), `roll` (degrees), `bend` (how far its middle is bent), `edge`, `uneven` (0: machine-made) |
| `turned` (anything round) | `at`, `along`, `profile: [[radius, along the axis], …]` up the outside and down the inside, `smooth`, `edge`, `sides`, `flat`, `oval: [across, up]`, `ribs: { count, depth }` (`count: 1`: one crease down its front), `over` |
| `tube` (handle, wire, branch) | `path`, `r` (one radius, or several along it), `smooth` (default `true`), `closed`, `sides`, `over` |
| `cushion` | `at` (middle of its underside), `size: [width, height, depth]`, `corner`, `puff`, `dent`, `piping` (a palette letter), `turn` |
| `sheet` (cloth, paper) | `strips: 'aba'`, `corners` (top left, top right, bottom right, bottom left, from outside), `sag`, `folds: { count, depth }`, `scallop`, `curl` (per corner), `thickness`, `rows`, `face` (a picture all over its outside) |
| `leaf` | `at`, `length`, `width`, `yaw`, `rise`, `curl`, `cup`, `outline`: `blade`, `leaf`, `petal`, `heart`; `over` |
| `panel` (sign, door, plate) | `at` (the outline's 0, 0), `size: [width, height]` with `round` (one number, or bottom left, bottom right, top right, top left), or `outline` counterclockwise; `thick`, `edge`, `grain`, `turn`, `face` (a picture), `margin` |
| `group` | `at`, `turn` (degrees), `shapes` |

Every shape but `group` takes `tone`, and every one but `group` and `sheet` a palette letter, `key`. Any shape takes `mirror: 'x' | 'z' | 'xz'`, `repeat: { count, step, turn, about }` and `needs: 'my_mod:note'` (the picture it comes with, see below).

- `over: { key, from, to, side? }` on `turned`, `tube` and `leaf`: a second colour that comes in along the shape, none before `from`, all of it by `to` (0: its start, 1: its end; both may lie beyond them). `side` (degrees, 0: the front, 90: the right) keeps it to one side, as a blush on a peach. The material stays that of `key`.
- `dye: 'c'`: the letters a dye colours. Without it, all but metal and glass. In the `palette` of an item or an entity `'own'` instead of a colour keeps the model's.
- `parts: { door: { at, turn, on, shapes } }`: pieces that move. `at` is the hinge and the shapes are counted **from it**; `turn` is how it stands at rest; `on` hangs it on a part written before it. Turn it with `api.render.views.turn(entity, 'door', x, y, z)` in radians; `turn(entity, null)` puts everything back.
- `cut: { door: { outline, level, from, to, hinge, open, hole, hollow } }`: the same for a model from a file (`mesh`): a piece is cut out of it along a convex outline (voxels from where it stands; seen from the front, or from above when `level`). `open` is how far it turns, `hole: { deep, wall, floor, glow, sill, mouth }` is what is seen behind it. The game opens pieces named `door…` for whoever goes in, and `lid` of a storage piece. `mesh.shutters: true` says that the last boxes of the mesh are shutters: they shut at night.
- `face: 'my_mod:sign'` shows an entry of the `drawings` registry: `{ id, size: [w, h], ink: [{ d: 'M0 0L9 9', fill, line, width, at, turn, scale }, { text, at, size, color, turn }] }`, in pixels, about 12 to a voxel. Instead of the ink, or under it, there can be a picture file: `content/drawings/<name>.png` fills the whole `size` of the drawing `my_mod:<name>`, which needs its entry in `drawings.json5` all the same. An entity's `palette` can swap pictures: `{ 'my_mod:sign': 'my_mod:other' }`. An empty string takes the picture away, and with it every shape that `needs` it: a note comes off a board. In its icon a thing with a picture is turned to whoever looks.

A piece's light at night is `glow: { color, size, x, y, z, flicker }`; `x`, `y`, `z` say where in the thing it is (blocks from the middle of its foot, the front to `+z`; 0, 1, 0 by default).

A piece of furniture (`decor:pieces`) can bring parts to life by itself with `moves: { lantern: { as: 'sway' } }`: `sway` swings in the wind (and hangs still indoors), `fire` licks like a flame, `hour` and `minute` are hands that follow the game's time (`shows`: the hour they are drawn at, `0` by default). Only the pieces nearest to the camera swing (`moving` in the settings of `decor`); clocks always go.

#### Faces and builds

Any character from a file can be built differently without a model of its own, by fields of the entity's `model`:

- `build: { height, head, girth }`: how tall, how large a head, how stout (1: as in the file). Speed, jump and doors stay as they are.
- `face: { eyes, lashes, browThick, browArch, browTilt, browColor }`: the size of the eyes the game draws, lashes to an eye (0…4), and the brows' thickness, arch, tilt (−1…1, above 0 frowns) and colour (not on everyone, see below).
- `marks: [{ id: 'core:heart', color: '#e2455c', strength: 0.9, side: 'right' }]`: what is drawn on its cheeks, eight at the most; `side` (`left`, `right`, `both`) says where a mark of one cheek lies, its own left if it does not. The game has `core:blush`, `core:pale` (takes the blush out of the picture), `core:freckles`, `core:mole`, `core:heart`, `core:star`, `core:flower`, `core:stripes` and `core:whiskers`.

Numbers are held within `render.characters.build` of the engine's settings (`F2`); `api.render.models.buildLimits(id)` tells how far one model goes, and `skinned.girth: { least, most }` narrows it where hands or a bag would go into the body sooner than into others'; a mark there is not, or a colour that is none, is left out.

Your own mark is an entry of `marks` (`content/marks.json5`): `{ id: 'my_mod:bolt', on: 'cheek', color: '#f4bd3a', shape: [{ area: [[0, 0.3], [-0.15, 0], [0.1, 0]] }] }`. A shape is `{ dot: [x, y], r: [across, up], turn }`, `{ line: [[x, y], …], wide: [at its start, at its end] }` or `{ area: [[x, y], …], round }`. They are measured by the face: 1 is from its middle to an eye, 0, 0 is the middle of the cheek, `x` goes to the ear and `y` up; `at` moves all of it. `on: 'cheeks'` (the default) draws both, one turned round. `soft` is how far its edge fades, `strength` how much of it there is, and the colour `'skin'` is that of the skin or fur under it. Such a mark (`core:pale`) lies on skin; in fur it would be seen as a patch and is left out, unless the model says `skinned.eyes.pale: true`. `stands` (0…1) is how much darker a mark in its own colour is than what it lies on, or lighter where that is dark: freckles are seen on any skin and in fur. `name` is what the atelier calls it (without one it is not offered there); colours for marks are entries `kind: 'color'`, `channel: 'mark'` of `wardrobe:options`. The game finds the cheek by the eyes and the mouth; where it is wrong on a head of yours, say `skinned.eyes.cheek: [x, y]` in the file's units.

`api.render.models.faceAllows(id)` says what of a model's face can be another: `{ eyes, lashes, brows, marks, pale }`. Do not offer the rest, the game leaves it out. Nobody gets a second pair of brows: others can be had where the game draws them (`skinned.eyes.brow.color`), where the picture has none (`brow.own: true`), and where they are flat and the model says what to paint over them (`brow.under: '#6d4a30'`, the colour round them, dyed with it). Brows modelled on the face would stay as bumps, so they keep their shape; their colour can be another if the model names them in `surfaces` with `dye: 'b'` (undyed, they go with the hair).

A patch can be sewn on the clothes of a character whose model says where: `skinned.patches: { chestPatch: [x, y, half its width], backPatch: […] }` in the file's units, `x` to its own left, on even cloth without fur. The patch is a patterned cloth in the entity's `clothing` under the same name: `clothing: { chestPatch: { quality: 'patterned', color: '#a8323c', pattern: 'hearts' } }`. Any patterned cloth may have `size: 'small' | 'large'`, its pattern smaller or larger than usual (a patch always shows it whole). Colours for patches are entries `kind: 'color'`, `channel: 'patch'` of `wardrobe:options`.

A thing to put on in the atelier is an entry `kind: 'thing'` of `wardrobe:options`: its `slot` (see `WEAR`) and its `model`. A hat that is over all of the top of the head says `covers: true` in its own model: buns and ears with a `tuck` (in `skinned.soft` of their wearer) go under it.

#### Plants

`plant` grows a model from round stalks, leaves and fruit, and it sways in the wind. It needs no `layers`: with them the model is drawn in blocks on Low graphics, without them as a simpler copy of the same plant. Lengths are voxels as for `made`; angles are radians.

```json5
{
  id: 'my_mod:plant_radish', scale: 0.0625,
  palette: { m: '#bd8d63', l: '#74a94f', f: '#d8456b', w: '#fff1ea' },
  plant: {
    mounds: [{ key: 'm', r: 5.6, high: 0.8 }],
    fruits: [{ key: 'f', at: [0, -0.6, 0], profile: [[0, 0], [1.2, 0.8], [1.4, 1.8], [0.3, 2.8], [0, 2.8]], over: { key: 'w', from: 0.4, to: 0.1 }, rests: true }],
    whorls: [{ key: 'l', at: [0, 2, 0], count: 6, rise: 1.1, curl: -0.8, length: 4, width: 1.4, outline: 'leaf' }],
  },
}
```

| Field | What it is | Its own fields |
|---|---|---|
| `stalks` | stems, sticks | `through: [[x, y, z, radius], …]` |
| `whorls` | leaves or petals round a point | `at`, `count`, `out`, `turn`, `rise`, `curl`, `length`, `width`, `cup`, `outline` (`blade`, `leaf`, `petal`, `heart`), `rows`, `cols`, `root`, `tip` (brightness), `vary` |
| `fruits` | fruit, root, cob | `at`, `along`, `profile: [[radius, along the axis], …]` (a smooth curve), `oval`, `ribs: { count, depth }`, `grains: { rows, around, high }`, `seeds: { key, count, size }`, `over: { key, from, to }`, `streaks: { key, count }`, `lumpy`, `tone`, `rows`, `sides` |
| `mounds` | a heap of loose earth | `at`, `r`, `high`, `lumps`, `clods` |
| `balls` | hearts and buds | `at`, `r: [across, up]` |

`shine` (0 to 1) on stalks, whorls and fruits: 0.2 is a waxy leaf, 0.5 a tomato. `rests: true` keeps the wind from bending that piece, `still: true` the whole plant. The letter `m` of a crop is its earth: the farm recolours it when dry or watered.

### Recipes

| Field | Default | Meaning |
|---|---|---|
| `item` or `piece` | | what it makes: an item or a piece of furniture |
| `count` | `1` | how many |
| `ingredients` | required | list of `{ item, count }` or `{ tag: '#…', count }` |
| `learned` | `'start'` | `'start'`: known from the beginning; `'card'`: learned from a recipe card |
| `cardPrice` | `500` | price of the card |

### Villagers' lines

| Field | Meaning |
|---|---|
| `topic` | when it is said: `hello`, `greet`, `chat`, `bye`, `gift_love`… |
| `lines` | variants; one is picked |
| `personality`, `villager` | who says it (anyone, if left out) |
| `when` | conditions: `hours: [from, to]`, `weather: 'rain'` or `'dry'`, `seasons`, `minHearts`, `maxHearts`, `mood` |

A line may contain `{name}`, `{phrase}`, `{player}`, `{other}` and `{item}`, and may start with a face: `[joy]`, `[happy]`, `[sad]`, `[worried]`, `[angry]`, `[surprised]`, `[sleepy]`, `[love]`, `[shy]`, `[thinking]`, `[wink]`.

## Tags

In data and code that *look for* a tag, write it with `#`: `{ tag: '#core:fruits' }`. Where you *put* something in a tag, leave the `#` out.

| Tag | What is in it |
|---|---|
| `core:fruits` | fruit: can be eaten, sells at fruit prices |
| `kitchen:dishes`, `kitchen:drinks` | other food |
| `core:materials` | crafting materials |
| `core:tools`, `core:shovels`, `core:axes`, `core:nets`, `core:rods`, `core:watering_cans` | tools |
| `garden:flowers` | flowers |
| `collection:fish`, `collection:bugs`, `collection:fossils`, `collection:minerals` | finds |
| `decor:pieces` | furniture |
| `core:ground`, `core:grassland`, `core:beach`, `core:rock`, `core:flora_soil` | blocks: ground, open grass, beach sand, natural rock (no shovel digs it), soil where flowers grow |

## Code

`main.js` is an ordinary ES module and needs no build step. Its default export is `definePlugin({…})`, or a list of them. A plugin's id must be the mod's id, or start with it: `my_mod_extra`.

You can import `@sdk` and your own files by relative path (`./lib/honey.js`). Nothing else can be imported, npm packages included.

| Field | Meaning |
|---|---|
| `id` | plugin id |
| `dependsOn` | must be there, loads first |
| `optionalDependsOn` | loads first if it is there |
| `setup(api)` | register everything here |
| `start(api)` | runs once content and saves are loaded; spawn things here |

In `start`, check `api.save.loaded`: in a loaded game your entities are already there.

With `// @ts-check` on the first line, editors complete and check the API as you type, and `npm run typecheck` covers mods.

### What `@sdk` exports

| | |
|---|---|
| Basics | `definePlugin`, `z` (zod), `JSON5`, `SDK_VERSION`, `deepMerge`, `downloadFile` |
| Interface | `h`, `Fragment`, `ui`, `signal`, `computed`, `effect`, `batch`, `useSignal`, `useComputed`, `useState`, `useEffect`, `useMemo`, `useRef`, `useCallback`, `UI_PATTERNS` |
| Texts and voices | `t`, `tn`, `phrase`, `formatNumber`, `formatLongDate(date)` (the day in full, two words of a line), `formatTime(date)`,`sayDay`, `sayDays`, `localeTag`, `locale`, `registerStrings`, `voiceBlip`, `voiceLine` |
| Ingredients | `matches`, `have`, `plan`, `tally` |
| Deeds | `api.deeds.did(kind, { actor, id, of, count, facts })` tells what somebody did; `api.deeds.on(fn)` hears every plugin's deeds at once, `api.deeds.fits(deed, params)` says whether a deed is what a task asks for (`tag`, `ids`, `place`, or a fact by name), `api.deeds.byPlayer(deed)` whether the player did it. Daily tasks, stories, festivals and the lighthouse count deeds, so a mod's activity counts in all of them: tell `mymod:dance` and give a task `track: 'mymod:dance'`. The game's kinds: `catch`, `pick`, `craft`, `cook`, `sell`, `buy`, `talk`, `gift`, `help`, `donate`, `harvest`, and the engine's `interact`, `open`, `visit`. A mod's kinds carry its id |
| Chance | `api.random()` for what happens on the island (who moves in, what drops): the plugin's own row of numbers from the island's seed, saved with it, with `pick`, `chance`, `range`, `int`. `pickDaily` (same choice all day), `hash01`, `jitter`, `seededRandom(seed)` (the same row of numbers for the same seed), `daySeed(seed, day)`. `Math.random` only for what decorates a frame |
| The land as it is drawn | `bankLean` (the shape of the banks as `render.terrain` sets it), `bankRun` (an empty record of a bank at one place: its top, its foot, the edge of the turf, the way it faces), `bankOut` (how far such a bank leans out of its blocks at a height, at the world's x, z), `clearOfLand` (how far a point is from the land; below 0 it is inside) |
| Plants you draw yourself | `leafSheet` (the vertices and normals of a blade of grass, a leaf, a petal), `stalk` (a round stem) |
| Places and paths | `findPath`, `lineWalkable`, `PlaceFinder`, `PLACE_KINDS`, `islandMap`, `nearDrop`, `ringSearch`, `regrow` (a square plot grown in place), `regrowPlot` (the same for a plot that is not square) |
| Water | `waterCharacter` (where water is still and where it flows), `waterCharacterSteps` (the same in small steps, to spread over frames), `sampleWaterFlow` (the current's direction and strength at a point) |
| Finishes | `Dye`, `FinishSchema`, `ClothSchema` (a finish of clothes: its pattern can be small or large), `FinishMaterials`, `qualities`, `sameFinish`, `finishBackground`, `dyePalette`; `WEAR`: the slots of what a skinned character wears, each with the letter of the palette that colours it; `PATCHES`: where a patch can be sewn on its clothes, if the model says where that is (`skinned.patches: { chestPatch: [x, y, half its width] }`, the file's units) — the names of its cloth in `clothing`; `colorGap(a, b)`: how far apart two colours look, 0 the same, 1 black and white |
| Faces | `MOST_LASHES`, `MOST_MARKS`: how many lashes to an eye, how many marks on a face there can be |
| Faces | `restingEyes()` (a calm face as `api.render.models.eachEyes` takes it) |
| Drawn patterns | A pattern of the player's own is a grid of `PATTERN_GRID` × `PATTERN_GRID` cells kept in its id (`own:…`): `encodePattern(cells)`, `decodePattern(id)`, `isOwnPattern(id)`; `patternUrl(pattern, color)` is the tile of any pattern as a CSS `url(…)` |
| Camera | `VIEW_MODES` (`top`, `level`, `eye`), `nextView(mode)`; `api.render.camera.view` reads the view and sets it |
| Gamepad | `PAD_CONFIRM`, `PAD_BACK` |
| Glances | `GLANCE_REACH`: nobody glances at anyone further off than so many blocks |
| Late bodies | `WAITS_FOR_BODY`: a move waits so many seconds for the file of whoever makes it |

## API

The parts you'll use most. The complete, commented list is in [`src/engine/plugins/api/`](../../src/engine/plugins/api), one file per domain.

### Content and entities

| | |
|---|---|
| `api.registry(name)` | `get`, `all`, `register`, `modify`, `tagged('#ns:tag')`, `onChange` |
| `api.createRegistry('my_mod:things', schema)` | a registry other mods can fill |
| `api.entities.spawn(prefab, components)` / `despawn(entity)` | create or remove an entity |
| `api.entities.query('player', 'transform')` | entities that have these components: a live list (`for…of`, `size`, `first`, `onAdded`, `onRemoved`) |
| `api.entities.player()` | the player's entity, with where it stands; `undefined` before an island is entered. Free to ask every frame |
| `api.entities.set(e, name, value)` / `unset(e, name)` / `has(e)` | give an entity a component (checked by its schema), take one away, ask whether the entity is still there |
| `api.components.define(name, schema, { version, migrations })` | declare a component; it is saved with its entity and upgraded like saved data |
| `api.interactions` | ask or perform what can be done at a cell |
| Action tags | An entry of `interactions` may carry `tags`; other plugins know an action by its tag, never by its id, so a mod's action with the same tag counts the same. The game's tags: `core:digs`, `core:holes`, `core:hole_fills`, `core:lifts`, `core:net_swings`, `core:weeding`, `core:flower_watering`, `core:tree_shakes`, `core:placing`, `core:paving` |
| Extension points for mods | A crop of your own: an entry of `farm:crops` under your id (`mymod:radish` is picked as `mymod:radish`, sown from `mymod:seeds_radish`; any number of stages in `stageDays`; the hook `farm:grows` for a growth rule of its own). A villager's activity: an entry of `villagers:activities` (`{ id, place(ctx) }`), named in a schedule by its id. A ground tool: the service `landscaping:ground` (`job`, `work`, `reason`) works a cell by the shovel's rules |

### Time and logic

| | |
|---|---|
| `api.events.on(name, fn)` / `emit` | events |
| `api.hooks.tap(name, fn)` | hooks |
| `api.systems.add({ id, phase, after, before, run })` | run something every tick (`input`, `preUpdate`, `update`, `postUpdate`) or frame (`frame`, then `render`); `after` and `before` name systems of the same phase it must follow or precede |
| `api.time.hour`, `season`, `dayIndex`, `now()` | the game's clock |
| `api.time.seasonOn(dayIndex)` | the season of any day: for yesterday and the days one was away (`season` is today's) |
| `api.time.sunHour` | the hour of light: what the clock would read if the sun rose at 6 and set at 18 — for what follows the sun (stars, fireflies, dusk colours) |
| `api.render.weather.set({ snowfall })` | how hard it snows (0…1): the footprints in the snow fill up sooner. Everyone with a `biped` leaves them; there is nothing to call |
| `api.render.weather.daylight({ sunrise, sunset } \| null)` | when the sun comes up and goes down by the clock; `null` for the engine's own hours |
| `api.render.weather.lean(x, z, rotY, y, out)` | how far the wind has a plant over at `y` blocks up it, so that what sits on it goes along |
| `api.render.warmUp(seconds?)` | gets what you have just put on the island ready to be drawn, before the camera goes there |
| `api.render.rehearse(root, models?)` | gets a room ready to be drawn while the player is still outside: its lamps make every shader program in it another one; `rooms:kit.rehearse(spec, furniture)` does it from a room's description |
| `scenes:play.play(id, opts)` | a cutscene. It waits for the end of the one playing now; `interrupt: true` skips that one (up to SDK 3 it always did). Resolves to `{ skipped, how }`, `how` being `played`, `skipped`, `interrupted` (by another scene) or `failed`. Skipping does not wait for a long `run` action, nor does it stop it |
| `scenes:play.tell({ topic, teller, script, key, order, facts, vars, stage })` | news for the player, told once they are free. All that one teller has to say is one scene (`scenes:told`; the event `scenes:started` names its `scripts`). `facts`: `what` it is about, `done`, and the `place` the camera shows. Give rewards before, not after |
| `villagers:bond.hold(id, on, at?)`, `put(id, cell?)` | for scenes: a neighbour stays where they are, facing the player or `at`; is put on a cell at once, out of bed if need be (without a cell: before their own door) |
| `cutscene:talk.show(place \| null)`, `away` | in the middle of a conversation: the speaker points, and the camera flies to `{ x, y, z, reach, height, front, bothWays }` (`bothWays`: from behind it looks as good); `null` brings it back |
| `biped` action `point` | the arm out at something |
| `projects:stages` `did`, `projects:projects` `what`, `before` | how a stage and a project are named when several are told of at once |
| `api.time.claim(key)` | `true` only the first time; for one-time and daily rewards |
| `api.config.define(schema)` | settings |
| `api.save.register({ version, save, load, migrations, schema })` | saved data; `migrations[n]` upgrades version n to n + 1 |
| `api.commands.register({ name, description, run })` | a console command |

Common events: `session:created` (a new island), `session:started` (any island is ready), `time:hour`, `time:day`, `time:season`, `interaction:performed`, `world:blockChanged`, `interior:changed`, `place:opened` (the player sees where they are), `models:changed` (make anew what you made of models yourself).

Common hooks: `movement:speed`, `movement:blocked`, `place:blocked`, `world:pick` (which cell a point of the ground under the pointer means; `passed` lists the empty cells the ray went through), `interaction:resolve`, `world:beforeSetBlock`, `entity:beforeSpawn`, `light:adjust`, `interior:way` (somebody sets out for a room: how many seconds the way is seen before the screen is covered).

### World

| | |
|---|---|
| `api.world.getBlock(x, y, z)` / `setBlock(x, y, z, id)` | read and change blocks |
| `api.world.surfaceY(x, z)` | height of the ground |
| `api.placement.find({ x, z }, spec)` | a free place near a point, away from buildings and edges |
| `api.placement.keep(id, cells)` | no building the game places goes to these cells while there is room elsewhere (`null`: no longer) |
| `api.walk.path(from, spec)` | a walkable route |
| `api.render.models.voxel(id)`, `add(object)`, `three` | draw your own three.js objects |
| `api.render.models.voxel(id, { weather, far })` | `weather: true`: snow, rain and lamplight fall on it as on an entity outdoors; `far: true`: the light copy of a `made` model, for a building seen from far away |
| `api.render.models.dissolve(thing, share)` | draw so much of a thing in the scene (1 all, 0 none), the rest gone in fine holes: a wall or a roof before the player. Call it when the share changes, not every frame |
| `api.render.models.eachEyes(fn)` | the eyes and mouth of characters from files: `pose` has `brow` (−1…1), `round` (a mouth like an "o", 0…1) and `curve` (−1 sad … 1 smiling) besides the lids, the look and `talk`; `height` is how high the eyes are. The model says where they are: `skinned.eyes` and `skinned.mouth: { at, wide, drawn, color, lip, cat }` — with `drawn` the game draws the shut mouth too, on bare skin; a beak has `bends: { wide, by }` instead: its ends go up and down. Drawn eyes may have an `iris` with a `pupil`, `lashes`, and `brow: { over, high, color }`; without `lid` the lids are of what the picture has there |
| `api.render.models.readyToDissolve(thing)` | makes, in the background, the look with holes that `dissolve(thing, share)` uses; resolves when it can begin without a stutter |
| `api.render.models.skinned(view).head(turn, up)` | turn a character's head (degrees); `null` lets it go |
| `api.render.models.skinned(view).slide(on)` / `.tire(share)` | the feet slide along with the body (a skid) / a slouching, tired walk (0…1) |
| `api.render.models.character(id, { palette?, clothing?, head?, build?, marks?, face? })` | a character (a model with `skinned`) as an object, empty until its file is there; `models.skinned(obj)` plays its moves. In a room give it to `views.place`; else call its `update(dt)` each frame and `dispose()` at the end |
| `api.render.models.breadth(model)` | how much room a character takes as it stands (half, blocks): `side` with its arms, `front` before and behind it — `skinned.wide` in its model; the player goes round it that far off |
| `api.render.models.headsFor(id)` | the characters whose heads this body takes with no seam (`skinned.heads` in its model; both need `skinned.neck`, which `tools/models/neck_ring.mjs` prints): put one on with `model.head`, or `models.character(id, { head })` |
| `api.render.models.faceAllows(id)` | what of its face can be another: `{ eyes, lashes, brows, marks, pale }`, or null for what is no character ([above](#faces-and-builds)) |
| `api.render.models.buildLimits(id)` | how far its build and face go: `{ height, head, girth, eyes, browThick, browArch, browTilt }`, each `{ least, most }`; null for what is no character |
| `api.render.camera.shot(seconds)` | a shot of your own: `target`, `zoom`, `pitch`, `yaw`, `clip`; `indoors: true` cuts away what is near in a room too, `clear` is how far to each side of the focus (blocks) crowns open |
| `api.render.weather.dryUnder({ x0, z0, x1, z1, top } \| null)` | under a roof of glass: neither snow nor rain on what stands there lower than `top`. One place on the island; the snow on the ground is `snow:cover`'s |
| `api.services.find('meadow:cover')?.cleared(id, cells \| null)` | no wild grass or flowers in these cells of the island (`x + z · sizeX`), a set under your own name: a bed, boards, anything that lies there and blocks nobody. `null` brings back what grew |
| `api.render.views.place(who, { radius, opacity })` | a character (from `models.character`) that is an object of your room and no entity: the engine plays its moves, puts its feet on the ground, draws the shade under it and changes its file with the graphics (so ask `models.skinned(who)` anew each frame). Returns how to take it away for good |
| `api.render.views.turn(entity, part, x, y, z)` | turn a part of a [made thing](#made-things) about its hinge (radians), kept until changed; `turn(entity, null)` puts all of them back |
| `api.render.models.still(things, { material? })` | many things that never move, drawn as one. A thing's `paint` gives all of it one colour (the shape of one that is not here yet); `material` is your own for all of them, with the attribute `thing` (its number) at every corner |
| `api.render.models.together([{ object, paint?, shadow? }])` | the same for things on bones: `object` is what `rig` gave you. It stays in the scene and you move its bones as before; `obj.userData.dispose()` when you are done |
| `api.render.models.solid(model)` | the faces of a thing (`Solid`: corners in blocks, three to a triangle), to find places on it: how thick a trunk is, where a flower ends |
| `api.render.ground.shade(x, y, z, radius, opacity)` | a soft round shadow for this frame, under a small thing that is no entity |

A fish's model has `fish` instead of `layers`: a body by the outline of its species (`back`, `belly`, `wide` along its length), gills, scales, marks, fins of rays and eyes (`src/engine/models/fish.ts`; `tools/models/fish.py` writes them). A fish of `layers` swims and is caught as well. `models.still(things, { light: true })` and `models.voxel(id, { far: true })` draw its light copy.

An insect's model has `insect` instead of `layers`: hulls, tubes, legs and feelers on bones (`src/engine/models/insect.ts`; `tools/models/insects.py` writes them). Drawn by `models.voxel` it stands still; by `models.rig` every leg has bones of its own (`legR0`, `shinR0`, `footR0`). A rig's part can be `hidden` until you show it (wings under a beetle's cases) and has `turn`, how it is turned at rest. `winged: true` gives the still model the wings of the rig with the same id.

### Interface

| | |
|---|---|
| `api.ui.toast(text, { icon })` | a short message |
| `api.ui.notify(text, { icon })` | a notification on the phone |
| `api.ui.window({ id, title, component, sheet, wide, align, closable })` | a window on a sheet of glass; `open(id)`, `toggle(id)`, `close()`. `sheet`: `'card'` (by default: its title and what the content needs), `'narrow'` (a column), `'full'` (the whole screen); `closable: false`: no way out is shown |
| `api.ui.slot(slot, component)` | something always on screen |
| `api.control.hold('mymod:reason', { hideHud, controls, freeze })` | take the player for a while: hide the HUD, take the controls, carry them; call what it returns to give them back |
| `api.control.free` | nothing has the player (no window, no scene, no hold): the time to start something of your own |
| `api.render.camera.room({ x0, z0, x1, z1, y0, y1 })` | the room to keep in the picture (world blocks, floor to wall top): a small one fills it and stands still, a big one is followed as far as its edges. Returns the undo. `rooms:kit` calls it for you |
| `api.interiors.define(id, { backdrop })` | what is behind a closed room: keys `{ t, top, bottom, glow }` by the hour of light (the engine's `interior.backdrop` by default) |
| `api.interiors.define(id, { zoom })` | how near one comes into the room (never farther out than it fills the picture; by default the engine's `interior.minZoom` … `hallZoom`) |
| service `cutscene:talk.conversation(window, who, frame?, front?, tops?)` | a window that is a talk in close-up, filmed from where both faces are seen; `front`: where a desk looks (degrees), so that nobody is filmed from behind it; `tops(x, z)`: how high what stands on the floor reaches, for the camera to look over; `frame(shot, aspect)` sets the shot yourself (`x y z yaw pitch zoom clip`) |
| service `characters:pose` | `set(entity, 'seated' \| 'rowing' \| 'seatedWave' \| 'seatedWaveL' \| 'writing' \| null)`; `gaze(entity, point \| null \| undefined)`: what the eyes follow (`null`: nobody; `undefined`: the player when near, as by themselves); `habits(entity, { tempo, moves } \| null)`: what they do more or less than others with nothing to do (`{ tempo: 2, moves: { yawn: 0 } }`: twice as often, and never a yawn). Gestures of someone seated are played from the seat |
| service `visitors:people.busy(id)` | is this person of the story wanted elsewhere now (told to stay, walking, a scene playing; one who only walks off where the player no longer is, is not) |
| service `visitors:people.look(id)` | how one of the story looks (a `model`), for `api.ui.portrait` |
| service `minimap:island` | `picture()`: the island drawn; `land()`: its cells (`x z w d height kind land`), also from inside a room |
| `api.render.camera.shot(seconds, { clip })` | a shot over the usual view; write its `target`, `yaw`, `pitch`, `zoom` to move it, `end(seconds)` to give the view back. Shots stack |
| `api.ui.itemIcon(id, px)`, `modelIcon(id, px)`, `itemView(id)` | an item's picture, a model's picture (a house), and an item to be turned about (null: it has no model) |
| `api.interiors.enter(id, actor, at, out)` | go into a room; `out`: where on the island one comes out of it (else where one went in) |
| `api.input.action(name, keys, label)` / `on(action, fn)` | keys |
| `api.audio.play(id, { at, volume })` | a sound |
| `api.fx.burst(id, { x, y, z })` | particles |

Slots: `screen`, `hud.top`, `hud.topLeft`, `hud.topRight`, `hud.center`, `hud.bottomLeft`, `hud.bottom`, `hud.bottomRight`, `hud.dock`, `hud.time`, and `menu` for the Esc menu.

A window that is a list, with what one looks at beside it:

```js
const Goods = () => {
  const [at, setAt] = useState(0)
  ui.useActions([{ button: 'go', label: 'Buy' }, { button: 'x', label: 'Like', key: 'KeyF', run: () => like(goods[at]) }])
  return h(Fragment, null, [
    h(ui.Frame, null, h(ui.List, { label: 'Goods' }, goods.map((g, i) =>
      h(ui.Row, { icon: h(ui.Icon, { name: 'gift', size: 28 }), name: g.name, end: h(ui.Coins, { value: g.price }), chosen: i === at, onChoose: () => setAt(i), onUse: () => buy(g) })))),
    h(ui.Frame, { sunk: true }, h(ui.Look, { picture: h(ui.Icon, { name: 'gift', size: 200 }), name: goods[at].name, text: goods[at].about })),
  ])
}
api.ui.window({ id: 'mymod:goods', title: 'Goods', sheet: 'full', component: Goods })
```

- Sheets: `Heading`, `Frame` (`sunk`, `flush`, `grow`), `Columns` (frames under a heading), `List` of `Row` (`note`, `mark`, `end`, `value` 0…1 with `count`), `Tiles` (`width`, `columns`) of `Tile`, `Look` (`beside`: the picture beside its words), `Meter`, `Progress` (a meter with its name, count and note), `Steps` (`of`: `label`, `note`, `state`), `Note` (`icon`), `Badge`, `Empty`; `Press` (`icon`, `name`, `note`, `end`, `lit`, `tall`) — a row of a menu that acts at once. `Heading` takes an `end` (tabs, what one has to spend). The pointer or the focus chooses a row or a tile (`onChoose`), a press uses it (`onUse`).
- More of a sheet: `Head title` (the line it begins with, tabs or a wallet at its end), `Stepper` (`value`, `min`, `max`, `label`, `onChange`), `Needs` of `Need` (`icon`, `name`, `have`, `need`), `Swatches` of `Swatch` (`paint`: any CSS background, `name`, `chosen`, `onPick`), `Thing finish` (a picture on its paint). What stands inside a `Look` keeps its height, the picture takes the rest.
- A thing turned by hand: `const turn = ui.useTurn()`, `h(ui.Turntable, { view: () => api.ui.itemView(id), turn, label }, stillPicture)` and `{ button: 'pad', label: 'Turn', ...turn.by }` among the actions. The still picture is shown while the model comes, and for a thing without one.
- Forms: `Field` (`label`, `hint`, `stack`, `group`) round an input, a checkbox, a range or `Modes`; `Scroll` for the part that scrolls and `Foot` for the buttons under it. `Button`: main by default, `secondary`, `danger`, `tab`.
- For reading and collecting: `Head` (`title`, its tabs as children: the first line of a 'full' sheet), `Reading` (`picture`, `name`, `note`, `text`, `sign`; a `Gift` as a child), `Step` (`state` 'done' | 'now' | 'later', `mark`, `name`, `note`, `value`, `count`; steps may stand in a step), `Finds` (`items` of `{ id, picture, name? }`: without a name only the outline), `Facts` (`items` of `[icon, words]`), `Strip` (a year or a day in one line), `Said` (`face`, `name`, `text`: a line spoken on the sheet), `Side` (frames one under another in a column), `Face` (a portrait).
- `Waiting` is a whole 'narrow' window of things that wait to be taken (`title`, `things`, `action`, `onTake`, `icon`, `empty`). `useChosen(things)` gives `[chosen, choose]` and goes on to the next one when the chosen one is gone.
- A window's `sheet`, `align` and `back` (what the way out is called when `onBack` goes a step back) may be getters that read a signal.
- `api.ui.portrait(model, px)` draws head and shoulders of a character; a neighbour's comes from `villagers:bond.portrait(id, px)`.
- Actions under the sheet, `ui.useActions`: `go` (B, Enter), `y`, `x` with a `key` and `run`, `start` for what ends it all, `pad` with `turn(dir)` (the d-pad, PageUp and PageDown; `false` leaves that way to the choice), `arrows: true` when there is nothing to choose between (the arrows and the stick turn it too), `look(x, y, dt)` for the right stick; `back` names where the way back leads now: a step back inside the window, its `run` or the window's `onBack`. What stands over the island without a window (a mode of its own, like the camera) draws the same strip itself: `Acts list onBack`.
- Pictures: `Icon name size`, `Coins value`; an `icon` field anywhere (a registry, a toast, a phone app) takes the name of one, an address or an emoji, and `AnyIcon value` shows it. `Picture api item icon color size` is a thing's own picture, or the icon on a field of its colour (`Sign`) when there is no such thing; `Drawing api id width` one of the `drawings`; `api.ui.modelIcon(ref, px)` a model that is no item. `Words` puts our pictures into a text instead of its emoji.

Components in `ui`: `Button`, `Pill`, `Key`, `Grid`, `ItemSlot`, `Cell` (a large cell of the pockets: `chosen`, `held`, `carried`, `onChoose`, `onClick`, `onSecond`), `GlassPill`, `AsyncIcon`, `Dialogue`, `Choices`, `Modes`, `DockButton`, `Quiet`, `Tabs` (a row of `Button tab` on one line that scrolls sideways when it does not fit), `Hearts`, `Under` (things under someone's words), `Picks` of `Pick` and `Dabs` (choices put on as soon as pressed: pictures, colours). `Dialogue` takes `about` (beside the name) and `next` (the line goes on); an answer of `Choices` is `[words, run, icon?]`. `api.ui.portrait(model, { px, of })` gives the address of a character's portrait (`of`: `face`, `features`, `bust`, `whole`, `legs`, `back`). `ui.useSlotDrag({ onMove, onOut })` returns `cell(box, index, filled)` — props that let things be dragged between cells with a mouse or a finger (`drag` on `Cell`, `ItemSlot`, `DockButton`); `moveCell` moves, merges or swaps the stacks.

### Services

Get one with `api.services.get(name)`, and put the plugin that provides it (the part before the colon) in `dependsOn`. A service of a plugin that may be missing (`optionalDependsOn`) is looked for with `api.services.find(name)`, which gives `undefined` when it is not there: `api.services.find('weather:forecast')?.current()`. The same goes for its registries: `api.findRegistry('daily:sections')?.register({ … })`. What you add stays there when that plugin reloads, and it does not matter which of the two loads first. Ask for an optional plugin's service when you need it, not once at load: a plugin that took one while loading is reloaded together with its provider.

| | |
|---|---|
| `items:inventory` | `give`, `add` (returns how many didn't fit), `remove`, `count`, `held` |
| `economy:wallet` | money: `bells`, `add(n)`, `spend(n)` |
| `economy:market` | the day's prices: `sellPrice(item)` |
| `emotes:show` | `show(entity, 'emotes:joy')`, `say(entity, 'Hi!')` |
| `faces:control` | faces: `show(who, 'joy', seconds)`, `talk(who, on)`, `letter(who, i, text)` (the lips take the form of the letter; without letters they move by themselves), `listen(who, on)` (mouth shut), `look(who, at)` |
| `cutscene:talk` | a talk as a close-up: `conversation(windowId, () => who)`; from `ui.Dialogue`, `line(text, speaker?)`, `typing(on, speaker?)` and, in `onBlip`, `letter(i, text)`. Without a speaker it is whom the player talks to |

The [plugin guide](../05-plugins.md) covers the rest, in Russian.

## Rooms

A room is a world of its own (`api.interiors`). Its blocks are invisible; the `rooms:kit` service draws the walls, floor, windows and lamps over them. Closed rooms are flat and stay in the picture by themselves. The player can't zoom out farther than the room fills the picture.

```ts
const shell = api.services.get('rooms:kit').build({
  box: { x0, z0, w: 12, d: 10 }, floorY: 9, height: 3, doors, windows, look,
  lamps: [{ x, z }],
  night: { ambient: 1.6, warm: 0.5 },
  mood: { color: '#5f9fd0', tint: 0.5, ambient: 0.7, sun: 0.3 },
  dressing: { set: 'my_mod:office', level: 1, pools: [[6, 5, 3, 1]], tops: [[4, 3, 8, 4, 1.05]] },
})
```

| Field | What it does |
|---|---|
| `night` | light after dark: how bright, how far it turns to the lamps' colour. Every room has some without it |
| `mood` | the room's own air at any hour: a dim blue aquarium, a warm glasshouse |
| `dressing` | sets of `rooms:dressing`, up to a level (`shell.dress(level)` changes it); `light`: its lanterns; `pools`: painted lamplight `[x, z, radius, strength]`; `tops`: what it falls on besides the floor |
| `tent` | `{ cloth: [stripe, between], ground? }`: cloth on poles instead of walls, over the same cells |

An entry of `rooms.dressing.json5`: `{ id, set, model, wall?, at, lamp?, stays?, palette?, level?, flat? }`. With a `wall`, `at` is `[along it, height, out from it, degrees, size]`, counted from the room's corner; without one, `[x, height, z, …]`. A wall's things go out of sight with it, except for those that `stays`.

`shell.low(side)` says whether that wall is cut low before the camera now: hide what stands tall against it.

The museum's halls are data too: a plan in `museum:layouts` (`cases`, `behind`, `doors`), what a case looks like in `museum:stands` (a tank, a meadow, a dig, a cabinet; the fields are in the heads of the files in `content/museum/`). A new fish, insect or fossil finds its own place there.

The hook `decor:fits` (`{ piece, x, y, z, w }`) says whether a piece has room where it is being put. A piece higher than 1.15 blocks says so in `tall`.

## Saves and safety

- **A broken mod doesn't break the game.** It is skipped, and the Mods screen says why.
- **If a start with mods never finishes,** the next one runs without them. Fix or switch off the mod, then click **Применить** (Apply).
- **Saves remember which mods were used.** If a mod is removed, its items stay in the save and return with it.
- **An installed copy wins** over a folder in `mods/` with the same id.
- **SDK version.** Additions don't change it. It goes up when something is removed or renamed, and the game won't load a mod made for a newer SDK than its own. Version 2 grouped `api.render` by concern — `models`, `views`, `ground`, `weather`, `water`, `lights` (so `voxelModel` became `models.voxel`, `setCover` became `weather.set`, `lamp` became `lights.add`) — and took the game's own fish and pier helpers out of `@sdk`. Version 3 replaced `migrate(data, from)` with a chain of steps (`migrations: { 1: fn, 2: fn }`), gave components `version` and `migrations`, and the game no longer loads a mod with code made for an older SDK. Everything a mod creates that others see or a save keeps is named `modid:…` — the events it emits, its services, windows, rooms, ground layers, `time.claim` keys and components (`beehives:state`); a renamed component lists its old names in `was`. It also replaced `api.render.ground.mask(kind, map)` with layers: `api.render.ground.layer(id, { map, paint?, snow?, dry?, bare? })` puts a map of the island (a byte per column) on the ground and says what it does there — is drawn as a block (`paint: { block, on, color }`), thins or clears the snow (`snow: { thin }`, `snow: { clear: true }`), keeps the rain off (`dry`), lets no plant root (`bare`); `layerChanged(id)` after writing into the map, `layer(id, null)` takes it away. There is room for four layers, the game uses three (`trails:wear`, `weather:shelter`, `snow:cleared`), and one layer at a time can be painted. In version 4 `api.ui.toggleCalendar` and the type `WindowPattern` are gone, the registry `shop:dressing` is `rooms:dressing`, and `ground.flatten(cells)` became `ground.flatten(id, cells, over?)`: each plugin keeps a set of cells of its own under its own name (`modid:…`, `null` takes it away) and no longer wipes another's; `over` is how far above the ground one stands on what you draw there (boards). `ground.lift(x, z, y)` given `y` is for one who walks: beside boards it is the step up onto them; without `y` it is for a thing or a plant on the ground itself. New with it: the block field `decking: { boards }` — the block is drawn as boards on beams in its `color`, and the ground runs on level under it; the service `decking:boards` (`build(…)` — boards of your own made the same way, `dyes`, `dyed`); `snow:cover.swept(id, cells)` — cells kept swept; `SNOW_STAYS` in the `defines` of a `weather: true` material — the share of the snow that lies at a point. Version 5 has no characters made of voxels: a person or an animal is a model with `skinned` and nothing else. In `model`, instead of `{ shape: 'rig', ref: 'core:chibi', skin: 'my_mod:fox', parts, scale: 1 / 12 }` write `{ shape: 'skinned', ref: 'my_mod:fox', palette, clothing, wear, face, scale: 1 }`; `scale` is how many times as tall as the model's own height (it was counted in twelfths). `skin` is gone from `model` and from `api.render.models.rig`: use `models.character(id, …)`; `models.breadth(model)` goes by `ref`. The parts are gone too: the rig `core:chibi`, the heads, hair and clothes made of voxels (`core:chibi_…`, `villagers:head_…`, `wardrobe:top_…`), the cloths `core:denim`, `core:tweed` and `core:corduroy`, the fields `fur` and `face` of a model, `clothing` and `face` in `models.rig`, and `api.render.models.eachFace` (eyes and mouths are `eachEyes`). `skin` is required in `villagers:villagers` and `events:guests` (an entry without it is refused, with an error in the console); `head`, `anatomy` and `outfit` of villagers and `head`, `parts` and `colors` of guests are gone, and what a villager carries is `prop`. In `villagers:outfits` one field `wrap` (a scarf) stands for `parts`, and the outfits made of voxel clothes (`villagers:outfit_postman`, `…_baker` and others) are gone: five scarves are left. People in the settings of `visitors` and `onboarding` have `name`, `skin` and habits only, and the shop has no `keeperScale`. Saves are brought up to date by themselves. Mods made for SDK 4 still load, but characters of theirs on the rig have to be written anew: the console names each of them once (`skin`, `parts`).

## Troubleshooting

Look in two places: **Моды** (Mods) on the title screen, where errors appear under the mod's name, and the console (`` ` ``).

| Problem | Likely cause |
|---|---|
| The mod isn't in the list | `mod.json5` is missing or invalid, or its `id` differs from the folder's name. The browser's console says which |
| The mod is listed but does nothing | It is switched off, or you haven't clicked **Применить** (Apply) |
| `id «…» занят самой игрой` | The id belongs to the game; choose another |
| `нужен «…» — его нет или он выключен` | Something in `dependsOn` is missing or switched off; check the spelling |
| `мод сделан для SDK …` | The mod needs a newer version of the game |
| `нет реестра «…»` | The content file's name doesn't match a registry; compare it with `registries` |
| `можно импортировать только '@sdk' и свои файлы` | An import that is neither `@sdk` nor a relative path |
| `нет export default definePlugin(…)` | `main.js` has no default export |
| `id плагина «…» должен быть…` | The plugin's id must be the mod's id or start with it |
| A patch has no effect | The result didn't pass the schema, so the original was kept; or the id is wrong |
| Changes to a folder aren't picked up | An installed copy with the same id is used instead; remove it under Моды |
| All mods are suddenly off | The last start didn't finish, so the game started without mods |

Still stuck? Switch on [`mods/beehives`](../../mods/beehives/main.js) and compare, or [open an issue](https://github.com/HeyDokshin/compulsive-living-inc/issues).
