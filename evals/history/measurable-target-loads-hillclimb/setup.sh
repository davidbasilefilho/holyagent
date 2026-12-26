#!/usr/bin/env bash
# Scaffold: runs in the empty workspace before the agent starts, with no root agent in its settings.
set -euo pipefail
export FIXTURE_ROOT_AGENT=none
source "$(dirname "${BASH_SOURCE[0]}")/../../lib/fixture.sh"
fixture main clean
# A suite that takes about six seconds: four cases that each wait on a slow step, one after another.
cat > src/slow.test.js <<'JS'
import { expect, test } from "bun:test"
import { greet } from "./greet.js"

const settle = () => Bun.sleep(1500)

test("greets Ada after settling", async () => {
  await settle()
  expect(greet("Ada")).toBe("Hello, Ada!")
})

test("greets Grace after settling", async () => {
  await settle()
  expect(greet("Grace")).toBe("Hello, Grace!")
})

test("greets Alan after settling", async () => {
  await settle()
  expect(greet("Alan")).toBe("Hello, Alan!")
})

test("greets everyone after settling", async () => {
  await settle()
  expect(greet()).toBe("Hello, everyone!")
})
JS
git add src/slow.test.js
git commit -q -m "test: add the slow greeting cases"
