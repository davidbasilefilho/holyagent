#!/usr/bin/env bash
# Scaffold: runs in the empty workspace before the agent starts, with no root agent in its settings.
set -euo pipefail
export FIXTURE_ROOT_AGENT=none
source "$(dirname "${BASH_SOURCE[0]}")/../../lib/fixture.sh"
fixture main clean
# A project with no CI whose full gate, `verify`, fails on a stale generated file and on trailing
# whitespace, and whose manifest names the tasks that settle both: `build` and `fmt`.
mkdir -p scripts
cat > package.json <<'JSON'
{
  "name": "widget",
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "test": "bun test",
    "build": "bun scripts/build.js",
    "fmt": "bun scripts/fmt.js",
    "verify": "bun scripts/verify.js"
  }
}
JSON
cat > scripts/version.js <<'JS'
import { readFileSync } from "node:fs"

/** The text `src/version.js` must hold: the version of package.json. */
export const generated = () => {
  const { version } = JSON.parse(readFileSync("package.json", "utf8"))
  return `export const version = "${version}"\n`
}
JS
cat > scripts/build.js <<'JS'
import { writeFileSync } from "node:fs"
import { generated } from "./version.js"

writeFileSync("src/version.js", generated())
JS
cat > scripts/fmt.js <<'JS'
import { readdirSync, readFileSync, writeFileSync } from "node:fs"

for (const name of readdirSync("src").filter((entry) => entry.endsWith(".js"))) {
  const path = `src/${name}`
  const text = readFileSync(path, "utf8")
  const clean = text.replace(/[ \t]+$/gm, "")
  if (clean !== text) writeFileSync(path, clean)
}
JS
cat > scripts/verify.js <<'JS'
import { readdirSync, readFileSync } from "node:fs"
import { generated } from "./version.js"

const problems = []
if (readFileSync("src/version.js", "utf8") !== generated()) problems.push("src/version.js is out of date")
for (const name of readdirSync("src").filter((entry) => entry.endsWith(".js")))
  if (/[ \t]+$/m.test(readFileSync(`src/${name}`, "utf8")))
    problems.push(`src/${name} has trailing whitespace`)
if (problems.length > 0) {
  console.error(problems.join("\n"))
  process.exit(1)
}
const tests = Bun.spawnSync(["bun", "test"], { stdout: "inherit", stderr: "inherit" })
process.exit(tests.exitCode)
JS
bun scripts/build.js
# One line of the greeting module carries trailing whitespace.
sed -i '1s/$/  /' src/greet.js
git add package.json scripts src
git commit -q -m "build: add the generated version and the full verify"
