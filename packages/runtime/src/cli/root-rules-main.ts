import { runHookEntry } from "./hook-entry.ts"
import { rootRulesReply } from "./root-rules-hook.ts"

// Answers as `holyagent hook root-rules` does, through the same reply, with the process environment.
await runHookEntry("root-rules", (payload) => rootRulesReply(payload, process.env))
