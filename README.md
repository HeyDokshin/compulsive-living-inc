# Compulsive Living

**English** · [Russian](README.ru.md)

A cosy social sandbox on a voxel island. It runs in real time: gather, fish, catch bugs, fill the museum, furnish your home, shape the island and get to know the neighbours. You can't lose, and nothing punishes you for missing a day.

The whole game is built from plugins on top of a public SDK, and mods use that same SDK.

## Play

- **In the browser:** https://heydokshin.github.io/compulsive-living-inc/
- **As an installed app:** use the install button at the bottom of the title screen menu (it appears when your browser supports it), or "Add to Home Screen" in Safari. It then works offline.
- **Download:** get the [latest release](https://github.com/HeyDokshin/compulsive-living-inc/releases/latest). There is a macOS app (unzip it; the first time, right-click → Open) and a single HTML file that opens with a double click on any system.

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

## Documentation

| Guide | What it covers |
|---|---|
| [Getting started](docs/en/getting-started.md) | running, building, controls, developer tools |
| [Start modding](docs/en/modding-getting-started.md) | your first mod, step by step |
| [Modding cookbook](docs/en/modding-cookbook.md) | short recipes for common tasks |
| [Modding reference](docs/en/modding-reference.md) | file layout, manifest, registries, API, troubleshooting |
| [Architecture](docs/en/architecture.md) | how the engine, SDK, plugins and content fit together |
| [Contributing](docs/en/contributing.md) | project rules, tests, pull requests |

The design notes, roadmap and detailed plugin guide in [`docs/`](docs/) are in Russian.

## Built with

TypeScript, Vite, three.js, miniplex (ECS), Preact and zod.

Weather is real: the game finds your approximate city from your IP address (ipwho.is, geojs.io) and takes the forecast from [Open-Meteo](https://open-meteo.com) (CC BY 4.0, free for non-commercial use). You can turn this off in Settings → Island; the island then makes its own weather.
