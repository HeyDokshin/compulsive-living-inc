# World Map and Minimap (HEY-122, HEY-102)

**Epic:** `HEY-111`
**Date:** 2026-12-16
**Scope:** What was built on the contract of `docs/audits/15-world-map-audit.md`, the decisions behind it, evidence, and what is still open.

---

## 1. Decisions

| Question | Compared | Chosen |
|---|---|---|
| Style | Exact block colours (the old map, seen side by side on the same island) and world data drawn softly. A hand-illustrated or parchment style was considered, not built | World data drawn softly (user's decision): smooth coast with foam, deeper sea further out, dark lines at ledges, crisp paths, trees |
| Undiscovered | Open island, hidden places, fog | Fog (user's decision), lifted within 14 blocks of the player, on the island and on each islet |
| Saves from before the fog | Fogged or open | Island open; islets start in fog, as they never had a map |
| Marker hierarchy | One level or several | `order` decides who is on top and named first; `minor` marks are on the full map only; `quiet` ones are named in the legend only |
| Where one is sent | Hidden by fog or not | Story goals and lighthouse hints show through it, and wait at the round map's edge when further out |
| Orientation | North up or turning | The round map turns with the camera, the full map does not; the arrow shows facing on both |
| In a room | No map, the room, or the island | No round map; the full map shows the island and the door one came in by |
| Full map framing | Whole world or the land | The land and 7 blocks of sea: the world is mostly sea |

## 2. Where Things Are
- `src/plugins/minimap/mapData.ts` — pure: reading a place, sea and ponds, fog, label placement (`tests/plugins/minimap/minimap.test.ts`).
- `src/plugins/minimap/paint.ts` — drawing; `index.tsx` — places, marks, fog, the window. Tuning: `config/minimap.json5` or the debug panel.
- Marks are registered by the plugins that own the buildings. `api.interiors.back` is new in the SDK.

## 3. Evidence (run in the game)

| Case | Result |
|---|---|
| Save made before the change | Loads, whole island open, all 8 neighbours and their homes named |
| New island | Only the land round the player is open; opens further as they move |
| Save and load at home, on an islet, in the house | Same place, same fog (613 squares on the island, 154 on the islet) |
| Sail to an islet and back | Each shows its own land; the player is in the right place |
| Lay a path | On the map after about a second |
| 1280 × 760 and 375 × 812 | Legend beside the map, or under it; labels do not overlap each other |
| Opening and closing | `M`, a click on the round map, Esc |

## 4. Performance

**Apple M5 Pro**, Medium, headless Chrome, 1280 × 760, two runs of 3 s per capture (`tools/profile.mjs`).

| Place | Version | FPS | Frame p95 | Systems | Draw calls |
|---|---|---:|---:|---:|---:|
| Village | before | 60 | 16.7 ms | 2.52 ms | 275 |
| Village | after (two captures) | 60 | 16.75 ms | 2.46 ms | 276 |
| Shore | before | 60 | 16.75 ms | 2.55 ms | 294 |
| Shore | after (two captures) | 60 | 16.7–16.75 ms | 2.46–2.55 ms | 293–296 |

- Drawing a map frame: about 0.1 ms before and after, from small samples (the test tab ran slowly).
- Redrawing the land took 40 ms in one go. It is now spread over frames, 2 ms each; the frame that reads the world took 8.7 ms.
- FPS is capped at 60 here: equal numbers show the budget holds, not that the cost is zero. GPU times varied from 11 to 25 ms between like runs and support no conclusion.
- A first pair of captures is left out: the game ran in a browser alongside, and one of them dropped its render scale to 0.9.

## 5. Acceptance Criteria (HEY-102)

| Criterion | State |
|---|---|
| Full map communicates layout, terrain zones, paths, coastlines | Met for laid paths; ground worn bare by walking (`trails`) is not drawn |
| Minimap shows the player and nearby geography at a glance | Met |
| Important markers distinguishable, not obscuring the map | Met; in a dense village icons overlap, and some names are left to the legend |
| Both views use the same location data | Met |
| Position correct during movement, travel, reload | Met |
| Readable across resolutions and input methods | Two sizes, mouse and keyboard checked. **Gamepad and a real touch screen not checked** |

## 6. Open
- **Apple M1 on Medium** is the epic's target and was not available: not verified.
- Story goals and lighthouse hints over the fog, and waiting at the round map's edge, follow from the code but were not seen in the game.
- `npm run check` passed before merging (711 tests); the local e2e run was skipped.
- Not built: marker filters (optional in the issue), the player's own pins.
