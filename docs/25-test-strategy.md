# 25 · Test strategy

How the project approaches quality. A stable document, revisited quarterly (see the end); it is not a plan for one release. Written 23 December 2026 against v0.86.2.

**What it assumes**

- **Product:** a single-player voxel island life sim in the browser (three.js, TypeScript, about 70 plugins over an SDK), shipped as one self-contained `dist/index.html` that runs from `file://`, plus a macOS app; saves live in IndexedDB; a mod SDK is public.
- **Team:** one owner-developer, AI coding agents writing roughly 40% of commits, one occasional contributor; no dedicated QA.
- **Cadence:** continuous — every merge to `main` is versioned and published to GitHub Pages automatically, often several releases a day.
- **Constraints:** no QA budget beyond GitHub-hosted runners (no GPU), no backend, no accounts, no regulated data.

## 1. Scope and objectives

**Objective:** a player who opens any published build keeps their island, and the island behaves the same on every supported engine. Everything else ranks below those two.

**In scope**

- Simulation correctness: time, economy, flora, residents, quests, festivals — everything on the 20 Hz fixed step.
- Save integrity: codec, per-plugin and per-component `version` + `migrations`, partial-load fallback and the backup slot.
- Determinism: island events drawn from `api.random` reproduce from the island seed.
- Architecture rules that protect the above: layer boundaries, plugin dependency graph, SDK export surface, file size.
- The shipped artifact: one HTML file, no network, working from `file://` in Chromium and WebKit (Safari and the macOS app shell).
- Render cost per quality level (draw calls, triangles, pass counts).
- Russian and English text completeness.
- Mod SDK contract, exercised through `mods/beehives`.

**Out of scope**

- Third-party mods beyond the bundled one — we test the contract, not the ecosystem.
- Subjective art quality and "feel"; these go to owner playtests and the concept-gap audits in `docs/audits/`.
- Windows/Linux desktop packaging (none exists) and mobile browsers until roadmap stage 17 ("Devices and players") starts.
- Balance tuning: we test that config values are honoured, not that they are fun.

## 2. Test levels

| Level | What it covers here | Where | Owner |
|---|---|---|---|
| Static | `tsc` strict, oxlint (layers, import cycles), Prettier | `npm run check` | Author of the change (human or agent) |
| Unit | Pure modules: physics, pathfinding, mesher, generation, save codec, plugin systems against `tests/helpers/fakeApi.ts` | `tests/engine/`, `tests/plugins/` | Author |
| Architecture | Boundaries, plugin graph, `Math.random` allow-list, SDK exports, docs links | `tests/architecture/` | Owner — changes to these files need explicit owner review |
| Integration | Several plugins on a headless island; every migration step | `tests/integration/` | Author |
| System | Built one-file game walked in a real browser | `tests/e2e/` (pull request), `tests/ci/` (GitHub-only) | Author writes, CI executes |
| Acceptance | Owner plays the published build; checklist per roadmap stage | Manual, GitHub Pages | Owner |

Two ownership rules are specific to this team:

1. **The author adapts tests to their change, so the author cannot be the only reviewer of a deleted or loosened assertion.** Any diff that removes an `expect`, raises a budget, or adds a file to the `Math.random` allow-list is called out in the pull request description and approved by the owner.
2. **Acceptance has one person.** It is therefore limited to what automation cannot judge: readability of a new screen, whether a cutscene lands, whether a new mechanic is discoverable.

The pyramid is intentionally bottom-heavy: about 260 Vitest files against 17 browser walks. Walks are slow on a software GPU (Chromium needs 9 shards), so a new walk must justify itself against an integration test on the headless island.

## 3. Test types

**Done, in priority order**

- **Functional (simulation):** Vitest on headless systems. This is the bulk of the effort and stays there.
- **Save compatibility:** a migration test per version step, plus a played save from the previous release loaded by the current build (`tests/ci/save-compat.e2e.ts`).
- **Long-run soak:** a simulated year on one island (`tests/ci/year.e2e.ts`) to catch soft-locks, runaway entity counts and seasonal edge cases that a single day never reaches.
- **Shaders:** every program the game makes compiles, with the whole cast dyed and in everything there is to wear, on Low, Medium and High (`tests/ci/programs.e2e.ts`): the built game does not ask, and what a broken program draws is silently missing.
- **Packaging:** the file opened from disk with nothing beside it (`tests/ci/file.e2e.ts`); the site edition over HTTP, without a network and with models that cannot be had (`tests/ci/site.e2e.ts`); build size diff commented on each pull request.
- **Performance as render cost:** per-quality-level budgets of draw calls and triangles (`tests/e2e/quality.e2e.ts`). Deterministic on CI, unlike frame time.
- **Cross-engine:** Chromium and WebKit on every pull request; Firefox nightly.
- **Localization:** every string present in both languages (`tests/architecture/i18n.test.ts`).
- **Supply-chain security:** `npm audit` on pull requests and weekly; CodeQL default setup.

**Deprioritized, with reasons**

| Type | Why it is deprioritized | What would change that |
|---|---|---|
| Load and scalability | There is no server; the only "load" is entity count, covered by the year soak | Any online feature |
| Penetration testing, auth, privacy | No accounts, no backend, no personal data leaves the device | Cloud saves or mod distribution from a hosted catalogue |
| Frame-time (ms) gating in CI | Runners use SwiftShader; milliseconds there say nothing about a real GPU and would flake | A self-hosted GPU runner |
| Pixel-diff visual regression | Software rendering and shader changes produce noisy diffs; triage would cost more than the bugs found. Captures stay manual (`npm run shots`) | A stable art direction after stages 20–24 |
| Full WCAG audit | The world is a canvas; screen-reader support is not a realistic target now. We keep only keyboard reachability of windows and text contrast on the glass UI | Public launch outside the current audience |
| Firefox on pull requests | It needs a headed run under xvfb and has the smallest share of the three engines; nightly is enough | Two Firefox-only escapes in a quarter |
| Usability studies | One owner, no recruiting budget; replaced by owner playtests and contributor feedback | Onboarding stage 18 reaching external players |
| Mod sandboxing security | Mods run with page privileges by design; documented, not tested | A mod browser inside the game |

## 4. Entry and exit criteria

**Entry (what triggers execution)**

- _While working:_ `tsc --noEmit` and the Vitest file for the changed module only. No full run locally.
- _Every push:_ lint, format, types, all unit/integration/architecture tests, i18n.
- _Pull request touching game files:_ build once, then walks in Chromium and WebKit, file-on-disk, year soak, previous-release save, size report. Documentation-only pull requests skip the build.
- _Pull request into `main`:_ additionally the release rule — the change is described in a file of `changes/`.
- _Nightly on `main`:_ everything in three engines.
- _Saved-data shape changed:_ a migration step and its test exist before review starts. This is an entry criterion for review, not a finding during it.

**Exit (what allows a merge, which is a release)**

- All required jobs green; no test skipped or quarantined. An everyday walk (`playwright.config.ts`) that fails on GitHub gets one more try by itself; one that passes only then is named in the run's summary and is looked into. The GitHub-only suites (`playwright.ci.config.ts`) and the unit tests get no second try.
- No loosened assertion or raised budget without owner sign-off in the pull request.
- Size growth above 5% is acknowledged in the description (the job warns, it does not block). A game file over 100 MB does block, there and before publishing (`tools/size_limit.mjs`).
- Roadmap items touched are ticked in `docs/04-roadmap.md`.

**Exit for a roadmap stage:** the above, plus one owner playthrough of the stage's checklist on the published build in Safari and Chrome on real hardware, and a nightly run green on the commit.

**Stop-the-line:** a red nightly on `main` or any report of a lost island blocks further merges until fixed or reverted. Because publishing is automatic, revert is the default response; fixing forward is the exception.

## 5. Risk analysis

| Risk | Impact 1-5 | Likelihood 1-5 | Mitigation |
|---|---|---|---|
| A player's island is lost or silently altered after an update. The played-save check covers only the previous release, but players skip dozens of versions at this cadence | 5 | 3 | Keep the per-step migration tests; add a small corpus of played saves from milestone releases (for example every tenth minor) and load all of them in `save-compat`; keep the backup-slot path under test |
| A regression reaches players within minutes because merge equals publish and Firefox, plus anything nightly-only, runs after the fact | 4 | 3 | Stop-the-line rule; revert-first policy; consider publishing from the last nightly-green commit if escapes exceed two a quarter |
| Tests weakened to get green: the same author, often an agent, changes code and its tests | 4 | 3 | Owner review of removed assertions, raised budgets and allow-list additions; architecture tests owner-gated; quarterly sample audit of 20 test diffs |
| Real-GPU performance regresses while CI stays green, since budgets count calls and triangles, not milliseconds | 4 | 3 | `npm run profile` on the owner's hardware before each stage exit, compared to `docs/audits/23-performance-baseline.md`; hot-path allocation rule enforced in review |
| WebKit-only rendering or storage failure (Safari, macOS app) | 4 | 2 | WebKit walks on every pull request; owner acceptance in real Safari, because Playwright WebKit is not Safari |
| Determinism drift: island outcomes depend on `Math.random`, frame rate or iteration order, breaking save reproducibility | 3 | 2 | Allow-list in `tests/architecture/random.test.ts` may only shrink; headless-island test replays a seed twice and compares state |
| A plugin reaches around the SDK or a public SDK change breaks mods | 3 | 2 | Boundary and SDK-export tests; `mods/beehives` built and loaded in CI as the canary |
| The single file stops working offline (a stray `fetch`, a non-inlined worker or asset) | 4 | 1 | `tests/ci/file.e2e.ts` in both engines on every pull request |

## 6. Test environment requirements

**Environments**

- _Local:_ Node 26, type-check and targeted Vitest. Nothing slower unless the owner asks.
- _GitHub-hosted runners (Ubuntu, no GPU):_ Chromium on SwiftShader, WebKit, Firefox headed under xvfb. This is the only shared environment.
- _Published build on GitHub Pages:_ serves as production and as the acceptance environment. There is no staging; the mitigation is revert speed, not a second environment.
- _Owner hardware:_ a Mac with a real GPU for Safari, the macOS app and profiling. It is the single source of truth for frame time.

**Test data**

- Islands are generated from fixed seeds inside each test; walks create their own island so they shard freely.
- `tests/helpers/storyIsland.ts` and `tests/helpers/saves.ts` provide prepared states; prefer extending them to hand-building state in a test.
- Played saves from released versions are data, not code: produced by building the old tag and playing it in CI today; the milestone corpus in section 5 would be committed fixtures.
- Time is driven by the simulation clock, never the wall clock.

**Third-party stubs**

- There are none, and that is a property to defend: no backend, analytics or CDN. The file-on-disk walk doubles as the proof that no network dependency crept in.
- IndexedDB is the one platform dependency with engine-specific behaviour; it is exercised for real in walks and replaced by the in-memory codec path in unit tests.

## 7. Resources

| Role | Headcount | Responsibility |
|---|---|---|
| Owner-developer | 1 | Acceptance, review of weakened tests, stage sign-off, real-hardware profiling |
| AI coding agents | On demand | Write and adapt tests with each change; no authority to merge or loosen gates |
| Occasional contributor | ~0.1 | Same author duties; a second pair of eyes for playtests |
| Dedicated QA | 0 | Not planned; the strategy is designed to work without one |

**Tooling:** Vitest, Playwright, oxlint, CodeQL, `npm audit` — all free. No paid tooling is proposed.

**Budget direction**

- The only metered cost is CI time: a game-touching pull request fans out to about 15 jobs. Hold that flat; new walks must replace or merge with existing ones unless they cover a risk in section 5.
- First money, if any appears: one self-hosted or rented GPU runner. It converts two deprioritized types (frame-time gating, visual diffs) into affordable ones and addresses the fourth risk directly.
- Second: a real-device Safari/iOS check, tied to roadmap stage 17.
- Not worth buying: test management tools, a device farm, a visual-diff SaaS.

## 8. Metrics and reporting

| Metric | Source | Cadence | Audience |
|---|---|---|---|
| Escaped defects by class (save, simulation, render, packaging) with the level that should have caught them | Linear issues tagged on triage | Per incident; reviewed monthly | Owner |
| Save-related incidents | Linear | Immediately | Owner; target is zero |
| Nightly pass rate and flaky tests by name | Nightly workflow history | Weekly | Owner |
| Pull-request pipeline duration, p50 and p90 | GitHub Actions | Monthly | Owner |
| Build size, raw and gzip | Size comment per pull request | Each pull request | Author and owner |
| Frame cost per quality level against budget | `tests/e2e/quality.e2e.ts` output | Each pull request | Author |
| Real-hardware frame time against baseline | `npm run m1 -- frame` | Each stage exit | Owner |
| `Math.random` allow-list length | `tests/architecture/random.test.ts` | Quarterly | Owner; must not grow |
| Count of loosened assertions and raised budgets | Pull-request descriptions | Quarterly audit | Owner |

Deliberately not tracked: line coverage percentage and raw test counts. On a codebase where authors generate tests cheaply, both rise without quality rising. Escaped defects mapped to the level that missed them is the number that changes decisions.

Reporting is lightweight because the audience is one person: the pull-request checks and size comment, the nightly status, and a short quarterly note appended to `docs/audits/` listing escapes, flaky tests removed or fixed, and budget changes.

## Review cadence

Revisit quarterly, next in March 2027. Revisit immediately if any of these happen:

- An online feature, account system or hosted mod catalogue is planned — this reverses most of the security and load deprioritizations.
- Roadmap stage 17 (devices) starts — this adds mobile and touch to scope.
- A lost-island incident occurs.
- A GPU runner becomes available.
- The team grows beyond one reviewer.
