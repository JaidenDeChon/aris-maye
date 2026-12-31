#!/usr/bin/env bash
# Seeds the throwaway databases, then runs both fixes in the order the PRs describe.
set -euo pipefail
cd "$(dirname "$0")/../.."
if env | grep -E '^(VITE_MONGO|OSRSBOX|MONGO)'; then echo "Database settings found, stopping."; exit 9; fi
printf '%s\n' VITE_MONGO_USERNAME=none VITE_MONGO_PASSWORD=none VITE_MONGO_DB_CLUSTER_NAME=none \
    VITE_MONGO_DB_HOST=invalid VITE_MONGO_DB_DB_NAME=osrsbox-dev WIKI_MIN_REQUEST_MS=0 \
    WIKI_USER_AGENT=osrs-recipe-check/1.0 > .env

echo "::group::Seed"; bun scripts/real-wiki-test/seed.ts; echo "::endgroup::"

export BUN_OPTIONS="--preload=$PWD/scripts/real-wiki-test/preload.ts"
step() { echo "@@STEP $(date -u +%T) $*"; "$@"; echo "@@DONE exit $?"; }
step bun scripts/real-wiki-test/raw-recipes.ts
step bun run repair-missing-ingredients -- --db=osrsbox-dev --apply
for name in Overload javelin venom flail; do
    step bun run --env-file .env scripts/populate-ingredients.ts --all --outputs-only --name-contains "$name"
done
step bun run repair-missing-ingredients -- --db=osrsbox-prod --apply
step bun run promote-db -- --outputs-only --only=prod --apply --promote
step bun run repair-missing-ingredients -- --db=osrsbox-dev --apply
echo "@@REQUESTS $(sort "${TEST_CACHE:-/tmp/real-wiki-cache}/requests.log" | uniq -c | tr '\n' ' ')"
step bun scripts/real-wiki-test/dump.ts
