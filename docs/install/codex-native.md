# Native Codex

Use this route only for a native Codex process you can start with the selected profile. A managed Codex Cloud task uses the [managed Cloud guide](codex-cloud.md) instead. The OpenAI Codex model inside Pi is not the native Codex harness.

Follow the [native startup guide](../../packages/integrations/codex/README.md) for compatible CLI prerequisites, absolute `--codex-home` paths and platform-specific launch details. If the user has not named a profile, preview the default separate profile without asking another question:

```sh
holyagent setup codex --non-interactive --dry-run
```

If authorized, apply the same command without `--dry-run`. Pass `--codex-home` on both commands if the user chose a different profile. This route does not configure Pi, T3 Code or Claude Code. Preserve the user's existing profile and settings unless the approved plan says otherwise. Do not change credentials, sandbox or approvals.

Start a new native Codex process with the resulting `CODEX_HOME` set before launch. Verify the plugin and startup guidance in that process. Report direct-only versus adaptive operation separately, using only the capabilities verified for that profile. Registration cannot activate an already running session.
