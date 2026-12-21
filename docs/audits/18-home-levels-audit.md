# Home Levels Audit (HEY-127, HEY-128)

**Epic:** `HEY-114` (staircase `HEY-106`, basement `HEY-107`)
**Date:** 2026-12-16
**Scope:** how the rooms of the house are kept and drawn, how they are joined, what was chosen, what is checked and what is not. `HEY-55` (tents, room extensions) is out of scope.

---

## 1. What was there

| Part | State before |
|---|---|
| Rooms | Each is a 16×16 area of its own (`engine/world/Interiors.ts`); the attic was already one |
| Staircase | Three boxes 0.8 high at the right wall, ending in the wall under a window |
| Going up | The first step was a trigger: one was never on the stairs |
| Attic end | A flat hatch in the floor, unrelated to the stairs below |
| Basement | None |
| Room kit | No stairs, no openings in the floor; wall lamps only beside windows |
| Furniture | Entities at world coordinates, so a new layout can land on top of them |

## 2. Where the stairs go

The camera looks from the south-east, so the north and west walls are the full ones.

| Option | Verdict |
|---|---|
| Up along the back wall, to the back left corner | **Chosen**: the whole profile is seen, nothing stands behind it but the wall |
| Up along the right wall (as before) | That wall is cut low for the camera: stairs would float |
| A turn in the middle of the room | Takes floor and hides furniture |

Down to the basement: along the left wall. A flight below goes on the way one walked into the opening above it.
The window behind the stairs up is dropped; the other three stay.

Two looks of the same stairs, `stairStyle` in the config: `closed` (panelled to the floor, the default, the user's choice) and `open` (two stringers, air below).

## 3. Rules

- Stairs are entered **from the front only**; their cells are closed to walking, so nobody drops in over the rail.
- From the first step one is carried along the steps as drawn; the room changes half way, behind the usual veil.
- The cell before the first step and the one beside it stay free of furniture. On level 3 that second cell is the only way to the basement: the first version let a crate shut it.
- Stairs at a wall that faces the camera are cut low together with it, and clicks go through.
- An opening in the floor is closed from outside by footings (in the attic, by the storey below).

## 4. Basement

A work of its own at the mailbox from level 2: 25 000, one loan and one construction at a time, in any order with the attic.
8×8 on level 2, 10×10 on level 3. No windows, lamps always lit, the hour outside makes no difference.
Furniture, pushing, chests, pictures and finishes follow the common rules. No storage or workshop bonuses.

## 5. Saves

The saved state keeps version 1: new fields (`basement`, `digging`, `basementWall`, `basementFloor`) have defaults, and an old island simply has no basement.
Things on cells the stairs now take move to the nearest free cell with what stands on them; pictures behind the stairs, to the nearest free wall. With no room they stay and can be picked up. Nothing is deleted. A player saved there is put beside the stairs.

## 6. Checked

- Unit tests: layout on both levels, equal steps, faces, cut view, wells, free approach (`tests/plugins/house/house.test.ts`, `tests/plugins/rooms/rooms.test.ts`).
- In the game: both stairs both ways with keys and a simulated pad; clicks on the stairs and on the opening; no way in from the side; four turns of the camera; day and evening; levels 2 and 3; ordering the basement and the attic at the mailbox; moving a chest with apples, a table with a vase, a rug, a bed; pushing a chest in the basement; saving and loading there; museum and shop rooms.

Speed, Medium, Apple M5 Pro, level 3 home (`tools/profile.mjs` with `house level 3`, basement on after):

| | Before | After |
|---|---|---|
| FPS in the room | 60 | 60 |
| Draw calls / triangles | 57 / 92 566 | 70 / 94 324 |
| Textures | 95 | 98 |

Over three island ↔ house loops neither version grows. The JS heap differs from launch to launch (468 MB twice before, 347 and 527 MB after), so it says nothing here.

## 7. Not checked

A real gamepad, a real touch screen, Apple M1, the full `npm run check`, e2e and CI suites.
