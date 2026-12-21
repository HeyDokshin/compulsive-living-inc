# Start modding

In this guide you'll make **Berry Pie**, a mod that adds a pie you can bake, eat and sell, a neighbour who asks about it, and a fresh pie every morning. The first half is only data. The last part adds a little JavaScript.

## Pick a way to work

| | Best for | You need |
|---|---|---|
| **In-game editor** (`F4`) | changing prices, names, dialogue; copying things | just the game |
| **A folder in `mods/`** | anything, with hot reload | the source code and Node.js 26 |

This guide uses a folder. For the editor, skip to [Modding without files](#modding-without-files).

The game starts in Russian, and the Mods screen and the editor are always in Russian. You'll need these labels:

| Label | Meaning |
|---|---|
| Моды | Mods |
| Установить .zip | Install a .zip |
| Применить | Apply |
| Сохранить | Save |
| Копия | Copy |
| Скачать .zip | Download .zip |

## 1. Create the mod

[Set up the project](getting-started.md#set-up), then run:

```bash
npm run mod -- new berry_pie "Berry Pie"
```

This creates a small working mod:

```
mods/berry_pie/
  mod.json5              name, version, what it depends on
  main.js                code
  content/items.json5    new items
  content/models.json5   what they look like
```

Start the game:

```bash
npm run dev
```

Open http://localhost:5173 and start a new island. Mods in `mods/` are on by default.

Now replace `mod.json5`:

```json5
// mod.json5
{
  id: 'berry_pie',
  name: 'Berry Pie',
  version: '1.0.0',
  author: 'You',
  description: 'A pie you can bake at the workbench.',
  sdk: 2,
  main: 'main.js',
  dependsOn: ['items', 'crafting', 'villagers'],
}
```

The id is also the prefix of everything you add: `berry_pie:pie`. `dependsOn` lists the plugins your mod uses.

## 2. Add an item

Replace the generated files:

```json5
// content/items.json5
{
  entries: [
    {
      id: 'berry_pie:pie',
      name: 'Berry pie',
      description: 'Still warm.',
      stack: 10,
      price: 450,
      model: 'berry_pie:pie',
    },
  ],
}
```

```json5
// content/models.json5
[
  {
    id: 'berry_pie:pie',
    scale: 0.0625,
    palette: { c: '#d9a05b', b: '#8e3b5e', w: '#f3d9a4' },
    layers: [
      ['.cccc.', 'cccccc', 'cccccc', 'cccccc', 'cccccc', '.cccc.'],
      ['.cccc.', 'cbbbbc', 'cbbbbc', 'cbbbbc', 'cbbbbc', '.cccc.'],
      ['......', '..w...', '.wwww.', '..w...', '..w...', '......'],
    ],
  },
]
```

The model is drawn with letters. Each layer is a slice, from the ground up; each string is a row, from back to front. A letter is a colour from `palette`, and `.` is empty.

The generated `main.js` still hands out the old `trinket`, so replace it with an empty plugin for now:

```js
// main.js
// @ts-check
import { definePlugin } from '@sdk'

export default definePlugin({
  id: 'berry_pie',
  setup() {},
})
```

Save the files. The game reloads the mod while it runs. Open the console with `` ` `` and type:

```
give berry_pie:pie 3
```

Press `I` to see the pies in your pockets.

> **Nothing there?** Open Моды (Mods) on the title screen. If the mod has a problem, the reason is written under its name. See also [Troubleshooting](modding-reference.md#troubleshooting).

## 3. Make it food

Food in this game is anything with the right tag. Add a `tags` section next to `entries`:

```json5
// content/items.json5
{
  entries: [
    {
      id: 'berry_pie:pie',
      name: 'Berry pie',
      description: 'Still warm.',
      stack: 10,
      price: 450,
      model: 'berry_pie:pie',
    },
  ],
  tags: {
    'core:fruits': ['berry_pie:pie'],
  },
}
```

The game now treats the pie as a fruit: you can eat it, and it sells at the day's fruit price. You wrote no code for that, because mechanics look for tags instead of particular items. When something should "just work" with your content, look for a tag first.

## 4. Add a recipe

The file name picks the registry. `crafting.recipes.json5` fills `crafting:recipes`:

```json5
// content/crafting.recipes.json5
[
  {
    id: 'berry_pie:pie',
    item: 'berry_pie:pie',
    ingredients: [{ tag: '#core:fruits', count: 3 }],
    learned: 'start',
  },
]
```

`learned: 'start'` means the player already knows it. The pie is now at the workbench and takes any three fruits.

## 5. Change something in the game

`patch` changes entries that aren't yours. Add it to `content/items.json5`, next to `entries` and `tags`:

```json5
  patch: {
    'core:apple': { price: 150 },
  },
```

Only `price` changes; the rest of the apple stays as it was. The game's own files are never touched, so switching the mod off undoes everything.

## 6. Give the neighbours something to say

```json5
// content/villagers.lines.json5
[
  { id: 'berry_pie:chat', topic: 'chat', lines: ['[joy] Do I smell pie, {phrase}?', 'Save me a slice, {player}!'] },
]
```

`{player}` is the player's name and `{phrase}` is the villager's catchphrase. `[joy]` sets the face they make.

## 7. Add code

Now bake a fresh pie every morning. Replace `main.js`:

```js
// main.js
// @ts-check
import { definePlugin, z } from '@sdk'

export default definePlugin({
  id: 'berry_pie',
  dependsOn: ['items'],

  setup(api) {
    const cfg = api.config.define(
      z.object({
        piesPerDay: z.number().int().min(0).max(10).default(1).meta({ label: 'pies per day', step: 1 }),
      }),
    )

    const bake = () => {
      const player = [...api.entities.world.with('player', 'transform')][0]
      if (!player || cfg.piesPerDay === 0) return
      api.services.get('items:inventory').give(player, 'berry_pie:pie', cfg.piesPerDay)
      api.ui.toast('Fresh pie!', { icon: '🥧' })
    }

    api.events.on('time:day', ({ dayIndex, catchUp }) => {
      if (catchUp) return // a day missed while away
      if (api.time.claim(`berry_pie:${dayIndex}`)) bake() // once per day, even if the clock is moved back
    })

    api.commands.register({
      name: 'pie',
      description: 'Bake a pie right now',
      run: () => {
        bake()
        return 'ok'
      },
    })
  },
})
```

What each part does:

- `api.config.define` declares a setting. It appears as a slider in the `F2` panel.
- `api.services.get('items:inventory')` borrows the pockets from the `items` plugin. `give` never loses anything: what doesn't fit lands on the ground.
- `api.events.on('time:day', …)` runs when a new day starts.
- `api.time.claim` answers `true` only once for each key, so changing the date can't be used to get more pies.
- `api.commands.register` adds a console command, which is handy for testing.

Try it: type `pie` in the console, then `day` to jump to the next morning.

You never need to clean up. Everything registered through `api` is removed when the mod reloads or is switched off.

## 8. Share it

```bash
npm run mod -- pack berry_pie
```

This writes `dist/mods/berry_pie.zip`. To install it, a player opens **Моды** (Mods) on the title screen, clicks **Установить .zip** (Install a .zip) or drops the file there, confirms with **Установить** (Install), then clicks **Применить** (Apply).

Before you share a mod:

- try it on a new island and on an existing one;
- run `npm run typecheck`, which checks mods too;
- raise `version` with each release;
- fill in `author` and `description`, because players see them when installing.

> Mods with code can do anything the game's page can. The game warns players about this, so tell them what your mod does, and install such mods only from people you trust.

## Modding without files

1. Start an island and press `F4`.
2. Name your mod and click **Создать** (Create).
3. Pick what to change from the list at the top left, then pick an entry.
4. Edit the fields and click **Сохранить** (Save). You'll see the change at once.
5. To make something new, open a similar entry and click **Копия** (Copy).
6. Click **Скачать .zip** (Download .zip) to share the mod.

For items, **В карманы** (To pockets) gives you one to try. **Текстом** (As text) shows the entry as JSON5, which is a good way to learn the format before you move on to files.

The editor changes data only. To add code, download the .zip and unpack it into `mods/<id>/`.

## Next

- [Cookbook](modding-cookbook.md): furniture, interactions, windows, saved data, translations
- [Reference](modding-reference.md): every file, field and registry
- [`mods/beehives`](../../mods/beehives/main.js): a complete example. It is off by default; switch it on under Моды.
