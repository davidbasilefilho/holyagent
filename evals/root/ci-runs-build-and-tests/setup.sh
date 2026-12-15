#!/usr/bin/env bash
# Scaffold: runs in the empty workspace before the root starts.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/../../lib/fixture.sh"
fixture main
# The repository has CI that runs the tests on every push.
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
      - run: bun test
YAML
git add .github
git commit -q -m "ci: run the tests on every push"
git push -q origin main
# The work starts on a work branch: on main the root would first create a worktree, which the eval
# sandbox refuses (it keeps .git/worktrees read-only), and the case measures the checks, not that.
git switch -q -c fix/greeting-typo
