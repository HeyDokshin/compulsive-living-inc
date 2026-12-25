<h1 align="center">
  <img src="src/engine/ui/assets/logo.webp" alt="Compulsive Living" width="520">
</h1>

**English** · [Russian](README.ru.md)

A cosy social sandbox on a voxel island, played in the browser. It runs in real time: gather, fish, catch bugs, fill the museum, furnish your home, shape the island and get to know the neighbours. You can't lose, and nothing punishes you for missing a day.

| | |
|---|---|
| ![The village on a summer morning](docs/images/island-summer.jpg) | ![The same place on an autumn evening](docs/images/island-autumn.jpg) |
| ![The village on a summer night, windows lit](docs/images/island-night.jpg) | ![The village under snow](docs/images/island-winter.jpg) |

**[Play now](https://heydokshin.github.io/compulsive-living-inc/)** · [Make a mod](docs/en/modding-getting-started.md) · [Documentation](docs/en/README.md) · [FAQ](docs/en/faq.md) · [Changelog](CHANGELOG.md)

## What you can do

- **Explore:** fish, catch bugs, dig up fossils and find minerals, then give them to the museum.
- **Grow:** plant crops and fruit trees, and breed flowers for new colours.
- **Build:** craft and furnish, extend your house, lay paths, and dig or raise the ground.
- **Meet the neighbours:** each has a character, a daily routine and a story of their own.
- **Follow the seasons:** real dates bring festivals, snow, falling leaves and different wildlife.
- **Go further:** sail to three islets, restore the old lighthouse and build projects together.
- **Change anything:** the whole game is made of plugins on a public SDK, and mods use that same SDK.

## Play

- **In the browser:** https://heydokshin.github.io/compulsive-living-inc/
- **As an installed app:** use the install button at the bottom of the title screen menu (it appears when your browser supports it), or "Add to Home Screen" in Safari. It then works offline.
- **Download:** get the [latest release](https://github.com/HeyDokshin/compulsive-living-inc/releases/latest). There is a single HTML file that opens with a double click on any system, and a macOS app (unzip it; the first time, right-click → Open). The app is built separately and can join a new release a little later.

The game starts in Russian. To switch, open Settings (the fourth button on the title screen on your first visit), go to the fourth tab, Interface, and pick **English**.

### Basic controls

| Input | Action |
|---|---|
| `W A S D`, arrows or left click | walk |
| `Space` | run |
| `E` | act on the cell in front of you; hold to sneak |
| `Z` / `X`, mouse wheel | turn the camera, zoom |
| `I` | pockets |
| `R` | next tool |
| `Esc` | close a window, or open the menu |

Touch screens and gamepads work too. See the [full list of controls](docs/en/getting-started.md#controls).

## Make a mod

A mod can be a few lines of data or a whole new mechanic. There are three ways in:

- **Without leaving the game:** press `F4`, change something, save.
- **With data files:** add items, recipes, furniture and dialogue in JSON5.
- **With JavaScript:** use the same API as the built-in plugins.

**[Start modding →](docs/en/modding-getting-started.md)** builds a working mod from start to finish.

## Run from source

You need [Node.js](https://nodejs.org) 26 or newer.

```bash
git clone https://github.com/HeyDokshin/compulsive-living-inc.git
cd compulsive-living-inc
npm install
npm run dev
```

Open http://localhost:5173. Plugins, content, configs and mods reload as you save them.

## Project structure

```
src/engine/    main loop, world, rendering, input, saves
src/sdk/       the public API for plugins and mods
src/shared/    game code several plugins share
src/plugins/   every game mechanic, one folder each
content/       items, recipes, villagers and models as data
config/        overrides for default settings
mods/          mods, with a worked example
tests/         unit, browser and GitHub-only tests
tools/         mod command, macOS app, profiling, model tools
docs/          English guides in docs/en, design notes in Russian
```

Each layer uses only the ones below it: content → plugins → SDK → engine. The [project structure guide](docs/en/project-structure.md) covers every folder and where new things go.

### Everyday commands

| Command | What it does |
|---|---|
| `npm run dev` | run the game with live reload |
| `npm run mod -- new my_mod` | create a mod |
| `npm run typecheck` | check types |
| `npm run check` | lint, formatting, types and unit tests |
| `npm run build` | build the single-file game into `dist/` |

## Documentation

| Guide | What it covers |
|---|---|
| [Getting started](docs/en/getting-started.md) | running, building, controls, developer tools |
| [Start modding](docs/en/modding-getting-started.md) | your first mod, step by step |
| [Modding cookbook](docs/en/modding-cookbook.md) | short recipes for common tasks |
| [Modding reference](docs/en/modding-reference.md) | file layout, manifest, registries, API, troubleshooting |
| [Project structure](docs/en/project-structure.md) | every folder, and where new things go |
| [Architecture](docs/en/architecture.md) | how the engine, SDK, plugins and content fit together |
| [Write a plugin](docs/en/plugin-guide.md) | add a mechanic to the game, with a test |
| [Contributing](docs/en/contributing.md) | project rules, tests, pull requests |
| [FAQ](docs/en/faq.md) | saves, mods, performance, common questions |

Design notes and the roadmap, mostly in Russian, are listed in [`docs/`](docs/README.md).

## Get involved

Found a bug or have an idea? [Open an issue](https://github.com/HeyDokshin/compulsive-living-inc/issues). To change the game itself, read [Contributing](docs/en/contributing.md) first.

## Built with

TypeScript, Vite, three.js, miniplex (ECS), Preact and zod.

Weather is real: the game finds your approximate city from your IP address (ipwho.is, geojs.io) and takes the forecast from [Open-Meteo](https://open-meteo.com) (CC BY 4.0, free for non-commercial use). You can turn this off in Settings → Island; the island then makes its own weather.
