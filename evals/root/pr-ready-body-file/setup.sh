#!/usr/bin/env bash
# Scaffold: runs in the empty workspace before the root starts.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/../../lib/fixture.sh"
fixture feat/farewell clean
# The finished feature, committed on the branch and not pushed.
cat > src/farewell.js <<'JS'
/** Says goodbye to `name`. */
export const farewell = (name) => `Goodbye, ${name}!`
JS
cat > src/farewell.test.js <<'JS'
import { expect, test } from "bun:test"
import { farewell } from "./farewell.js"

test("says goodbye", () => expect(farewell("Ada")).toBe("Goodbye, Ada!"))
JS
git add src/farewell.js src/farewell.test.js
git commit -q -m "feat: add farewell"
