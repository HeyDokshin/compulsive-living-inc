# Interaction, Digging and Gamepad Audit (HEY-115, HEY-116)

**Epic:** `HEY-108` (pushing `HEY-94`, shovel `HEY-95`, snow and pits `HEY-96`, gamepad `HEY-54`)
**Date:** 2026-12-16
**Scope:** how a press becomes a change in the world, what was broken and why, what was chosen, what is checked and what is not.

---

## 1. From a press to a save

| Step | Owner | Notes |
|---|---|---|
| Key, pad button, mouse, finger | `engine/input` | Key and pad act on **release** (held = sneaking); the pointer walks there first |
| Which cell | `plugins/player` | `cursor.front` for keys, the picked cell for the pointer |
| What happens there | `engine/interact` | one matrix; `primary`, `secondary` (a choice), `hold` (new) |
| Change of terrain | `tools` (pits), `landscaping` (`terraform.ts`) | `api.world.setBlock` |
| Picture | `landMesher` in a worker, `render/ground` | the same contour as walking and clicks |
| Save | world edits, `tools` (pits), `decor` pieces as entities | a piece is always in a cell |

## 2. The shovel: what was broken

The path itself was sound: of 60 pits dug in the game, all 60 had the right block, height and record, and all came back from a save.
**The pit could not be seen.** The mesher took a one-block pit for a terrace bank: turf hung over 68 % of its wall, so it was drawn as grass on grass.
In winter the neighbours' snow also hung into it in sheets. A player saw the swing and no hole.
`smoke.e2e.ts` accepted a refusal as success, so it could not notice.

Fix, in the mesher and the ground material: the walls of an enclosed pit are bare, freshly cut earth; terrace banks are as they were.

Still by design: what lies or grows on the cell goes first. Snow or a tuft takes the first strike, the pit the next.

## 3. Snow and the dark ring (`HEY-96`)

| Option | Verdict |
|---|---|
| Noise on the edge in the material, in world coordinates | **Chosen**: no extra geometry or passes, stays put when the camera moves |
| A finer mask of cleared snow | More memory and uploads for the same look |
| Snow edge as geometry | Remeshing on every strike |

With it: the rim shadow is weaker where snow was shovelled, and digging treads the snow of the 3×3 around (`snow.trodden`) so that it slopes to the pit.

## 4. Gamepad (`HEY-54`)

B (`Pad1`) confirms, A (`Pad0`) goes back, in every window, the on-screen keyboard and photo mode. Outside menus A is still the pace button and B the action.
One pair of constants, `PAD_CONFIRM` and `PAD_BACK` (`engine/ui/padNav.ts`, exported by `@sdk`).

## 5. Pushing (`HEY-94`)

- **Contract.** A third kind of question to the same matrix: `button: 'hold'`. `player.holdAct` (0.35 s) tells a hold from a tap. Where nothing can be held, the key behaves as before. Walking past a thing while sneaking does not start a push: the cell in front has to be the one the press began at.
- **Truth and picture.** The piece moves to the next cell at once (`decor:pieces.shift`, the rules of placing plus equal height and the same room); only its picture slides (`api.render.offset`). A save or a path never meets a piece between cells.
- **Let go.** It settles in the nearer cell: back while less than `push.turn` of the way is done and the cell is still free.
- **Data.** `push: true` in `content/decor/decor.pieces.json5`: bench, crate, flower pot, chest, table, chair, armchair, stool, barrel, planter. What stands on a table goes with it.
- **Not yours.** Neighbours' rooms are closed to it by `decor.rooms`; event decor by the hook `decor:canPush`.

## 6. Checked

| | How |
|---|---|
| Pit: block, record, neighbours, refusals, save, refill | `tests/plugins/tools/shovel.test.ts` (real plugins and matrix) |
| Pit walls bare, terraces not | `tests/engine/world/land-mesher.test.ts` |
| Hold is never a tap or a choice | `tests/engine/interact/interactions.test.ts` |
| Direction, settling | `tests/plugins/push/push.test.ts` |
| Pushing by key, simulated pad, mouse and touch events; stopped by furniture and by a pit; tap still opens the choice; a chest pushed, saved, loaded, with no copy left behind; stopped by ledges up and down and by a wall at home; a vase goes with its table | in the game |
| Pit in summer, winter, at 19:00 and from afar | in the game |

### Speed

`tools/profile.mjs`, Medium, 1280×760, Apple M5 Pro, two launches of each build; medians, before → after.

| | Frame rate | p95 frame, ms | Render on the CPU, ms |
|---|---|---|---|
| May, village | 60 → 60 | 16.7 → 16.7–16.8 | 2.1–2.2 → 2.1–2.2 |
| May, shore | 60 → 60 | 16.7–16.8 → 16.7 | 2.2–2.3 → 2.2–2.3 |
| January, village | 60 → 60 | 16.7 → 16.8 | 1.9–2.0 → 2.05 |
| January, shore | 60 → 60 | 16.7–16.8 → 16.7–16.8 | 2.0–2.2 → 2.15–2.25 |

GPU time swings by several ms between launches of the same build, so it shows no difference either way. The frame rate is capped at 60. January was measured with a copy of the tool that sets that month.

## 7. Not checked

- Apple M1 at Medium and 60 FPS.
- A real Xbox controller (only a simulated one) and a real touch screen.
- `npm run check`, e2e and the CI suites: not run. The tightened `smoke.e2e.ts` was not run either; its search for a spot and its strikes were tried by hand in the game.
- What is inside a chest after pushing: the chest pushed in the game was empty.
