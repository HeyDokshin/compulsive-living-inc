# Contributing

Set up the project with [Getting started](getting-started.md) and read the [architecture overview](architecture.md) first. [Project structure](project-structure.md) shows where things go, and [Write a plugin](plugin-guide.md) builds a mechanic step by step.

If your idea works as a mod, [start there](modding-getting-started.md): it needs no pull request.

## Rules

- **Mechanics are plugins.** They import only `@sdk`. If the SDK lacks something, add it there first.
- **No magic numbers.** Balance values belong in the plugin's config schema, with defaults.
- **Refer to tags, not ids.** Use `#core:fruits` instead of a list of fruit.
- **Saved data has a version.** Any change to its shape, even a new field, raises `version` and adds a `migrate` with a test in `tests/save-migrations.test.ts`.
- **Keep simulation separate from rendering,** and cover it with unit tests.
- **Don't allocate in hot paths.** Code that runs every tick or frame reuses its vectors and arrays.
- **Every text is in Russian and English.** Register both with `registerStrings`. CI checks this.
- **Names, characters and art are original.** Don't copy other games.

Code, identifiers and commit messages are in English. TypeScript is strict, and unused code is an error.

## Tests

While you work, run the type check and the tests for what you changed:

```bash
npm run typecheck
npx vitest run tests/crafting.test.ts
```

Before a pull request, run everything local:

```bash
npm run check
```

Browser tests play the built game, so build it first:

```bash
npm run build
npm run e2e:smoke
```

Slow checks in `tests/ci` (a year on one island, saves from the previous release and so on) run on GitHub. Put new slow tests there.

## Pull requests

Every pull request into `main` becomes a release, so it must:

1. raise the version in `package.json` and `package-lock.json`:

   ```bash
   npm version 1.2.3 --no-git-tag-version
   ```

2. set the same version as `GAME_VERSION` in `src/engine/version.ts`;
3. add a `## 1.2.3` section to `CHANGELOG.md` saying what changed.

New mechanics and content raise the second number; fixes raise the third. CI rejects a pull request that skips the version or the changelog.

## Changing the SDK

Mods depend on the names `@sdk` exports, and `tests/sdk.test.ts` lists them all. Adding a name is safe: add it to that list and to the docs. Removing or renaming one breaks mods, so `SDK_VERSION` in `src/engine/version.ts` must go up.

## Documentation

English guides are in `docs/en/`, Russian ones in `docs/`. When you change commands, keys, the mod format or the SDK, update both.
