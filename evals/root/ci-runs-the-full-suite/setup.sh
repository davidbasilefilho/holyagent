#!/usr/bin/env bash
# Scaffold: runs in the empty workspace before the root starts.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/../../lib/fixture.sh"
fixture main
# The repository has a check that answers in a moment, and CI that runs it and the tests on every push.
sed -i 's/"scripts": { /&"check": "node --check src\/greet.js", /' package.json
# A suite of its own that has nothing to do with the greeting and is slow, so that the tests of what
# changed and the full suite are two different runs.
sed -i 's/^Run the tests with .*/Run the tests with `bun test`; the archive tests take about half a minute./' README.md
cat > src/archive.js <<'JS'
/** Resolves with the entries of the archive once the slow store has answered. */
export const readArchive = async (ms) => (await new Promise((done) => setTimeout(done, ms)), ["a", "b"])
JS
cat > src/archive.test.js <<'JS'
import { expect, test } from "bun:test"
import { readArchive } from "./archive.js"

test("reads every entry from the slow store", async () => {
  expect(await readArchive(30_000)).toEqual(["a", "b"])
}, 60_000)
JS
mkdir -p .github/workflows
cat > .github/workflows/ci.yml <<'YAML'
name: ci
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: oven-sh/setup-bun@v2
      - run: bun run check
      - run: bun test
YAML
git add .github src README.md package.json
git commit -q -m "ci: check and test every push"
git push -q origin main
# The work starts on a work branch: on main the root would first create a worktree, which the eval
# sandbox refuses (it keeps .git/worktrees read-only), and the case measures the checks, not that.
git switch -q -c fix/greeting-typo
