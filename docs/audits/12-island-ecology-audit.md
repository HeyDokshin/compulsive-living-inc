# Island Ecology Audit (HEY-119)

**Epic:** `HEY-110` (*Island ecology: fruit, daily regrowth, sticks*)
**Date:** 2026-12-16
**Scope:** How trees, drops, days, rooms and saves worked before the change; options; chosen approach; risks; acceptance criteria. Results: `docs/audits/13-island-ecology-slice.md`.

---

## 1. State Before the Change

| Asked for | Already there | Gap |
|---|---|---|
| More than one fruit (`HEY-100`) | 13 fruit trees with items, models and saplings | All grew at home; expedition islets had no trees |
| 0–3 fruit, at most one a day (`HEY-101`) | Maximum of 3 | All three came back at once after 3 days; every tree started with 3; fruit appeared on the ground without falling |
| Sticks from trees (`HEY-105`) | 7 each morning, 14 at most | Nothing seen to fall; place and look came from `Math.random` |

### Contracts the change relies on
- **Day.** `time:day` fires once per missed day (`catchUp`), and can fire again after the clock is set back. Anything counted per event can double; anything computed from the date cannot. Once-a-day work goes through `api.time.claim`.
- **Drop.** A dropped item is an ordinary saved entity on a cell. Pick-up, saving and the litter cap all read that entity.
- **Rooms.** An expedition islet is a room far from the island (`Interiors.roomAt`). Its ground is rebuilt on every visit; **entities standing there are kept**, saved and receive `time:day` like those at home.
- **Save.** `tree` holds `kind`, `stage`, `fruit`, `fruitDay`, … `fruitDay` already meant "the day fruit is next due".

### Bug found
If midnight came while the player was in a room or on an islet, the morning was marked as done but no sticks appeared, and dig spots were looked for using the room's size rather than the island's.

## 2. Options

| Question | Options | Chosen |
|---|---|---|
| Where islet trees live | (a) list in the `expeditions` save, rebuilt each visit; (b) ordinary `tree` entities at room coordinates | **(b)**: one source of truth, no second growth rule, no copy to duplicate or lose |
| How fruit returns | (a) add one per `time:day`; (b) compute from `fruitDay` and today's date | **(b)**: repeated, missed and reversed days give the same answer |
| What a fall is | (a) a physical item in flight; (b) the item lies at its landing cell at once, only its picture falls | **(b)**: saving or picking up mid-fall is safe |
| Which fruit goes where | (a) all 13 spread out; (b) one exclusive per islet | **(b)**, user's decision: coconut – caves, kiwi – cape, mango – spring |
| When a stick falls | (a) mornings only; (b) also when an oak is shaken | **(b)**, user's decision; morning sticks stay |

No new save version is needed: added fields are optional, and old `fruitDay` values keep their meaning.

## 3. Risks

| Risk | Answer |
|---|---|
| An islet's only fruit trees get cut down | Native trees give wood but are not felled |
| A tree or a fallen fruit blocks a note, a puzzle or the goal | Sites are chosen after those, and a path from the shore is checked; `place:blocked` guards their cells |
| Reloading to re-roll a stick | The outcome comes from seed, day and cell |
| Exclusive fruit leaks through the shop | Shelves can `exclude` a tag; `nature:away_saplings` marks the three saplings |
| Islet trees counted as home trees | Sticks, morning notes, `/trees` and the island rating count home trees only |
| Clock set far ahead, fruit picked, clock set back | The tree waits for the later date. This was so before; it is the price of not doubling fruit |
| Detailed trees cost frame time on islets | Measured in `docs/13` |

## 4. Acceptance Criteria
1. Adding a fruit or giving an islet a tree takes content data only.
2. No tree holds more than 3 fruit or gains more than 1 per in-game day.
3. An empty tree looks different from a full one at the normal camera distance.
4. Fruit and sticks are seen to fall and land on a free, reachable cell; no more than 14 sticks lie on the island.
5. Travelling, saving, loading or changing the date neither doubles nor loses fruit, sticks or trees.
6. Saves made before the change still load.
