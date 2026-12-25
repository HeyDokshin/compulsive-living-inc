# Modding cookbook

Short, complete answers to "how do I…". New to modding? [Start here](modding-getting-started.md).

In these examples the mod's id is `my_mod`. JavaScript snippets go inside `setup(api)`:

```js
// main.js
// @ts-check
import { definePlugin, h, registerStrings, signal, t, ui, z } from '@sdk'

export default definePlugin({
  id: 'my_mod',
  dependsOn: ['items', 'decor'],
  setup(api) {
    // snippets go here
  },
})
```

**Data only:** [game settings](#change-a-game-setting) · [furniture](#add-furniture-you-can-craft) · [sound](#add-a-sound)
**Code:** [interaction](#add-an-interaction) · [entity data](#remember-something-on-an-entity) · [mod data](#save-your-mods-own-data) · [HUD and windows](#show-a-window) · [hooks](#change-how-something-works) · [translation](#translate-your-mod)

## Change a game setting

A file in `config/` named after a plugin overrides its settings. This makes the player faster:

```json5
// config/player.json5
{ walkSpeed: 3.5, runSpeed: 5 }
```

To find names and values, open the `F2` panel or type `config player` in the console.

## Add furniture you can craft

Each variant of a piece becomes an item of its own: here, `my_mod:stool_oak` and `my_mod:stool_mint`.

```json5
// content/decor.pieces.json5
[
  {
    id: 'my_mod:stool',
    name: 'Stool',
    model: 'my_mod:stool',
    price: 320,
    variants: [
      { id: 'oak', name: 'oak', palette: { s: '#c98f5a' } },
      { id: 'mint', name: 'mint', palette: { s: '#a8dcc8' } },
    ],
  },
]
```

```json5
// content/models.json5
[
  {
    id: 'my_mod:stool',
    palette: { s: '#c98f5a', l: '#7a5236' },
    layers: [
      ['l....l', '......', '......', '......', '......', 'l....l'],
      ['l....l', '......', '......', '......', '......', 'l....l'],
      ['l....l', '......', '......', '......', '......', 'l....l'],
      ['ssssss', 'ssssss', 'ssssss', 'ssssss', 'ssssss', 'ssssss'],
    ],
  },
]
```

```json5
// content/crafting.recipes.json5
[{ id: 'my_mod:stool', piece: 'my_mod:stool', ingredients: [{ item: 'core:wood', count: 3 }], learned: 'start' }]
```

Use `piece` for furniture and `item` for ordinary items. Useful fields of a piece: `layer` (`floor`, `rug`, `top` for tabletops, `wall`), `indoor: true`, and `glow` for lamps.

## Add a sound

Sounds are synthesized from layers, so you need no audio files:

```json5
// content/sounds.json5
[
  {
    id: 'my_mod:boop',
    pitchJitter: 0.1,
    layers: [{ wave: 'sine', freq: 600, freqEnd: 900, duration: 0.08, gain: 0.2 }],
  },
]
```

Play it with `api.audio.play('my_mod:boop')`, or name it in an interaction's `sound`.

## Add an interaction

An interaction is a rule: with this tool, on this target, do this. This one lets you pat the [stool above](#add-furniture-you-can-craft) with empty hands:

```js
api.registry('interactions').register({
  id: 'my_mod:pat',
  tool: null, // empty hands
  entity: 'decor', // the target must have this component
  button: 'secondary',
  priority: 5,
  label: 'Pat',
  sound: 'my_mod:boop',
  anim: 'pickup',
  when: (ctx) => ctx.target?.decor?.piece === 'my_mod:stool',
  run: () => {
    api.ui.toast('Good stool.')
  },
})
```

- `tool` is an item id, a `#tag`, `null` for empty hands, or left out for anything.
- The target is an `entity` (a component's name) or a `block` (an id or `#tag`).
- The highest `priority` whose `when` agrees wins.
- `button: 'secondary'` makes it the lesser choice, offered next to the main one.
- Return `false` from `run` if nothing happened.

## Remember something on an entity

Declare a component. The engine saves it with the entity:

```js
// A mod's component is named after the mod: `my_mod:pats`.
const PATS = 'my_mod:pats'
api.components.define(PATS, z.object({ count: z.number().int().min(0) }))

/** @param {import('@sdk').Entity} thing */
const pat = (thing) => {
  if (thing[PATS]) thing[PATS].count++
  else api.entities.set(thing, PATS, { count: 1 })
}
```

Call it from the interaction above with `run: (ctx) => { if (ctx.target) pat(ctx.target) }`.

Tell the type checker about the component in a `types.d.ts` next to `main.js`. The game doesn't read this file.

```ts
// types.d.ts
import '@sdk'

declare module '@sdk' {
  interface Components {
    'my_mod:pats'?: { count: number }
  }
}
```

## Save your mod's own data

For data that doesn't belong to an entity:

```js
let visits = 0

api.save.register({
  version: 1,
  save: () => ({ visits }),
  load: (data) => {
    visits = data.visits
  },
})

api.events.on('session:started', () => {
  visits++
})
```

When you change the shape of the data, raise `version` and add a step to `migrations`: `migrations: { 1: (old) => ({ ...old, visits: 0 }) }` turns version 1 into version 2, and version 3 will add `2: …`. The game refuses a version that has no step. A component changes the same way: `api.components.define('my_mod:pats', schema, { version: 2, migrations: { 1: … } })`. Without it, players lose what your mod had stored.

## Show a window

Mods have no build step, so build the interface with `h` in place of JSX: `h('p', {}, 'text')` for HTML tags, and `h(ui.Button, { children: 'text' })` for the game's components. A signal redraws whatever reads it:

```js
const clicks = signal(0)

api.ui.window({
  id: 'my_mod:counter',
  title: 'Counter',
  component: () => h('div', {}, h('p', {}, `Clicked ${clicks.value} times`), h(ui.Button, { onClick: () => clicks.value++, children: 'Click' })),
})

const key = api.input.action('open', ['KeyJ'], 'Counter')
api.input.on(key, () => api.ui.toggle('my_mod:counter'))

api.ui.slot('hud.topRight', () => h(ui.Pill, { children: `🖱️ ${clicks.value}` }))
```

The label given to `api.input.action` lets players rebind the key in the settings. HUD slots are listed in the [reference](modding-reference.md#interface).

## Change how something works

Events tell you that something happened. Hooks let you change it before it does. This one speeds up walking in the evening:

```js
api.hooks.tap('movement:speed', (speed) => (api.time.hour >= 18 ? speed * 1.2 : speed))
```

Always return a value. The `ctx` argument has the details: here, the entity and its gait.

## Translate your mod

The game has two languages, `ru` and `en`. Register your texts for both and read them with `t`:

```js
registerStrings('en', { 'my_mod.hello': 'Hello, {name}!' })
registerStrings('ru', { 'my_mod.hello': 'Привет, {name}!' })

api.events.on('session:started', () => api.ui.toast(t('my_mod.hello', { name: api.session.player })))
```

Most screens also pass names from content through `t`, using the text itself as the key. So you can translate an item's name like this:

```js
registerStrings('en', { Stool: 'Stool' })
registerStrings('ru', { Stool: 'Табуретка' })
```

Register both languages. A text missing in English falls back to the Russian one.

Do not translate a name before you register it: it would keep the language the island was started in. If a name is made of parts, or stands for a key, register it as a `phrase`. It is put together again in the language of the moment each time it is shown:

```js
api.registry('items').register({ id: 'my_mod:soup', name: phrase(() => t('my_mod.soup.of', { what: t('my_mod.pea') })) })
```

A line with a number in it needs the right form of the word. Give each form its own key and read the line with `tn`; `{n}` is the number, written the way the language writes it:

```js
registerStrings('en', { 'my_mod.days.one': '{n} day', 'my_mod.days.other': '{n} days' })
registerStrings('ru', { 'my_mod.days.one': '{n} день', 'my_mod.days.few': '{n} дня', 'my_mod.days.many': '{n} дней' })

tn('my_mod.days', 3) // "3 days" · "3 дня"
```

For a number on its own use `formatNumber(12500)` ("12,500" · "12 500"), and for dates pass `localeTag()` to `toLocaleDateString`.
