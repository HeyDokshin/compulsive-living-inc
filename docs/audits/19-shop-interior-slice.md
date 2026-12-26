# Shop Interior Prototype (HEY-134)

**Epic:** `HEY-133`
**Date:** 2026-12-17
**Scope:** the room `shop:room` only: what it was, what was chosen, what it costs, what is left. The first version followed the issues' text; the second was made after the user's two concept pictures and corrections.

| Before | After |
|---|---|
| ![](../concepts/shop-before.jpg) | ![](../concepts/shop-after.jpg) |
| ![](../concepts/shop-before-hud.jpg) | ![](../concepts/shop-after-hud.jpg) |
| ![](../concepts/shop-before-l5.jpg) | ![](../concepts/shop-after-l5.jpg) |

Retake with `npm run build && node tools/shots.mjs --only 11-interior-shop` (seed 7, 15:30, May, Medium, gamepads off).

## 1. What was there

- 22 places for goods, while a day has 36 goods at level 1 and 62 at level 5. The rest are sold only from the list at the counter. This stays: now 26 are on show.
- Levels 4–5 put floor lamps and beds on the shelves, so nothing may hang lower than 2.3 blocks above them.
- The walls towards the camera are cut low: what hangs on them has to go too.
- The room's blocks are saved with the island.

## 2. Layout

| Option | Verdict |
|---|---|
| Dress the room as it is | Safe, but no focal point and no checkout |
| **New composition, same 12 × 10** | **Chosen**: door, route and the first 22 places stay |
| A bigger room | Breaks the route in the first day's scene and needs even more to fill it |

The counter moved a row nearer the door (the user's call): one free row between it and the island, two behind it. The island is 4 × 2, all of it for goods. Barrels fill the two dead ends by the entrance.

### Against the concepts

| In the concepts | Here |
|---|---|
| Honey plank walls, beams, herringbone floor | Taken |
| Cabinet of jars behind the till, bread shelves, pans and mugs | Taken |
| White plank island in two steps, flags, sausages and herbs over it | Taken |
| Brass scales and register, striped rugs, flower pails, barrels, string of bulbs | Taken |
| Crates of vegetables, cheeses and cakes on the counters | Made, then taken off: next to the goods for sale they were noise (the user's call). Counters and the island hold goods alone |
| Soft daylight all over the room | Not reached: the room stays darker than the pictures |

## 3. How it is made

- `src/plugins/shop/layout.ts` — the floor plan, pure. `src/plugins/rooms/dressing.ts` — where dressing stands, pure (any room's since 0.92).
- `content/shop/shop.dressing.json5` — every decorative thing as data (`shop:dressing`). It is drawn by `api.render.still` (new in the SDK: many different still things in one draw per material, here one per wall), has no interaction and never enters the map of goods.
- `tools/models/market.py` — 58 smooth, vertex-coloured models (28 k triangles, 0.8 MB): counters and cabinets, loaves, jars, tins, sacks, pans, herbs, sausages, flowers, scales, register, flags, rugs, barrels, and the stands for goods. The voxel props of the first version are gone.
- `content/shop/shop.display.json5` + `showing.ts`, `display.ts` — how goods are shown, by tag: seeds as packets with a picture of what grows (`pictures` on the item), wallpaper as a sheet on its roll, floors and paths as boards of their own material, flat things on an easel, the rest on a slice of a trunk, at their true proportions. A slate with the price by each.
- On load, furniture blocks from the old plan are cleared, and a player saved inside new furniture is put by the door.
- `onboarding`: the kit scene put the player 1.6 cells in front of Тоша, which is the island now. It takes a free side of her instead.

## 4. Cost (Medium, 1280 × 760)

| Shot | Calls before → after | Triangles before → after |
|---|---|---|
| Whole room | 107 → 100 | 102 k → 224 k |
| As played, HUD | 93 → 92 | 125 k → 250 k |
| Level 5 | 105 → 152 | 126 k → 258 k |

Budget: 170 calls, 300 k triangles. Frame time on Apple M1: section 9.

## 5. Checked

- `tests/plugins/shop/shop.test.ts`: the plan, a way to every good, no dressing where goods stand or in the way, walls hide their things, which rule shows a good and how it is made to fit. `tests/engine/models/still.test.ts`: merging still things.
- `tests/e2e/shop.e2e.ts`: each place sells what it shows, refusing and buying, sold out, the next day, level 5, a walk round with Тоша, the counter, an old layout in a save, out by the door.
- `npm run check`; the whole `npm run e2e` (Chromium and WebKit) and the GitHub-only walks run on the pull request.
- No change to item ids, prices, stock rules or the save format.

**Not checked:** a save file written by v0.60.0 itself (the old layout was put back by hand in the test; `tests/ci/save-compat` covers the last release on GitHub).

## 6. Light at night (HEY-137)

| 21:30 before | 21:30 after |
|---|---|
| ![](../concepts/shop-night-before.jpg) | ![](../concepts/shop-night-after.jpg) |

The cause first written here was wrong: Medium does have real lamp light, 2 sources. Both go to the lanterns on the north wall and end before the island, while the rooms kit halves the ambient light at night.

- A room may say how it looks after dark (`night` in `rooms:kit`); the other rooms are as they were. The shop's numbers are `nightAmbient` and `nightWarm` in its config.
- `src/plugins/rooms/pools.ts` (pure) cuts round pools of light to the floor, the counters and both steps of the island. They are one draw call, multiply what is under them and come up between 17:30 and 20:00 (`pools` in the config).
- No point light was added. On Low, which has none, the lanterns get pools of their own.

## 7. The shop grows with its level (HEY-138)

| Level 1 | Level 3 | Level 5 |
|---|---|---|
| ![](../concepts/shop-level-1.jpg) | ![](../concepts/shop-level-3.jpg) | ![](../concepts/shop-level-5.jpg) |

Each entry of `shop.dressing.json5` has the `level` it shows from; level 5 is the whole set. Goods keep their places, and what makes a cell impassable is there from level 1. Bought while one is inside, a level is put up at once.

| Shot, Medium | Calls | Triangles |
|---|---|---|
| Level 1, day / 21:30 | 97 / 98 | 168 k / 168 k |
| Level 1 with HUD, day / 21:30 | 91 / 92 | 195 k / 195 k |
| Level 3, day | 112 | 235 k |
| Level 5, day / 21:30 | 152 / 153 | 253 k / 253 k |

## 8. The epic walked through (HEY-133)

Played in the built game on 2026-12-18 (Chrome; refusing, buying and the new day in WebKit and on a software GPU too): in and out, refuse, buy, too poor, sold out, a new day, level 3 to 5 from inside, Тоша alongside, an island saved by v0.62.0 at level 3. Two bugs turned up, both in v0.62.0 as well, both fixed:

- In a conversation the player steps back to a set distance while Тоша kept following, so the two drifted across the room, and next to the door the player was put out of the shop in the middle of a purchase. This is the likely cause of the red `shop.e2e.ts` in Chromium. She now stands still, and only a step further out leaves.
- An island saved inside the shop opened with Тоша invisible: the title screen asks for her model before the models are dropped once for mods and content.

**Not checked then:** the whole e2e set; frame time on Apple M1 (measured since, section 9). Why `shop.e2e.ts` timed out in WebKit on GitHub was not known then. **Since explained (HEY-166):** in the nightly run of 2026-12-18 (`0501813`, before the fix) it waited 150 s for «Не надо» in the conversation with Тоша (`shop.e2e.ts:118`) — the conversation had been walked out of the door, the first bug above. With the fix merged (`39bd462`) the walk passed in WebKit the next night (`393979d`, 2.4 min).

## 9. Frame time on Apple M1 (HEY-139)

**The shop holds 60 FPS on Medium at levels 1 and 5, at full Retina resolution.**

Build v0.64.1 (`c0312b8`), 2026-12-18. MacBook Pro 13" (M1, 8-core CPU, 8-core GPU, 16 GB), macOS 15.8.3, on mains power, headless Chrome 158 (ANGLE Metal). Seed 7, May, clear, 17:00, residents on. Window 1280 × 760 at 2×: Medium caps the ratio at 1.5, so the picture is 1920 × 1140. Each number is the median of three 8 s takes after 3 s of warm-up.

| Level, view | 60 Hz: FPS | p50 / p95, ms | No frame limit, full scale: FPS | p50 / p95, ms | Calls | Triangles |
|---|---|---|---|---|---|---|
| 1, as played | 60 | 16.7 / 16.8 | 89 | 11.3 / 11.8 | 91 | 195 k |
| 1, whole room | 60 | 16.7 / 16.8 | 95 | 10.3 / 11.5 | 99 | 168 k |
| 5, as played | 60 | 16.7 / 16.8 | 88 | 11.5 / 12.0 | 139 | 267 k |
| 5, whole room | 60 | 16.7 / 16.8 | 92 | 10.6 / 11.8 | 154 | 253 k |

- At 60 Hz no frame came late in any take. Without the limit 2 frames of about 8,700 took more than 25 ms.
- Level 5 costs about 0.2–0.3 ms a frame more than level 1.
- At 1×, 1280 × 760, the shop runs at 175–191 FPS without the limit.
- **Walking in from the island, the picture is softer at first.** The island does not hold 60 FPS at this resolution, so dynamic resolution has gone down to 0.5 by then; in the first take in the shop it was at 0.6–0.8 and then climbed to 1. That is the island's cost, not the shop's: see [21-visual-pilot.md](21-visual-pilot.md).

Not measured: a visible window, WebKit and the macOS app, a long session on a warm machine.

## 10. Known limits

- At the default zoom the wall shelves are mostly out of the picture when one stands by the door.
