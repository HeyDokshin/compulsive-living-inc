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

## 6. Known limits

- On Medium lamps give no real light (an engine setting), so at night the lanterns glow but the room is dim.
- At the default zoom the wall shelves are mostly out of the picture when one stands by the door.

## 7. Next slices (proposed)

1. **Light at night.** Pools of light under the lanterns where lamps have no real light. Done when goods read at 21:30 on Medium without more point lights.
2. **The shop grows with its level.** Dressing entries with a level from which they show. Done when levels 1, 3 and 5 look different and the goods keep their places.
3. **M1 sign-off.** Frame time in the shop on Apple M1 at Medium, levels 1 and 5, 60 FPS.
