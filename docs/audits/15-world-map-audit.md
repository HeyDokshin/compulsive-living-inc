# World Map Audit (HEY-121)

**Epic:** `HEY-111` (*World map, minimap and spatial navigation*)
**Date:** 2026-12-16
**Scope:** Where map data comes from, what the map got wrong, options, chosen data contract, risks, acceptance criteria. Results: `docs/audits/16-world-map-slice.md`.

---

## 1. State Before the Change

### Authoritative sources
| Data | Source | Notes |
|---|---|---|
| Land, height, blocks | `api.world` (`sizeX/Z`, `surfaceY`, `getBlock`) | Always the world being **played**: in a room or on an islet it is that room's world, at its own origin |
| Sea / river / pond | service `terrain:water` (`kindAt`) | Home island only; returns null at islet coordinates |
| Paths, decks | block tags `#landscaping:paved`, `#core:wood` | |
| Trees, buildings | entities (`tree`, `blocker`) | Kept for every place at once; room coordinates start at 2048 |
| Player position and facing | `player` + `transform` (`x`, `z`, `rotY`) | |
| Way back from a room | engine `Interiors.back` | Saved, but not visible to plugins |
| Stories' goals, lighthouse | registry `minimap:marks` | Colour and points only, no name or icon |
| Expedition islets | `api.interiors` (`bounds`, `outdoors`) | Laid out afresh on every visit |

### What was wrong or missing
1. **The sea was drawn as sand.** `surfaceY` is the cell above the top *solid* block, so the block below it is the sea bed. The map looked there for water and never found any.
2. **Coasts, rivers, paths and groves could not be told apart**: one pixel per block, stretched.
3. **No minimap on an islet.** The full map opened there, or in a room, used the room's size with the island's picture, and the player (x ≈ 2048) was far off its edge.
4. **A game loaded inside a room** had no island picture until the player came out.
5. Buildings were identical white squares; nothing had a name; nothing told visited land from unvisited.

## 2. Options

| Question | Options | Chosen |
|---|---|---|
| Map model | (a) a map file of its own; (b) read from the world when land changes | **(b)**: terraforming and new islands need no extra work, nothing to keep in step |
| Style | (a) drawn by hand; (b) exact block colours; (c) world data, drawn softly | **(c)**, user's decision: islands are generated, so a hand-drawn one could not match |
| Not yet discovered | (a) all open; (b) only places hidden; (c) fog | **(c)**, user's decision |
| Fog storage | (a) bit per block; (b) bit per 2 × 2 blocks; (c) visited chunks | **(b)**: about 0.7 KB of text per island, edge still soft |
| Who names buildings | (a) the map knows every plugin; (b) each plugin registers its mark | **(b)**: same registry as before, optional fields added |

## 3. Data Contract

- **`MapData`** (pure, `src/plugins/minimap/mapData.ts`): origin, size, and per cell a kind (sea, river, pond, land, path, deck), height and top block. One instance per place; both views and the lighthouse atlas draw from it.
- **Fog**: one bit per 2 × 2 blocks, per place id. Saved by `minimap` (version 1).
- **`MapMark`**: `color`, `places()`, and optionally `icon`, `label`, `order`, `minor` (full map only), `always` (shown through fog). Old marks work unchanged.
- **`api.interiors.back`**: where the player stood outside, or null.

## 4. Performance

- Drawing a frame took about 0.1 ms (M5 Pro), so drawing every frame is not the problem. Reading the world and drawing the base is the costly part: it runs only after land or trees change, once per `redraw` delay.
- Fog changes only when the player enters another 2 × 2 cell.

## 5. Risks

| Risk | Answer |
|---|---|
| Fog hides what a quest sends you to | Story goals and lighthouse hints have `always` |
| Players of older saves lose their map | A save without fog data opens the whole island |
| Broken or resized fog data | The place opens; land is never hidden by mistake |
| Room coordinates leak into the island map | Marks and entities are filtered by the place's bounds |

## 6. Acceptance Criteria
1. Sea, rivers, ponds, beaches, raised land, paths and groves can be told apart on the full map.
2. The player is shown at the right place and facing the right way at home, on an islet, in a room, and after loading in each.
3. Both views use one `MapData` and one mark registry.
4. Fog opens by walking, survives a reload, and never covers an older save's island.
5. Marks keep their size on screen; labels never overlap.
6. Older saves load; no existing save field changes.
