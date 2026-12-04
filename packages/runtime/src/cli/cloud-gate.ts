#!/usr/bin/env bun
import { inCloudSession } from "../vcs/identity.ts"

// The entry of the `PreToolUse` hook of the root rules. Only a claude.ai cloud session needs that
// hook, where the plugin's hooks can join after the first prompt, so everywhere else this exits at
// once and the host never pays to load the CLI bundle for each tool call. In a cloud session the
// bundle runs as it would have been started directly, with the arguments that follow this file.
// `hook root-rules` makes the same check for itself, so the gate only saves the time.
if (inCloudSession(process.env)) {
  // A computed specifier, so the bundler leaves it alone: `holyagent.js` is the sibling file of
  // the plugin, not part of this entry.
  await import(new URL("./holyagent.js", import.meta.url).href)
}
