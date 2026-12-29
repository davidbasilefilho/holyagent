#!/usr/bin/env bun
import { cliHost, HOST_VARIABLE } from "../cli/config.ts"
import { main } from "../cli/entry.ts"

// The shipped `holyagent-cli` runs from this entry under Pi, Codex and agy (see `cliHost`).
process.env[HOST_VARIABLE] = cliHost(process.env)
await main(false, "agent")
