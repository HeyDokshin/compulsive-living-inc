# Project structure

Where everything lives, and where to put something new. For how the parts work together, see [Architecture](architecture.md).

**Contents:** [top level](#top-level) · [engine](#engine) · [plugins](#plugins) · [content and config](#content-and-config) · [tests](#tests) · [tools](#tools) · [GitHub workflows](#github-workflows) · [where do I put it?](#where-do-i-put-it)

## Top level

| Path | What it holds |
|---|---|
| `src/engine/` | loop, world, rendering, input, saves; knows nothing about the game's mechanics |
| `src/sdk/` | the public API, imported as `@sdk` by plugins and mods |
| `src/shared/` | game code several plugins share, imported as `@shared/<module>`; not part of the SDK |
| `src/plugins/` | every mechanic, one folder each |
| `src/main.ts` | finds the plugins and starts the game |
| `src/dataFiles.ts` | collects the files of `content/`, `config/` and `mods/` |
| `content/` | items, recipes, villagers, dialogue and models as data |
| `config/` | overrides for default settings |
| `mods/` | mods; [`beehives`](../../mods/beehives) is a worked example |
| `tests/` | unit, browser and GitHub-only tests |
| `changes/` | what each unreleased pull request changes; becomes `CHANGELOG.md` |
| `tools/` | scripts for mods, builds, releases, measurements and models |
| `docs/` | [design notes](../README.md); English guides in `docs/en/` |

`dist/` is made by `npm run build` and is not in git: `dist/index.html` is the whole game in one file, `dist/web/` is the same game for the site, with its models beside the page.

## Engine

Folders in `src/engine/`, by what they do.

**Core**

| Folder | Job |
|---|---|
| `loop` | the game loop and the system scheduler |
| `ecs` | entities and components |
| `events` | the event bus and hooks |
| `registry` | content registries and tags |
| `plugins` | loading plugins, and the `api` object they receive |
| `mods` | finding, checking and running mods |
| `content`, `config` | reading data files and settings |
| `engineConfig` | the engine's own settings and their defaults, one schema per file |
| `save` | save format, storage and migrations |
| `time` | clock, calendar and seasons |
| `deeds` | what somebody did (a catch, a gift, a talk), told to every plugin |
| `control` | who holds the player's controls: a scene, a photo, a window |
| `headless` | the game without a screen, for tests |
| `util` | small shared helpers |

**World**

| Folder | Job |
|---|---|
| `world` | blocks, generation, placement, paths, rooms, meshing |
| `interact` | which action applies to what is in front of the player |
| `items` | item and recipe definitions |
| `input` | keyboard, mouse, touch and gamepad |

**Picture and sound**

| Folder | Job |
|---|---|
| `render` | renderer, camera, light, water, post-processing |
| `models` | voxel, smooth and skinned models |
| `materials` | generated surface textures |
| `fx` | particles |
| `assets` | reads the game's binary files when they are first needed |
| `audio` | sounds and music |

**Interface**

| Folder | Job |
|---|---|
| `ui` | windows and shared components |
| `session` | title screen, menu, settings, starting and loading an island |
| `i18n` | Russian and English text |
| `debug` | console, `F2` panel, profiler |

The core folders, `world`, `interact` and `input` may not import three.js. The linter checks this.

## Plugins

The game picks up every folder in `src/plugins/` that has an `index.ts` or `index.tsx`. There is no list to update.

| Area | Plugins |
|---|---|
| Player and items | `player` `characters` `wardrobe` `emotes` `items` `tools` `energy` `storage` `ladder` `push` |
| Land and nature | `terrain` `water` `boulders` `nature` `flora` `meadow` `garden` `farm` `weeds` `trails` `landscaping` `decking` `piers` `drifts` |
| Sky and seasons | `weather` `sky` `night` `seasons` `snow` `puffs` `motes` `ambience` |
| Finding things | `fishing` `bugs` `minerals` `treasure` `bottles` `balloons` `collection` `museum` |
| Home and making | `decor` `house` `doors` `rooms` `crafting` `workshops` `kitchen` `patterns` |
| Trade and mail | `economy` `shop` `mail` |
| Neighbours and stories | `villagers` `stories` `visitors` `scenes` `cutscene` `faces` `voices` `quests` `lighthouse` `onboarding` `administration` |
| Events and trips | `calendar` `events` `festivals` `projects` `expeditions` `daily` `rating` |
| Interface | `hud` `minimap` `phone` `editor` |

Most plugins follow the same pattern:

| File | Purpose |
|---|---|
| `index.ts` / `index.tsx` | the plugin: config schema, systems, interactions |
| `strings.ts` | its text in Russian and English |
| `growth.ts`, `logic.ts`, `route.ts`… | pure logic, tested without a running game |
| `ui.tsx` and similar | its windows |

A comment at the top of `index` explains what the plugin does. Good ones to read first are `weeds` (small and complete), `garden` (driven by data) and `farm` (logic kept apart).

## Content and config

`content/<pack>/` is usually named after the plugin that uses it. The last part of a file name before `.json5` is the registry it fills:

| File | Registry |
|---|---|
| `content/items/items.json5` | `items` |
| `content/items/models.json5` | `models` |
| `content/garden/garden.species.json5` | `garden:species` |
| `content/villagers/villagers.lines.json5` | `villagers:lines` |

`config/engine.json5` and `config/world.json5` override engine and world settings. A plugin's defaults are in its own config schema; add `config/<plugin>.json5` only to override them.

## Tests

| Path | What it tests | Command |
|---|---|---|
| `tests/plugins/<id>/` | a plugin and its pure modules, without a browser | `npx vitest run tests/plugins/farm` |
| `tests/engine/<area>/` | engine modules, by the folders of `src/engine/` | `npx vitest run tests/engine/save` |
| `tests/integration/` | several plugins together; save migrations | `npx vitest run tests/integration` |
| `tests/architecture/` | the rules: layers, plugin dependencies, file size, SDK exports, links in docs | `npx vitest run tests/architecture` |
| `tests/tools/` | the scripts in `tools/` | |
| `tests/e2e/` | the built game in a real browser | `npm run e2e:smoke` |
| `tests/ci/` | slow walks, on GitHub only | `npm run e2e:ci` |
| `tests/helpers/` | shared helpers; `fakeApi.ts` runs a plugin without the game | |

On GitHub a walk that fails gets one more try; one that passes only then is named in the run's summary. To refresh `tests/e2e/durations.json`, download the `e2e-*` artifacts of a green run and pass their `report.json` files to `node tools/e2e-shares.mjs --record`.

## Tools

| Path | Use |
|---|---|
| `tools/mod.mjs` | `npm run mod`: create and pack mods |
| `tools/desktop/` | `npm run app`: the macOS app |
| `tools/m1.sh` | `npm run m1 -- check`, `-- e2e`, `-- ci`, `-- build` or any command: runs it on a second Mac over a cable, so this one stays free |
| `tools/profile.mjs` | `npm run profile`: measure performance |
| `tools/frame.mjs` | `npm run m1 -- frame`: how many milliseconds a frame of the island costs on the M1, against the baseline |
| `tools/webgpu.mjs` | `npm run m1 -- node tools/webgpu.mjs`: a wood of the game's trees, its land, plain, with banks or with a shore, in any weather (`--scene land`, `--banks 1`, `--shore 1`, `--season summer+rain+night`), or as many draws as a frame of the game has (`--scene crowd`), drawn by turns through WebGPU, WebGL2 and the renderer of the game |
| `tools/frameReport.mjs` | what `tools/frame.mjs` makes of its numbers: medians, spread, one run against another |
| `tools/shots.mjs` | `npm run shots`: pictures for visual comparison |
| `tools/shots-diff.mjs` | how far apart two folders of shots are, in numbers and as a page |
| `tools/stillClock.mjs` | the clock and the chance of a page being shot: two runs of one build are the same pictures |
| `tools/png.mjs` | PNG files as pixels and back, and how far apart two pictures are |
| `tools/photos.mjs` | takes the photos the festivals' guests and the neighbours give (`content/*/drawings/*.webp`), in the built game |
| `tools/castRows.mjs` | who stands in the `cast-*` rows of `npm run shots` |
| `tools/castScenes.mjs`, `tools/castStage.mjs` | what characters do in its `act-*` pictures, and how they are put there and stepped from moment to moment |
| `tools/castPlaces.mjs` | its pictures of characters where they live: talks, workshops, the museum, the shop, the lighthouse, the boat |
| `tools/shotBodies.mjs` | tells which characters in a picture of `npm run shots` still wait for their files |
| `tools/shotNames.mjs` | tells which names given to `npm run shots -- --only` it has not got |
| `tools/islands.mjs` | the islands of many seeds side by side as maps, made without starting the game |
| `tools/release.mjs` | the release rule: checks that a pull request has a file in `changes/`, and builds the version from those files on `main` |
| `tools/size.mjs` | compares build sizes |
| `tools/size_limit.mjs` | stops a build larger than 100 MB, in a pull request and before publishing |
| `tools/e2e-shares.mjs` | shares the browser tests out among GitHub's runners by how long each takes |
| `tools/untranslated.mjs` | lists Russian text that has no English; `--write` records that there is less of it |
| `tools/modelBlocks.ts` | the two editions of the build: the 3D models at the end of the one-file game's page, or as files beside the page of the site |
| `tools/pwa.ts` | icons and offline copy for the installable web app |
| `tools/icons/` | the logo and the script that makes the app's icons from it |
| `tools/glbInfo.mjs` | what a 3D model file costs once loaded |
| `tools/models/` | Python and Node scripts that make and prepare 3D models |

## GitHub workflows

| File | When | What |
|---|---|---|
| `test.yml` | every push and pull request | checks; on pull requests also the release rule, build, browser tests, old saves and size |
| `publish.yml` | push to `main` | raises the version from `changes/`, then publishes the web version and the release with the one-file game |
| `mac-app.yml` | `publish.yml` starts it; by hand with a tag | builds the macOS app and adds it to that release; the release does not wait for it |
| `nightly.yml` | every night | everything, in Chromium, WebKit and Firefox |
| `security.yml` | pull requests that touch code, `main`, Mondays | known vulnerabilities in packages |

## Where do I put it?

| I want to… | Put it in |
|---|---|
| add an item, recipe or model | `content/<pack>/`, in the file for its registry |
| add a mechanic | a new folder in `src/plugins/`: see [Write a plugin](plugin-guide.md) |
| change a price, chance or speed | the plugin's config schema |
| add text | the plugin's `strings.ts`, in both languages |
| let plugins do something new | the engine (`src/engine/plugins/api/<domain>.ts`), then export it from `src/sdk/index.ts` |
| share game code between two plugins | `src/shared/`, not the SDK |
| change how saved data looks | the plugin's `api.save.register`, with a new version and a step in `migrations` |
| try an idea without touching the game | a mod: [Start modding](modding-getting-started.md) |
