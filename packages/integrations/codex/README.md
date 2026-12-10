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

## Managed Codex Cloud

**Untested; pull requests welcome.** The maintainer has not tested managed Codex Cloud and will not: testing the Codex Cloud setup is not worth losing his mind over. Earlier builds worked in local (native) Codex, which stays supported; only the Cloud routes are untested. An agent following a Cloud route proceeds and reports that the route is untested.

Use the environment's Install script, with either the [one pinned setup line](../../../docs/install/codex-cloud.md#the-setup-script-line) or the [installer in your existing personal environment](../../../docs/install/codex-cloud.md#personal-account-prepare-the-existing-environment). Verify native discovery and use separately in a new managed task. The local `CODEX_HOME` setup above does not configure Cloud.

## Select the profile in T3 Code

For a native Codex test, add a separate Codex provider instance under **Settings → Providers**. Set **CODEX_HOME path** to the profile directory and leave **Shadow home path** empty. T3 Code sets this path before spawning Codex. This is not the Pi provider or its OpenAI Codex model adapter. Follow [T3 Code's Codex provider guide](https://github.com/pingdotgg/t3code/blob/v0.1.12/docs/user/providers-codex.md#manage-multiple-codex-accounts) for account setup. A separate profile may need its own sign-in, and threads from another profile cannot continue there. Profile selection is documented upstream. The actual first turn and effective tool policy on this surface still need verification.
