---
description: Targeted check (typecheck + matching Vitest files) for the modules changed in this session
argument-hint: [test file or folder]
allowed-tools: Bash(npx tsc --noEmit), Bash(npx vitest run:*), Bash(git diff:*), Bash(git status:*)
---

Run the fast check that `CLAUDE.md` prescribes during work:

1. `npx tsc --noEmit`
2. `npx vitest run $ARGUMENTS`

If no argument is given, take the changed files from `git status --short` and `git diff --name-only`, and run only the test files that cover them (`tests/engine/<area>/`, `tests/plugins/<id>/`, `tests/integration/`, `tests/architecture/`). Never call `npx vitest run` without a path.

Do not run `npm run check`, `npm test`, e2e or anything under `tests/ci` unless the user asked for the full run.

Report the result plainly: on failure, show the failing test names and their output; if a changed module has no test, say so.
