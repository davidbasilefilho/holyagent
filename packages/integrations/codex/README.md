# Codex startup preview

HolyAgent prepares the selected native Codex profile and installs the HolyAgent plugin through Codex's marketplace commands. Setup does not change a running session or configure credentials, sandboxing or approvals. The T3 Code workflow with Pi remains the supported public workflow while hosted Codex startup is being verified.

Apply requires the installed Codex CLI to expose the native marketplace and plugin commands. A compatible CLI stays in place. If it is missing, install the official CLI with `npm install -g @openai/codex@latest` or another supported installer. If an existing CLI is incompatible, use its original installer and update only to a newer compatible stable release. Preview does not require Codex.

In a terminal with a detected ChatGPT desktop installation, setup offers the [native browser options](../../../docs/setup-surfaces.md). Run the installed HolyAgent package or select Codex in the interactive setup and review the plan. Use `--non-interactive` or `--form headless` for line-based setup.

```sh
holyagent setup codex --dry-run
holyagent setup codex
codex features list
```

Pass `--codex-home` with an absolute path to select a different profile. Without that flag, setup uses `CODEX_HOME` if set, otherwise Codex's native `~/.codex`. It no longer automatically selects or creates `~/.holyagent/codex`; to keep using a previous profile, select it explicitly or set `CODEX_HOME` before launch. The profile receives a native startup note with the root rules, and the plugin provides the skills.

Setup recognizes equivalent local marketplace paths, including the extended Windows path Codex writes. When a marketplace points to another location, setup can relink it only if the previous HolyAgent marketplace still has its unchanged receipt-backed files. Otherwise it leaves the entry alone. Setup preserves unrelated settings and plugin opt-outs.

Ordinary setup leaves native delegation to Codex. It does not force a particular model or delegation protocol and preserves explicit opt-outs. For Codex 0.172.0, setup can repair the old HolyAgent direct-only defaults where it can prove they came from a matching earlier setup. If it cannot prove the settings are managed, it leaves them in place. The plugin check does not prove delegation or skill discovery in a newly launched session.

To test adaptive root-only delegation, download the [unmodified Codex 0.172.0 model catalog](https://raw.githubusercontent.com/openai/codex/rust-v0.172.0/codex-rs/models-manager/models.json). On a fresh profile, pass its absolute path to setup as `--root-only-catalog /absolute/models.json`. Setup checks the catalog fingerprint, selects native V1 with maximum depth one, and keeps the V2 tools unavailable. The root can work directly or delegate, while its specialists cannot delegate again.

Ordinary setup checks the plugin API without pinning the installed CLI. Those checks cannot prove root-only delegation. The optional experimental mode still accepts only the runtime for which that policy has been verified (`0.172.0` stable) and the matching catalog. On another build, keep your installed CLI and use its native settings. Verify the effective policy in the launched process before enabling adaptive mode on a host.

## The host variable

The HolyAgent CLI words its help, dispatch and plan for the host that calls it, and records its telemetry under that host's name, so it has to know the caller is Codex. Setup writes `HOLYAGENT_HOST = "codex"` to the `[shell_environment_policy.set]` table of the profile's `config.toml`. Codex adds every variable of that table to the environment of each command it runs ([the shell environment policy](https://github.com/openai/codex/blob/main/codex-rs/config/src/shell_environment_policy.rs), `set`), so `holyagent-cli` sees `HOLYAGENT_HOST=codex` in an agent's commands and under it names `spawn_agent`, `send_input`, `followup_task` and the `holyagent-<agent>` profile, offers no workflow, and records its runs under `codex` in `holyagent/telemetry` of the Codex home ([telemetry](../../../docs/telemetry.md)).

Setup appends the one table at the end of the file and leaves every earlier byte as it is, on a fresh profile and on an existing one. It leaves `config.toml` alone, and says why in its plan, when the profile already sets `HOLYAGENT_HOST` to another value, when its `include_only` list would hide the variable, or when the table cannot be added without rewriting the person's settings (an inline `shell_environment_policy` table, or a `set` table that already exists). Add `HOLYAGENT_HOST = "codex"` to `[shell_environment_policy.set]` yourself in those cases. The `holyagent-cli` that Codex runs answers as under Pi unless the variable is exactly `codex`.

The `holyagent-cli telemetry context` command measures the startup note of the profile's `AGENTS.md` against the context budget as the `gpt-6.2` family on `codex`, and `codex.telemetry.enable` and `codex.telemetry.autosync` set telemetry for Codex alone ([settings](../../../docs/settings.md)). Codex's own commit attribution, which a person can turn on in Codex, adds `Co-authored-by: Codex <noreply@openai.com>`; `vcs commit` and the `commit-msg` hook remove it ([commit authorship](../../../docs/commit-authorship.md)).

## Managed Codex Cloud

**Untested; pull requests welcome.** The maintainer has not tested managed Codex Cloud and will not: testing the Codex Cloud setup is not worth losing his mind over. Earlier builds worked in local (native) Codex, which stays supported; only the Cloud routes are untested. An agent following a Cloud route proceeds and reports that the route is untested.

Use the environment's Install script, with either the [one pinned setup line](../../../docs/install/codex-cloud.md#the-setup-script-line) or the [installer in your existing personal environment](../../../docs/install/codex-cloud.md#personal-account-prepare-the-existing-environment). Verify native discovery and use separately in a new managed task. The local `CODEX_HOME` setup above does not configure Cloud.

## Select the profile in T3 Code

For a native Codex test, add a separate Codex provider instance under **Settings → Providers**. Set **CODEX_HOME path** to the profile directory and leave **Shadow home path** empty. T3 Code sets this path before spawning Codex. This is not the Pi provider or its OpenAI Codex model adapter. Follow [T3 Code's Codex provider guide](https://github.com/pingdotgg/t3code/blob/v0.1.12/docs/user/providers-codex.md#manage-multiple-codex-accounts) for account setup. A separate profile may need its own sign-in, and threads from another profile cannot continue there. Profile selection is documented upstream. The actual first turn and effective tool policy on this surface still need verification.
