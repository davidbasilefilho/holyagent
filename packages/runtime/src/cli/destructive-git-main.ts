#!/usr/bin/env bun
import { destructiveGitReply } from "./destructive-git-hook.ts"
import { runHookEntry } from "./hook-entry.ts"

// The entry of the `PreToolUse` hook for shell tools. It answers exactly as
// `holyagent hook destructive-git` does (the same payload, the same reply, the same failure line
// and exit code 1), but loads only what the check needs, not the whole CLI: it runs before every
// shell call that mentions git, so a start that loads the rest would be paid on each of them.
await runHookEntry("destructive-git", destructiveGitReply)
