# 09 · Current-Build Concept Gap Matrix (`v0.55.0`, Medium Preset)

> **Historical snapshot.** This matrix describes v0.55.0 (`a1afdd6`) and has not been redone since. The visual rollout (HEY-69, 0.56–0.64) and the Ultra prototypes (HEY-140) changed most rows; do not read it as the current state. Current visual status: [21-visual-pilot.md](21-visual-pilot.md), [hey-140-rendering.md](hey-140-rendering.md), [22-audit-linear-vs-code.md](22-audit-linear-vs-code.md) §4.7.

> **Scope:** Linear `HEY-72` (*Build a current-build concept gap matrix*).
> **Baseline build:** `main` (`a1afdd6`, `v0.55.0`), **Medium** shipping preset (`HdrFX`, half-res Performance `n8ao`, SMAA, bloom, haze, 1024px shadows, GI, rounded terrain/models, fabric, 8 fur shells), deterministic seed `7`, `scale = 1.0`.
> **Target reference set:** `docs/concepts/01`–`09`, `docs/concepts/ui-*.jpg`, and art-direction rules in [docs/07-graphics.md](../07-graphics.md). Historical `phase*` / versioned screenshots in `docs/concepts/` and the legacy "Сейчас" column in `docs/07-graphics.md` are treated as historical records only, not proof of current appearance.

---

## 1. Capture Matrix (Current Build vs. Concept Plates)

All captures were taken on the standalone `dist/index.html` build at **Medium** preset (`seed = 7`, `villagers:brains` disabled for deterministic framing, `800×475` / `640×380` headless Chromium SwiftShader):

| Capture ID | Condition / Scale | Calls / Triangles | Paired Concept Reference |
| :--- | :--- | ---: | :--- |
| `01-title-screen` | Title backdrop, Medium (`scale 1.0`) | `441` / `2,658k` | `docs/concepts/06-title.jpg` |
| `02-spring-wide-sunset` | Gameplay scale (`zoom 2.2`), `17:20`, month `4`, clear, HUD on | `393` / `1,958k` | `docs/concepts/01-blossom-pair.jpg` (bottom), `03-meadow-pair.jpg` (bottom), `ui-minimal.jpg` |
| `03-spring-closeup-sunset` | Close-up (`zoom 4.8`), `17:20`, month `4`, market stall & terrace | `267` / `1,549k` | `docs/concepts/01-blossom-pair.jpg` (top), `02-forest-pair.jpg` (top) |
| `04-rain-village` | Gameplay scale (`zoom 2.6`), `16:30`, month `9`, `weather rain` | `342` / `1,708k` | `docs/07-graphics.md` (weather/puddles spec) |
| `05-snow-wide` | Gameplay scale (`zoom 2.2`), `17:00`, month `12`, clear, HUD on | `406` / `1,731k` | `docs/concepts/05-snow-wide.jpg` |
| `06-snow-closeup` | Close-up (`zoom 4.8`), `17:00`, month `12`, terrace & stall | `292` / `1,437k` | `docs/concepts/04-snow-closeup.jpg` |
| `summer-shore` / `winter-shore` | Shore close-up (`zoom 4.2`), summer & winter water | `395` / `1,998k` | `docs/concepts/01-blossom-pair.jpg`, `03-meadow-pair.jpg`, `04-snow-closeup.jpg` |
| `07-player-closeup` + `spring-village` | Player chibi (`zoom 8.5` tool close-up & gameplay shore) | `346` / `1,956k` | `docs/concepts/08-characters-player.jpg` |
| `08-villagers-closeup` | Animal villagers (`bublik`, `iriska`, `kolyuchka`, `ugu`, `zoom 5.2`) | `421` / `2,363k` | `docs/concepts/07-characters-animals.jpg` |
| `09-human-outfits` | Human wardrobe looks (`professor`, `gardener`, `sailor`, `sunny`, `zoom 5.0`) | `481` / `2,283k` | `docs/concepts/09-characters-people.jpg` |

---

## 2. Concept Gap Matrix (Keep / Tune / Replace)

| Category | Element | Paired Reference | Current Build Observation (`v0.55.0`, Medium) | Decision | M1 60 FPS Budget Risk | Target Follow-up |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| **Environment** | Rounded terrain & dirt paths | `01-blossom-pair.jpg`, `03-meadow-pair.jpg` | Smooth `round` voxel mesh, soft worn paths, and scattered pebbles read cohesively at gameplay distance. | **Keep** | Neutral | — |
| **Environment** | Terrace / cliff walls | `01-blossom-pair.jpg`, `03-meadow-pair.jpg` | Vertical terrace drops show a stark dark-brown band with sparse boulders instead of sculpted mossy rock ledges and soft grass overhang. | **Tune** | Low (shader/prop placement) | `HEY-80`, `HEY-82` |
| **Environment** | Meadow grass & wildflowers | `01-blossom-pair.jpg`, `02-forest-pair.jpg`, `03-meadow-pair.jpg` | Grass reads as uniform sparse spiky tufts while consuming `~1.27M` tris (~65% of scene geometry). Concepts show lush clumped grass and denser wildflower beds framing paths and trees. | **Tune / Replace** | **High** — must hold or *reduce* current `1.27M` meadow tris via clumped cards/LOD | `HEY-80`, `HEY-82` |
| **Environment** | Blossom & deciduous trees | `01-blossom-pair.jpg`, `02-forest-pair.jpg`, `05-snow-wide.jpg` | Spring blossom trees have narrow, spiky conical crowns with dangling fruit; winter trees look thinly frosted. Concepts feature plush, cloud-like rounded canopies with warm backlit translucency and flared trunks. | **Replace** | Medium — keep within current `~239k` leaf-cluster triangle budget | `HEY-80`, `HEY-82` |
| **Environment** | Houses, stalls & village props | `01-blossom-pair.jpg`, `06-title.jpg` | Timber houses have warm evening window glow and readable roof tiles (**Keep** base silhouettes). Market stall awning shows voxel-stepped slats and flat trim compared to soft miniature craftwork. | **Keep / Tune** | Low | `HEY-80`, `HEY-82` |
| **Shaders** | Water & shoreline | `01-blossom-pair.jpg`, `03-meadow-pair.jpg`, `04-snow-closeup.jpg`, `05-snow-wide.jpg` | Animated wave normals and sky reflections work, but water looks pale/milky with uniform ripples and abrupt shore edges. Missing translucent turquoise shallow-to-deep gradient, shoreline foam ribbons, visible submerged pebbles, and crisp HDR sun glints. | **Tune** | **High** — water is ~20% of outdoor fill cost (`HEY-74`); use analytical depth/shore distance, avoid extra render passes | `HEY-81`, `HEY-82` |
| **Shaders** | Snow cover & drift edges | `04-snow-closeup.jpg`, `05-snow-wide.jpg` | Snow distribution and snow-on-props (`surfaceWeather.ts`) work cleanly (**Keep**). Drift edges look flat/feathered instead of raised pillow-like snow slabs with cool blue-violet ambient shadows and subtle sparkle. | **Tune** | Low (existing `GROUND_SNOW` shader) | `HEY-81`, `HEY-82` |
| **Shaders** | Rain puddles & wet surfaces | `docs/07-graphics.md` (§ Погода) | Puddles (`puddleField`) with concentric rain ripples and analytical sky reflections look strong (**Keep**). Rain streaks read as stark thin white lines; wet path/roof specular sheen can be softened. | **Keep / Tune** | Low | `HEY-81` |
| **Characters** | Skinned GLB animal villagers | `07-characters-animals.jpg` | Proportions, faces, outfits, and props (`bublik`, `iriska`, etc.) match concept silhouettes very closely (**Keep**). Felt/fur micro-texture and soft rim backlight are slightly flatter than concept renders. | **Keep / Tune** | Low (shader rim/sheen only; keep Medium 8 fur shells) | `HEY-80`, `HEY-81` |
| **Characters** | Player chibi & human outfits | `08-characters-player.jpg`, `09-characters-people.jpg` | Knit sweater, hair fur, facial expressions, and wardrobe outfits (`professor`, `gardener`, `sailor`, `sunny`) match the concept direction well (**Keep**). Extreme close-up (`zoom 8.5`) triggers camera-proximity fade on the player mesh. | **Keep / Tune** | Neutral (adjust camera fade distance for close-up/photo cuts) | `HEY-80` |
| **Characters** | Legacy boxy NPC models | `07-characters-animals.jpg` | Shopkeeper inside the market stall (`03-spring-closeup-sunset.png`) still shows a boxy voxel/fur silhouette from behind compared to the smooth skinned GLB villagers. | **Replace** | Neutral (reuse unified GLB character pipeline) | `HEY-80`, `HEY-82` |
| **Textures** | Terrain, wood & cloth detail | `01-blossom-pair.jpg`, `07`–`09` | Procedural terrain detail (`terrainDetail.ts`) and fabric weaves (`fabric.ts`) work offline without external files (**Keep**). Grass ground texture shows slight tile-scale noise repetition at close-up; knitwear bump reads subtly at gameplay zoom. | **Keep / Tune** | Neutral | `HEY-80` |
| **Lighting** | Golden-hour sunset & shadows | `01-blossom-pair.jpg`, `02-forest-pair.jpg`, `03-meadow-pair.jpg` | `HdrFX` + half-res `n8ao` + `GI` + long sunset shadows are active (**Keep** pipeline). Midtones and shadows lean slightly cool/flat grey-green at `17:20` compared to the concepts' warm golden sunlight + cool-violet shadow contrast and bright water/window bloom glints. | **Tune** | **Zero** (LUT, sky/sun color, AO/bloom parameter tuning only) | `HEY-81` |
| **UI / HUD** | Liquid Glass HUD readability | `ui-minimal.jpg`, `ui-phone.jpg`, `05-snow-wide.png` | v0.46 Figma Liquid Glass layout (tilted phone, minimap, dock, clock pill) is cohesive and clean (**Keep**). On bright winter snow (`05-snow-wide.png`), translucent dock icons and white clock/weather labels lose contrast. | **Keep / Tune** | Zero (CSS/glass film contrast only) | `HEY-81` |
| **Title Screen** | Composition & backdrop framing | `06-title.jpg` | Logo and 4 buttons sit side-by-side in the center, overlapping the main house roof; bottom-left has heavy haze washout, and winter snow flattens the village silhouette. In `06-title.jpg`, logo + stacked buttons occupy the left third while the warm sunlit village & river fill the right. | **Tune** | Zero (CSS layout + title camera/haze preset) | `HEY-81`, `HEY-82` |

---

## 3. Approved Exceptions (Intentional Divergences from Concept Plates)

Per [docs/07-graphics.md](../07-graphics.md) and player feedback, the following differences are **approved and must not be treated as regressions**:

1. **No tilt-shift / depth-of-field blur** (`docs/07-graphics.md` § Фаза 1): Tilt-shift and DoF were implemented earlier and deliberately removed after player feedback; the frame stays sharp edge-to-edge.
2. **Orthographic isometric camera default** (`docs/07-graphics.md` § Фаза 1): Orthographic remains the default (narrow perspective is opt-in) to preserve deterministic voxel picking and readable diorama layout.
3. **Neutral tone mapping + 3D LUT (not AgX/ACES default)** (`docs/07-graphics.md` § Фаза 1, § Погода): AgX bleached pastel greens/roofs and ACES shifted palettes; Neutral + 3D LUT is intentional.
4. **Spherical-harmonics `LightProbe` instead of PMREM for Lambert terrain** (`docs/07-graphics.md` § Фаза 1): Zero-allocation CPU sky harmonics fit Lambert materials and Medium performance budgets.
5. **Single moving orthographic shadow map instead of CSM** (`docs/07-graphics.md` § Фаза 1): Diorama camera bounds fit a single texel-snapped shadow frustum without cascade cost.
6. **No `three-good-godrays`** (`docs/07-graphics.md` § Библиотеки): Perspective-only and incompatible with Three.js r188+.
7. **v0.46 Figma Liquid Glass HUD instead of early flat cream pills in `01`–`05`** (`docs/07-graphics.md` § Интерфейс): Liquid Glass HUD is the current shipping design; early onboarding keycap cards were intentionally removed.

---

## 4. Prioritized Handoff to Downstream Tasks

1. **`HEY-81` (Lighting & post-processing reference preset — zero GPU cost):** Tune golden-hour sun/sky/shadow tint, 3D LUT warmth, bloom threshold for water glints/windows, snow-edge ambient shadow tint, raindrop opacity, title-screen framing/haze, and HUD contrast over snow.
2. **`HEY-80` (Asset import & material rules):** Standardize GLB character/prop import budgets, retire remaining boxy NPC models, define PBR/stylized material & knit/fur rim rules, and cap triangle budgets for replacement trees and meadow grass clumps.
3. **`HEY-82` (Village-to-shore visual pilot):** Apply `HEY-80` + `HEY-81` to one bounded slice (blossom/winter tree crowns, clumped meadow grass at `≤ 1.27M` tris, shoreline water foam/depth gradient, terrace rock dressing, and title-screen layout) and validate against Apple M1 60 FPS before any bulk rollout (`HEY-66`).

---

## 5. Update for `v0.61.0`: the pilot's "before" (HEY-69)

The sections above describe `v0.55.0`; trees, lawn, ground, puddles and snow changed since. What follows is the state the pilot starts from: `node tools/shots.mjs` at **Medium**, seed 7, 1280 × 760, Apple M5 Pro.

| Shot | Calls | Triangles | Concept | What is off |
| :--- | ---: | ---: | :--- | :--- |
| ![](../concepts/pilot-before-20-museum-golden.jpg) `20-museum-golden` | 341 | 1,834k | `10-weather` (top left) | Lawn olive and nearly empty, light paints all orange, fruit made of cubes |
| ![](../concepts/pilot-before-21-museum-storm.jpg) `21-museum-storm` | 337 | 1,832k | `10-weather` (top right) | Puddles the brightest thing in the picture, lamps hardly light the path, rain in thick bars |
| ![](../concepts/pilot-before-22-museum-blizzard.jpg) `22-museum-blizzard` | 297 | 1,357k | `10-weather` (bottom left) | Snow flat and lilac-grey, no trail, few flakes |
| ![](../concepts/pilot-before-23-museum-fog.jpg) `23-museum-fog` | 348 | 1,804k | `10-weather` (bottom right) | One milky blot round the player, the foreground as vivid as on a clear day |
| ![](../concepts/pilot-before-24-sea-shore.jpg) `24-sea-shore` | 263 | 1,260k | `01`, `03` | Sand orange, boulders with a square ripple, foam in white blots, a blurred waterline |
| ![](../concepts/pilot-before-26-route-wide.jpg) `26-route-wide` | 462 | 2,424k | `01`, `03` (bottom) | Tufts evenly strewn, flowers one by one, hardly a bush or a thicket |
| ![](../concepts/pilot-before-27-pair-idle.jpg) `27-pair-idle` | 386 | 1,953k | `07`, `08` | Characters match; coarse tufts around them do not |

Runs differ by up to 6 calls and 0.2 % of triangles (butterflies and motes are never in the same place): a difference within 2 % of calls and 0.5 % of triangles counts as none.

Other budgets to hold: `03-spring-wide` 359 / 1,742k, `05-summer-shore` 273 / 1,487k, `25-sea-shore-closeup` 227 / 1,046k.

**Corrected:** the matrix put the empty `07` / `08` close-ups down to a fade of the player near the camera. The cause was the place: the player starts right under a terrace two blocks high, and a low camera looked through it. Close-ups now stand on level open lawn.

---

## 6. Update after the rollout (HEY-83–88, on top of `v0.62.0`)

Pictures, counts and what was not checked: [21-visual-pilot.md](21-visual-pilot.md).

| Element | State now | Left |
| :--- | :--- | :--- |
| Meadow & wildflowers | **Done**: clumps and borders, Medium calls back at `v0.61.0` | Low in a blizzard: 253 calls against 231 |
| Water & shoreline | **Done**: no block grid in the drowned bank or the waterline | Small ponds are still squarish: their cells are |
| Houses & stall | **Done**: lanterns that light the ground, every window lit at night, calmer logs | Neighbours' houses have no lanterns |
| Animal villagers & outfits | **Keep**: all 23 checked, nothing to fix | — |
| HUD over snow | **Done**: glass darkens over bright ground | — |
| Title composition | **Done**: the village right of the menu | — |
| Tree crowns, snow caps, weather clothes | Not started: need new models | Separate tasks |
| Apple M1 60 FPS | **Not measured** | `HEY-82`, `HEY-139` |
