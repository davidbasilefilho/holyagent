# Standalone Claude Code

This route is for the retained [legacy Claude integration](../usage.md#legacy-claude-integration-reference), not managed Codex Cloud. For the supported T3 workflow, use [T3 Code and Pi](t3-pi.md) instead.

Use the authorized HolyAgent plugin source in Claude Code and the intended [Claude scope](../usage.md#install-scopes). Install the plugin separately through Claude Code's native plugin interface if it is not already installed. Review the settings plan before applying. For user scope:

```sh
holyagent setup claude --scope user --non-interactive --dry-run
```

If the reviewed writes are authorized, omit `--dry-run` and keep the same target and scope. Do not change project instructions, permissions or existing user choices as part of this setup. Verify the plugin in the selected scope in a new Claude Code session. Report a missing plugin, unavailable scope or unverified startup without switching to another harness.
