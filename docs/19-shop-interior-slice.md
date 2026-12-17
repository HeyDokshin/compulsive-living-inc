# Shop Interior Prototype (HEY-134)

**Epic:** `HEY-133`
**Date:** 2026-12-17
**Scope:** the room `shop:room` only: what it was, what was chosen, what it costs, what is left. The two reference pictures are not in Linear; the work follows their description in the issues.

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

## 3. How it is made

- `src/plugins/shop/layout.ts` — the floor plan, pure. `dressing.ts` — where dressing stands, pure.
- `content/shop/shop.dressing.json5` — every decorative thing as data (`shop:dressing`). It is drawn by `api.render.instanced`, has no interaction and never enters the map of goods.
- New prop families in `tools/models/shop.py`: shelf, produce crate (three palettes), loaves, jars, bottles, packets, sack, cheese, garlic, herbs, pans, slate, flags, bulbs, lantern, scales, till, bags, post, runner. Reused: `decor:barrel` and the materials of `house` and `core`.
- On load, furniture blocks from the old plan are cleared, and a player saved inside new furniture is put by the door.
- `onboarding`: the kit scene put the player 1.6 cells in front of Тоша, which is the island now. It takes a free side of her instead.

## 4. Cost (Medium, 1280 × 760)

| Shot | Calls before → after | Triangles before → after |
|---|---|---|
| Whole room | 107 → 168 | 102 k → 188 k |
| As played, HUD | 93 → 145 | 125 k → 201 k |
| Level 5 | 105 → 165 | 126 k → 212 k |

@FPS@

## 5. Checked

- `tests/shop.test.ts`: the plan, a way to every good, no dressing over goods (up to 2.3 high) or in the way, walls hide their things.
- `tests/e2e/shop.e2e.ts`: each place sells what it shows, refusing and buying, sold out, the next day, level 5, a walk round with Тоша, the counter, an old layout in a save, out by the door.
- @E2E@
- No change to item ids, prices, stock rules or the save format.

**Not checked:** Apple M1 (the target device); a save file written by v0.60.0 itself (the old layout was put back by hand in the test; `tests/ci/save-compat` covers the last release on GitHub); likeness to the reference pictures.

## 6. Known limits

- On Medium lamps give no real light (an engine setting), so at night the lanterns glow but the room is dim.
- Wallpapers, floors and paths are still shown as icons on cubes, and seed bags look alike: that is the goods' own art.
- At the default zoom the wall shelves are mostly out of the picture when one stands by the door.

## 7. Next slices (proposed)

1. **Goods on show.** Rolls for wallpapers, samples for floors and paths, a label on seed bags. Done when no cube icon stands in the shop at any level.
2. **Light at night.** Pools of light under the lanterns where lamps have no real light. Done when goods read at 21:30 on Medium without more point lights.
3. **Produce and bread, final models.** Replace crate, loaves and cheese, same ids and sizes. Done when the bounds test passes and the cost stays within 170 calls on Medium.
4. **The shop grows with its level.** Dressing entries with a level from which they show. Done when levels 1, 3 and 5 look different and the goods keep their places.
5. **M1 sign-off.** Frame time in the shop on Apple M1 at Medium, levels 1 and 5, 60 FPS.
