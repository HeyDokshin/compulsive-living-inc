# Getting started

How to run the game from source, build it and look inside it while it runs. If you only want to play, see the [README](../../README.md#play).

## Set up

You need Node.js 26 or newer (the version is in `.nvmrc`).

```bash
git clone https://github.com/HeyDokshin/compulsive-living-inc.git
cd compulsive-living-inc
npm install
npm run dev
```

Open http://localhost:5173 and choose a new island.

The game starts in Russian. To switch to English, open **Настройки** (Settings) → **Интерфейс** (Interface) → **English**. Some parts are Russian in both languages: the Mods screen, the content editor and the developer console's messages. These guides give the Russian label and its meaning wherever you need one.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | development server with hot reload |
| `npm run build` | type check, then build `dist/index.html` (one file) and `dist/web/` (the site) |
| `npm run play` | build, then open the result (macOS) |
| `npm run app` | build `dist/Compulsive Living.app` (macOS 13+, needs Xcode Command Line Tools) |
| `npm run mod -- new <id> "Name"` | start a mod in `mods/<id>` |
| `npm run mod -- pack <id>` | pack a mod into `dist/mods/<id>.zip` |
| `npm run typecheck` | check types, including mods |
| `npm test` | unit tests |
| `npm run lint` | oxlint: errors, layer rules, import cycles |
| `npm run check` | lint, formatting, types and unit tests |

`npm run build` puts the code, workers and content into one HTML file. It opens with a double click, without a server, and you can send it to someone as it is.

The macOS app uses the system WebKit and keeps its own saves, separate from the browser's.

## Controls

| Keyboard and mouse | Gamepad button | Action |
|---|---|---|
| `W A S D` / arrows | left stick, d-pad | walk |
| left click | | walk to a cell and act on it; hold to sneak after the cursor |
| `Space`, or double click | `0` (press) | run |
| `E` / `Enter` | `1` | act on the cell in front of you; hold to sneak |
| `F` | `2` | pick up |
| `G` | | drop what you hold |
| `R` | `5` (`4` goes back) | next tool |
| `1` … `9` | | take a tool from the dock |
| `I` / `Tab` | `3` | pockets |
| `B` | | encyclopedia |
| `C` | | appearance |
| `M` | `8` | map |
| `Q` | `6` | phone |
| `T` | `10` | emotes |
| `V` | `11` | big shovel: raise or lower ground |
| `H` | | light, curtains, walls and floor of your house (only inside it; with a gamepad it is an app of the phone) |
| drag with the right button | right stick | turn the camera freely, and tilt it |
| `Z` / `X` | | turn the camera to the next of its four views |
| `PageUp` / `PageDown` | | tilt the camera |
| `Y` | `7` | change the view: from above, level, first person |
| mouse wheel | | zoom |
| `Esc` | `9` | close a window, or open the menu |

In first person a browser gives the mouse to the picture, and it looks around by itself; a right click gives the cursor back and takes the mouse again. In the Mac app hold the right button and drag.

Gamepad numbers follow the browser's standard layout, where `0` is the bottom face button. Most actions can be rebound in Settings → Controls.

On a touch screen, tap to walk or act, hold to sneak, pinch to zoom, twist two fingers to turn the camera and slide two fingers up or down to tilt it.

## Developer tools

These work in every build, including the released game.

| Key | Tool |
|---|---|
| `` ` `` | console |
| `F2` | settings panel: every number of the engine, plugins and mods, live |
| `F4` | content editor |

In development, **save** in the `F2` panel writes your values to `config/<id>.json5`.

### Useful console commands

| Command | What it does |
|---|---|
| `help` | list all commands |
| `give core:apple 5` | put items in your pockets |
| `items #core:fruits` | list items, all or by tag |
| `day` / `day 3` | jump to 7:00, one or three days ahead |
| `time 18:30` | set the clock |
| `weather` | show the weather; `weather <id>` fixes it, `weather auto` lets go |
| `tp spawn` / `tp 40 40` | move the player |
| `registries` / `registries items` | list registries, or the entries of one |
| `config player` | show a plugin's settings |
| `config player walkSpeed 5` | change one |
| `plugins` | list plugins and whether they loaded |
| `reload <plugin>` / `reload content` | reload a plugin or all content |

In the browser's own developer tools, the running game is available as `game`.

## Next

- [Project structure](project-structure.md): what each folder holds
- [Start modding](modding-getting-started.md)
- [Write a plugin](plugin-guide.md)
- [Architecture](architecture.md)
- [Contributing](contributing.md)
