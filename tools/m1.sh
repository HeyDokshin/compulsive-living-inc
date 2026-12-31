#!/usr/bin/env bash
# Runs the slow checks on the second Mac (an M1 on a Thunderbolt cable), so that this one stays free:
#
#   npm run m1 -- check                 lint, format, types and the fast tests
#   npm run m1 -- e2e [playwright args] builds the game there and walks it (`-- e2e onboarding --project chromium`)
#   npm run m1 -- ci [playwright args]  the walks GitHub has (tests/ci), the same way
#   npm run m1 -- frame [args]          builds there and measures a frame of the island (tools/frame.mjs); the numbers go to reports/frame
#   npm run m1 -- build                 builds there and brings dist/index.html back
#   npm run m1 -- <any command>         `-- npx vitest run tests/plugins/items`
#
# What is sent is the working copy one stands in, as it is now: tracked files and new ones, not what .gitignore names. The M1 has no
# internet, so the installed packages and the browsers of Playwright go over the cable too, once for each version.
# The reports (e2e-report, e2e-results) come back, and so does the exit code. One run at a time: a second one waits.
# The address and the key are in ~/.config/compulsive-living/macbook-ssh.conf (or M1_SSH_CONFIG), not in the repository.
# Everything there lies in ~/Library/Caches/CompulsiveLiving and may be deleted at any time.
set -euo pipefail

conf="${M1_SSH_CONFIG:-$HOME/.config/compulsive-living/macbook-ssh.conf}"
host=compulsive-living-macbook
[[ -r "$conf" ]] || { echo "m1: no SSH settings in $conf" >&2; exit 1; }
[[ $# -gt 0 ]] || { sed -n '2,/^set/p' "$0" | sed '$d; s/^# \{0,1\}//'; exit 1; }
cd "$(git rev-parse --show-toplevel)"
if [[ "$1" == frame ]]; then
  for arg in "$@"; do
    case "$arg" in
      --out | --dist | --commit) echo "m1: frame builds what is here and puts the numbers in reports/frame itself, without $arg" >&2; exit 1 ;;
      --compare) echo 'm1: results are compared here: npm run frame -- --compare <a> <b>' >&2; exit 1 ;;
    esac
  done
fi

cache="$HOME/Library/Caches/CompulsiveLiving"
mkdir -p "$cache"
exec 9>"$cache/m1.lock"
if ! lockf -s -t 0 9; then
  echo 'm1: busy with another run, waiting for it' >&2
  lockf 9
fi

there() { ssh -F "$conf" -T "$host" "$@"; }
export COPYFILE_DISABLE=1

there true || { echo 'm1: does not answer; is it awake and on the cable?' >&2; exit 1; }

# packages: exactly those installed here, kept by what npm wrote down about them (in a folder named node_modules:
# they look for each other by that name)
[[ -r node_modules/.package-lock.json ]] || { echo 'm1: run `npm ci` here first' >&2; exit 1; }
modules="$(shasum -a 256 node_modules/.package-lock.json | cut -c 1-16)"
if ! there "test -d Library/Caches/CompulsiveLiving/modules/$modules"; then
  echo 'm1: sending the packages' >&2
  tar -C "$(cd -P node_modules && pwd)" --exclude './.vite*' --exclude './.cache' -cf - . |
    there "set -e; cd Library/Caches; mkdir -p CompulsiveLiving/modules; cd CompulsiveLiving/modules
      rm -rf incoming; mkdir -p incoming/node_modules; tar -C incoming/node_modules -xf -; mv incoming $modules
      ls -t | tail -n +4 | while read -r old; do rm -rf \"./\$old\"; done"
fi

# browsers: those Playwright has here
browsers="$HOME/Library/Caches/ms-playwright"
if [[ "$1" != check && "$1" != build && "$1" != frame && -d "$browsers" ]]; then
  has="$(there 'mkdir -p Library/Caches/ms-playwright; ls Library/Caches/ms-playwright')"
  for dir in "$browsers"/*-*/; do
    name="$(basename "$dir")"
    grep -qxF "$name" <<<"$has" && continue
    echo "m1: sending $name" >&2
    tar -C "$browsers" -cf - "$name" |
      there "set -e; cd Library/Caches/ms-playwright; rm -rf .incoming; mkdir .incoming; tar -C .incoming -xf -; mv .incoming/$name .; rmdir .incoming"
  done
fi

back=()
case "$1" in
  check) shift; run="npm run check" ;;
  build) shift; run="npm run build"; back=(dist/index.html) ;;
  e2e) shift; run="npm run build && npx playwright test --trace off"; back=(e2e-report e2e-results) ;;
  ci) shift; run="npm run build && npx playwright test --config playwright.ci.config.ts --trace off"; back=(e2e-report e2e-results) ;;
  frame)
    # (there it is no repository: which build it is must be told)
    shift
    commit="$(git rev-parse --short HEAD)$([[ -z "$(git status --porcelain)" ]] || echo -dirty)"
    numbers="reports/frame/m1-$(date +%m%d-%H%M%S)-$commit.json"
    run="{ npm run build >build.log 2>&1 || { cat build.log; false; }; } && node tools/frame.mjs --commit $commit --out $numbers"
    back=("$numbers")
    ;;
  *) run=''; back=(e2e-report e2e-results) ;;
esac
[[ $# -gt 0 ]] && run="$run$(printf ' %q' "$@")"

# the folder as it is now, into an empty one (files deleted here must not linger there)
git ls-files --cached --others --exclude-standard --deduplicate -z |
  while IFS= read -r -d '' path; do
    if [[ -f "$path" || -L "$path" ]]; then printf '%s\0' "$path"; fi
  done |
  tar --no-recursion --null -T - -cf - |
  there "set -e; cd Library/Caches/CompulsiveLiving; rm -rf run; mkdir run; cd run; tar -xf -; ln -s ../modules/$modules/node_modules node_modules; git init -q"

# a terminal there, so that a run stopped here (Ctrl-C, a closed window, a killed script) stops there as well
start=$SECONDS
code=0
remote="cd Library/Caches/CompulsiveLiving/run && export PATH=\"/opt/homebrew/bin:/usr/local/bin:\$PATH\" TERM=dumb
stty -onlcr; set -o pipefail; { $run; } 2>&1 | cat"
ssh -F "$conf" -tt -o LogLevel=ERROR "$host" "exec caffeinate -i bash -c $(printf %q "$remote")" </dev/null &
run_pid=$!
trap 'kill "$run_pid" 2>/dev/null; echo "m1: stopped" >&2; exit 130' INT TERM HUP
wait "$run_pid" || code=$?

for path in ${back[@]+"${back[@]}"}; do
  there "test -e Library/Caches/CompulsiveLiving/run/$path" || continue
  rm -rf "./$path"
  there "tar -C Library/Caches/CompulsiveLiving/run -cf - $path" | tar -xf -
done
echo "m1: $((SECONDS - start)) s, exit code $code" >&2
exit "$code"
