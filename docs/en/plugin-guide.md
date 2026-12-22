# Write a plugin

A plugin adds a mechanic to the game itself. If you want something to share without changing the game, [make a mod](modding-getting-started.md) instead: it uses the same API.

Here we build **Doorstep**: every few days, a neighbour leaves the player an apple. It is small, but has the parts most plugins need: settings, text in two languages, saved data, a console command and a test.

You need the game running from source; see [Getting started](getting-started.md).

## 1. The logic

Keep decisions in plain functions. They are easy to test and need nothing from the game.

`src/plugins/doorstep/schedule.ts`

```ts
/** Is a gift due today? `last` is the day of the previous one, or null before the first. */
export function giftDue(today: number, last: number | null, every: number): boolean {
  return last === null || today - last >= every
}
```

## 2. The text

Every text needs Russian and English.

`src/plugins/doorstep/strings.ts`

```ts
import { registerStrings } from '@sdk'

registerStrings('ru', { 'doorstep.gift': 'Кто-то из соседей оставил вам подарок' })
registerStrings('en', { 'doorstep.gift': 'A neighbour left you a gift' })
```

## 3. The plugin

`src/plugins/doorstep/index.ts`

```ts
/** Doorstep gifts: every few days a neighbour leaves the player something. */
import { definePlugin, t, z } from '@sdk'
import { giftDue } from './schedule'
import './strings'

const Config = z.object({
  /** Days between gifts. */
  every: z.number().int().min(1).max(30).default(3).meta({ step: 1 }),
  item: z.string().default('core:apple'),
  count: z.number().int().min(1).max(20).default(1).meta({ step: 1 }),
})

export default definePlugin({
  id: 'doorstep',
  version: '0.1.0',
  description: 'Gifts from neighbours every few days',
  dependsOn: ['items'],

  setup(api) {
    const cfg = api.config.define(Config)
    let last: number | null = null

    api.save.register<{ last: number | null }>({
      version: 1,
      save: () => ({ last }),
      load: (data) => void (last = data.last),
    })

    const leaveGift = (): boolean => {
      const player = [...api.entities.world.with('player', 'transform')][0]
      if (!player) return false
      api.services.get('items:inventory').give(player, cfg.item, cfg.count)
      api.ui.toast(t('doorstep.gift'))
      return true
    }

    api.events.on('time:day', ({ dayIndex, catchUp, back }) => {
      // skip days being caught up after a break, and a clock that was set back
      if (catchUp || back || !giftDue(dayIndex, last, cfg.every)) return
      if (leaveGift()) last = dayIndex
    })

    api.commands.register({
      name: 'doorstep',
      description: 'Leave a gift now',
      run: () => (leaveGift() ? 'gift left' : 'no player'),
    })
  },
})
```

What each part does:

- **`api.config.define`** declares the settings and their defaults. They appear in the `F2` panel, and `cfg` always holds the current values.
- **`api.save.register`** stores the plugin's own data in the island's save.
- **`api.services.get('items:inventory')`** uses another plugin's service. That is why `items` is in `dependsOn`. `give` puts the item on the ground if the pockets are full.
- **`api.events.on('time:day')`** runs when a new day begins. After a break it fires once for each missed day, with `catchUp` true for all but the last.

Everything registered through `api` is removed by itself when the plugin reloads. For anything else, such as a listener on `window`, pass a cleanup function to `api.onDispose`.

## 4. Try it

There is nothing to register: the game finds the folder. With `npm run dev` running, start an island, open the console with `` ` `` and type:

```
doorstep
config doorstep every 1
day
```

The first command leaves a gift at once. The other two make gifts daily and jump to the next morning.

## 5. Test it

`fakeGame` runs a plugin without a browser or a real island.

`tests/plugins/doorstep/doorstep.test.ts`

```ts
import { describe, expect, it } from 'vitest'
import doorstep from '../../../src/plugins/doorstep'
import { giftDue } from '../../../src/plugins/doorstep/schedule'
import { fakeGame } from '../../helpers/fakeApi'

describe('doorstep', () => {
  it('a gift is due at first, then every few days', () => {
    expect(giftDue(10, null, 3)).toBe(true)
    expect(giftDue(12, 10, 3)).toBe(false)
    expect(giftDue(13, 10, 3)).toBe(true)
  })

  it('leaves an apple on the right mornings', () => {
    const g = fakeGame()
    const given: string[] = []
    g.services['items:inventory'] = { give: (_who: unknown, id: string) => void given.push(id) }
    g.player(5)
    g.load(doorstep)
    for (const day of [101, 102, 103, 104]) g.day(day)
    expect(given).toEqual(['core:apple', 'core:apple'])
  })
})
```

```bash
npx vitest run tests/plugins/doorstep
npm run typecheck
npm run lint
```

## Growing it

| To… | Use | Look at |
|---|---|---|
| react to the action key | `api.registry('interactions')` | `weeds` |
| run code every tick or frame | `api.systems.add` | `motes` |
| keep things on the island | `api.components.define`, `api.entities.spawn` | `weeds` |
| let content files fill your lists | `api.createRegistry` | `garden` |
| change another plugin's outcome | `api.hooks.tap` | `weeds` |
| open a window | `api.ui.window` | `daily` |
| offer something to other plugins | `api.services.provide` | `items` |

The [API section](modding-reference.md#api) of the modding reference lists the whole API.

## Before you open a pull request

- The plugin imports only `@sdk` and its own files.
- Balance numbers are in the config, not in the code.
- If the shape of saved data changed, raise `version` and add a step to `migrations`.
- `npm run check` passes.

Then follow [Contributing](contributing.md#pull-requests).
