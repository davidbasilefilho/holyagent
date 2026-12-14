// Stands in for a type check and a lint: passes unless a `FAIL` file exists.
import { existsSync } from "node:fs"

if (existsSync("FAIL")) {
  console.error("check failed: a FAIL file exists")
  process.exit(1)
}
