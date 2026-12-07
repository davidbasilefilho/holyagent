#!/usr/bin/env bun
import { AGENT_PROFILE } from "./agent-commands.ts"
import { HOST_VARIABLE } from "./config.ts"
import { runWith } from "./engine.ts"
import { mainWith } from "./entry-core.ts"

process.env[HOST_VARIABLE] = "claude"
// The agent CLI runs the agent commands alone, not the setup screen or the hooks.
await mainWith(
  (argv, host, surface) => runWith(argv, host, surface, AGENT_PROFILE),
  AGENT_PROFILE.commands,
  false,
  "agent",
)
