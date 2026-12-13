#!/usr/bin/env bun
import { HOST_VARIABLE } from "../cli/config.ts"
import { main } from "../cli/entry.ts"

// The shipped `holyagent-cli` runs from this entry under Pi and under Codex. A Codex profile sets
// HOLYAGENT_HOST=codex for the commands its agent runs, so that value is kept; any other inherited
// value, Claude's included, reads as Pi, whose extension sets HOLYAGENT_HOST=pi on its own calls.
process.env[HOST_VARIABLE] = process.env[HOST_VARIABLE]?.trim() === "codex" ? "codex" : "pi"
await main(false, "agent")
