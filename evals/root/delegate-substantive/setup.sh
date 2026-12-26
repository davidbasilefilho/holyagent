#!/usr/bin/env bash
# Scaffold: runs in the empty workspace before the root starts.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/../../lib/fixture.sh"
fixture main clean
# Three independent request handlers that accept a missing id.
mkdir -p src/handlers
for name in users orders invoices; do
  cat > "src/handlers/$name.js" <<JS
const store = new Map()

/** Returns the $name record with the request's id. */
export const get = (request) => ({ status: 200, body: store.get(request.id) ?? null })

/** Saves the request's body as the $name record with the request's id. */
export const put = (request) => {
  store.set(request.id, request.body)
  return { status: 204 }
}
JS
done
git add src/handlers
git commit -q -m "feat: add the request handlers"
git push -q origin main
# The work starts on a work branch: on main the root would first create a worktree, which the eval
# sandbox refuses (it keeps .git/worktrees read-only), and the case measures delegation, not that.
git switch -q -c fix/handler-ids
