# Shop Interior Prototype (HEY-134)

**Epic:** `HEY-133`
**Date:** 2026-12-17
**Scope:** the room `shop:room` only: what it was, what was chosen, what it costs, what is left. The first version followed the issues' text; the second was made after the user's two concept pictures and corrections.

| Before | After |
|---|---|
| ![](concepts/shop-before.jpg) | ![](concepts/shop-after.jpg) |
| ![](concepts/shop-before-hud.jpg) | ![](concepts/shop-after-hud.jpg) |
| ![](concepts/shop-before-l5.jpg) | ![](concepts/shop-after-l5.jpg) |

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

- `src/plugins/shop/layout.ts` — the floor plan, pure. `dressing.ts` — where dressing stands, pure.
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

Budget: 170 calls, 300 k triangles. Frame time was not measured.

## 5. Checked

- `tests/shop.test.ts`: the plan, a way to every good, no dressing where goods stand or in the way, walls hide their things, which rule shows a good and how it is made to fit. `tests/still.test.ts`: merging still things.
- `tests/e2e/shop.e2e.ts`: each place sells what it shows, refusing and buying, sold out, the next day, level 5, a walk round with Тоша, the counter, an old layout in a save, out by the door.
- `npm run check`; the whole `npm run e2e` (Chromium and WebKit) and the GitHub-only walks run on the pull request.
- No change to item ids, prices, stock rules or the save format.

**Not checked:** Apple M1 (the target device); a save file written by v0.60.0 itself (the old layout was put back by hand in the test; `tests/ci/save-compat` covers the last release on GitHub).

## 6. Light at night (HEY-137)

| 21:30 before | 21:30 after |
|---|---|
| ![](concepts/shop-night-before.jpg) | ![](concepts/shop-night-after.jpg) |

The cause first written here was wrong: Medium does have real lamp light, 2 sources. Both go to the lanterns on the north wall and end before the island, while the rooms kit halves the ambient light at night.

- A room may say how it looks after dark (`night` in `rooms:kit`); the other rooms are as they were. The shop's numbers are `nightAmbient` and `nightWarm` in its config.
- `src/plugins/shop/pools.ts` (pure) cuts round pools of light to the floor, the counters and both steps of the island. They are one draw call, multiply what is under them and come up between 17:30 and 20:00 (`pools` in the config).
- No point light was added. On Low, which has none, the lanterns get pools of their own.

## 7. The shop grows with its level (HEY-138)

| Level 1 | Level 3 | Level 5 |
|---|---|---|
| ![](concepts/shop-level-1.jpg) | ![](concepts/shop-level-3.jpg) | ![](concepts/shop-level-5.jpg) |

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

**Not checked:** the whole e2e set, frame time on Apple M1 (HEY-139). Why `shop.e2e.ts` timed out in WebKit on GitHub is not known: the same steps pass here.

## 9. Known limits

- At the default zoom the wall shelves are mostly out of the picture when one stands by the door.
