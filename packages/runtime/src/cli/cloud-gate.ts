#!/usr/bin/env bun
import { inCloudSession } from "@holyagent/core/vcs/identity.ts"

// The entry of the `PreToolUse` hook of the root rules. Only a claude.ai cloud session needs that
// hook, where the plugin's hooks can join after the first prompt, so everywhere else this exits
// before it loads anything: a tool call there costs a bare start. In a cloud session the hook runs
// before every tool that acts, so it starts `root-rules.js`, which holds only what the rules need,
// not the CLI; under load a slow start is a hook that the host's ten second limit skips.
if (inCloudSession(process.env)) {
  // A computed specifier, so the bundler leaves it alone: `root-rules.js` is the sibling file of
  // the plugin, not part of this entry.
  await import(new URL("./root-rules.js", import.meta.url).href)
}
