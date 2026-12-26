# Architecture

One rule shapes the project: **every mechanic is a plugin**. Fishing, the shop, villagers and weather all use the public API that mods use. If a plugin needs something the API can't do, the API gets extended first.

This is an overview. The [full notes](../02-architecture.md) are in Russian.

## Layers

```
content/   data: items, recipes, dialogue, models
plugins/   mechanics: fishing, shop, villagers…
sdk/       the public API
shared/    game code several plugins share; not for mods
engine/    loop, entities, world, rendering, saves
```

Each layer may use only the ones below it. The engine knows nothing about fish. Plugins import `@sdk` and never reach into `engine/` or into each other; code two plugins both need lives in `src/shared/` and is imported as `@shared/<module>`. The linter and the tests in `tests/architecture/` enforce this, along with a few more rules: a plugin declares the plugins whose services it uses, and a source file stays under 600 lines.

## Building blocks

**Registries** hold content. Each entry has an id like `core:apple` (namespace, then name) and is checked against a schema when it is added. A file `content/<pack>/items.json5` fills the `items` registry; `content/<pack>/garden.species.json5` fills `garden:species`. Plugins can create registries for others to fill.

**Tags** group entries. A recipe asks for `#core:fruits`, not for apples, so a new fruit works everywhere fruit does.

**Entities** are plain objects made of components such as `transform`, `model` and `blocker`. Components must be serializable, because the engine saves them.

**Systems** run every tick or frame, in this order: `input` → `preUpdate` → `update` → `postUpdate`, then `frame` and `render`. The simulation ticks 20 times a second; `frame` and `render` run once every drawn frame. `frame` is for what happens at the rate of the screen (who steps where, what is due, what sounds); `render` is for how it looks (poses, pictures, what is drawn over them) and sees everything `frame` did. Within a phase systems run in the order they were added; one that needs a place names its neighbours: `after: ['characters:biped']`, `before: ['scenes:gesture']`.

**Events** say that something happened (`time:day`, `interaction:performed`). **Hooks** let plugins change or cancel something about to happen (`movement:speed`, `world:beforeSetBlock`).

**Interactions** are rules of the form "with this tool, on this target, do this". Digging, watering and talking are all entries in one registry, and the highest priority that matches wins.

**Services** are APIs that plugins offer each other. For example, `items:inventory` gives and takes items.

**Configs** hold every balance number. A plugin declares a zod schema with defaults, and the values appear in the `F2` panel. A file in `config/` or in a mod only overrides them.

## A plugin's life

1. The loader sorts plugins by `dependsOn` and `optionalDependsOn`.
2. `setup(api)` registers content, systems, components and UI.
3. Content loads and saved data is restored.
4. `start(api)` runs. Registries are full by now, so entities can be spawned.
5. On unload or hot reload, everything registered through `api` is removed automatically.

A plugin is a folder, `src/plugins/<id>/index.ts`. The game finds it by itself. [Write a plugin](plugin-guide.md) builds one step by step.

## World

- The island is 160 × 160 cells and 32 blocks high, in chunks of 16 × 16 (islands from before 0.94 stay 128 × 128). It is generated from a seed.
- Generation is a list of steps in the `worldgen` registry, run by `order`: plan, shape, rivers, ponds, paths, surface, voxels. The plan decides everything first (outline, hills, water, landmarks, zones); the steps after it build it. Plugins can add, replace or switch off steps.
- Zones (village green, meadow, wood, orchard, wetland, heights, dunes) and landmarks are saved and offered as the `terrain:zones` service.
- Chunk meshes are built in web workers.
- Rooms and expedition islets are separate small worlds. The island waits while the player is in one.

## Saves

Saves live in IndexedDB. A save holds the whole world, all entities and each plugin's own data with a version number. When the shape of a plugin's data changes, its version goes up and a step is added to `migrations`: old data goes through every step in turn. Components of entities have versions the same way. What cannot be read stays in the save untouched, and the player is told.

Data from a missing mod is kept, and comes back when the mod does.

## Logic and rendering

Simulation code does not depend on three.js, so it can be unit tested. Path finding, generation, meshing and the save format live in separate pure modules.

The build must remain one file that works from `file://`. Workers and assets are inlined, and nothing may `fetch` a local path.
