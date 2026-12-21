# Island Ecology Slice (HEY-120, HEY-100, HEY-101, HEY-105)

**Epic:** `HEY-110`
**Prerequisite:** `docs/audits/12-island-ecology-audit.md`
**Date:** 2026-12-16

---

## 1. What Was Built
- **Growth by the day** (`src/plugins/nature/growth.ts`, pure): one fruit per `fruitDays` (1), up to `fruitMax` (3), computed from the date. New wild trees start with 0–3, the same for the same seed.
- **Falling** (`src/plugins/nature/fall.ts`, pure, plus the new SDK call `api.render.offset`): speeding up, one small bounce, exact rest. Landing cells are free and reachable; cells with flowers are used last.
- **Islet fruit:** `trees` in `expeditions:places`; `away` in `nature:trees`. Planted once per islet, remembered in `progress.grown`. The boat window names the fruit once it has been picked.
- **Sticks:** `stick: { chance }` on a tree kind (oak, 0.35), one try per tree per day. Morning sticks now come from seed and day.
- **Fix:** a morning that comes while the player is away is done on their return, once.

## 2. Evidence

**Automated:** type check and lint clean; 62 tests pass in the eight files touching this work (`nature`, `fall`, `expeditions`, `content`, `shop`, `quests`, `plugins`, `boundaries`). The full suite, e2e and the CI-only checks have **not** been run; by project rule they come before merge.

**In the game** (dev server, seed 7):

| Check | Result |
|---|---|
| Shake a tree with 3 fruit, then step the date | 0 → 1 next day; a day back and forward again still 1; two days later 3; stays 3 |
| Sail to each islet | 4 coconut, 5 kiwi, 5 mango trees standing on the ground |
| Pick, leave, come back the same day | Counts and a fruit left lying are unchanged |
| Save and load | Every tree identical, cell by cell |
| Midnight on an islet, then save, load, go home | Sticks and dig spots arrive once |
| Eight axe blows on a native tree | Tree stands, 3 wood |
| Shake 72 oaks | 27 sticks (0.375), none on a second shake that day, all on adjacent cells; cap of 14 holds |
| Shake 8 trees with flowers on their four sides | 24 fruit, none on a flower |
| 40 days of shop stock | None of the three exclusive saplings |
| Plant a mango at home | Grows up and bears fruit |

**By eye at the normal camera distance:** a full tree and an empty one are clearly different, and the fall is readable. One and two fruit were **not** compared by eye.

## 3. Performance

`tools/profile.mjs`, builds before and after, Medium, 1280×760 at 1× pixel ratio, headless Chrome, **Apple M5 Pro**.

| Place | Version | FPS | Frame p95 | Systems | Draw calls | Triangles |
|---|---|---:|---:|---:|---:|---:|
| Home, village | before | 60 | 16.8 ms | 2.51 ms | 277 | 1.42 M |
| Home, village | after | 60 | 16.8 ms | 2.66 ms | 274 | 1.42 M |
| Home, shore | before | 60 | 16.8 ms | 2.51 ms | 290 | 1.53 M |
| Home, shore | after | 60 | 16.8 ms | 2.65 ms | 288 | 1.51 M |
| Spring islet, 24 cells inland | before | 60 | 16.7 ms | 2.59–2.67 ms | 189–190 | 0.42 M |
| Spring islet, 24 cells inland | after | 60 | 16.7–16.8 ms | 2.16–2.68 ms | 196–201 | 0.80 M |

- Home is one capture of two runs per version; the islet is two captures of three runs, with the islet stop added to a temporary copy of the script.
- Frame rate is capped at 60 on this machine, so equal FPS shows that the budget holds, not that the cost is zero. The 0.1 ms difference in systems time is within the run-to-run spread seen on the islet (0.5 ms).
- GPU times varied from 12 to 19 ms between identical runs and support no conclusion.
- Trees nearly double the triangles at that spot, yet it stays at about half of what the home island draws.
- **Open:** the epic's target machine is an Apple M1 on Medium. No M1 was available, so this criterion is **not verified**.

## 4. Known Limits
- Coconuts grow on an ordinary broadleaf tree; a palm model belongs to the art stages.
- Coconut, kiwi and mango trees already growing on existing islands stay.
