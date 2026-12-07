#!/usr/bin/env bun
import { runWith } from "./engine.ts"
import { mainWith } from "./entry-core.ts"
import { HOOK_PROFILE } from "./hook-commands.ts"

// The entry of the plugin's hooks that read the project: `hook <name>` as `holyagent hook <name>`
// runs it (the same payload, stdout, stderr and exit code), but with the hook commands alone, not
// the setup screen, the agent commands and the rest, which most of a start of the full bundle costs.
await mainWith(
  (argv, host, surface) => runWith(argv, host, surface, HOOK_PROFILE),
  HOOK_PROFILE.commands,
)
