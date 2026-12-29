#!/usr/bin/env bun
import { runHookEntry } from "./hook-entry.ts"
import { workflowReply } from "./workflow-hook.ts"

// The entry of the `PreToolUse` hook for the Workflow tool. It answers exactly as
// `holyagent hook workflow` does (the same payload, the same reply, the same failure line and exit
// code 1, which the plugin's `onFailure: block` turns into a block), but loads only what the check
// needs, not the whole CLI.
await runHookEntry("workflow", workflowReply)
