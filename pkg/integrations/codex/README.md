# Codex startup preview

HolyAgent prepares the selected native Codex profile and installs the HolyAgent plugin through Codex's marketplace commands. Setup does not change a running session or configure credentials, sandboxing or approvals. The T3 Code workflow with Pi remains the supported public workflow while hosted Codex startup is being verified.

Apply requires the installed Codex CLI to expose the native marketplace and plugin commands. A compatible CLI stays in place. If it is missing, install the official CLI with `npm install -g @openai/codex@latest` or another supported installer. If an existing CLI is incompatible, use its original installer and update only to a newer compatible stable release. Preview does not require Codex.

In a terminal with a detected ChatGPT desktop installation, setup offers the [native browser options](../../../docs/guide/setup-surfaces.md). Run the installed HolyAgent package or select Codex in the interactive setup and review the plan. Use `--non-interactive` or `--form headless` for line-based setup.

```sh
holyagent setup codex --dry-run
holyagent setup codex
codex features list
```

Pass `--codex-home` with an absolute path to select a different profile. Without that flag, setup uses `CODEX_HOME` if set, otherwise Codex's native `~/.codex`. It no longer automatically selects or creates `~/.holyagent/codex`; to keep using a previous profile, select it explicitly or set `CODEX_HOME` before launch. The profile receives the root rules in its `AGENTS.md` and the rules of each specialist in its `agents/holyagent-<agent>.toml` (see [The instructions](#the-instructions)), and the plugin provides the skills.

Setup recognizes equivalent local marketplace paths. When a marketplace points to another location, setup can relink it only if the previous HolyAgent marketplace still has its unchanged receipt-backed files. Otherwise it leaves the entry alone. Setup preserves unrelated settings and plugin opt-outs.

Ordinary setup leaves native delegation to Codex. It does not force a particular model or delegation protocol and preserves explicit opt-outs. For Codex 0.172.0, setup can repair the old HolyAgent direct-only defaults where it can prove they came from a matching earlier setup. If it cannot prove the settings are managed, it leaves them in place. The plugin check does not prove delegation or skill discovery in a newly launched session.

Each `agents/holyagent-<agent>.toml` is one of the ten base agents, a tier and a kind, such as `holyagent-default-writer` ([tiers and kinds](../../../docs/guide/routing.md#tiers-and-kinds)); the brief names the role. Its model and effort are a row of the Codex route table shared with Pi (`CODEX_ROUTES`, [routing evidence](../../../docs/reference/routing-evidence.md#native-codex)): the light agents run GPT-6.2 Sol at `medium`, the visual agents and inspectors Sol at `xhigh`, and the default and heavy readers and writers GPT-6.3 Astra at `xhigh`. Versions before 0.5.2 wrote one profile per role; setup removes each of those that is unchanged since it wrote it, and keeps and names an edited one. The root runs whatever model the session starts with: ordinary setup writes no `model` line, and the root-only mode writes GPT-6.2 Sol at `xhigh`, a model its verified catalog lists. GPT-6.3 Astra needs Codex CLI 0.177.0 or later (the `minimal_client_version` of its catalog entry), so keep the CLI current before an agent runs on it.

To test adaptive root-only delegation, download the [unmodified Codex 0.172.0 model catalog](https://raw.githubusercontent.com/openai/codex/rust-v0.172.0/codex-rs/models-manager/models.json). On a fresh profile, pass its absolute path to setup as `--root-only-catalog /absolute/models.json`. Setup checks the catalog fingerprint, selects native V1 with maximum depth one, and keeps the V2 tools unavailable. The root can work directly or delegate, while its specialists cannot delegate again.

Ordinary setup checks the plugin API without pinning the installed CLI. Those checks cannot prove root-only delegation. The optional experimental mode still accepts only the runtime for which that policy has been verified (`0.172.0` stable) and the matching catalog. The mode runs GPT-6.1 Sol, because that catalog does not list GPT-6.3 Astra, the model of every other Codex route. It moves to Astra once a Codex release that lists it is audited. On another build, keep your installed CLI and use its native settings. Verify the effective policy in the launched process before enabling adaptive mode on a host.

## The instructions

Codex carries the same GPT-6.3 text that Pi gives its GPT-6.3 root and specialists, with the words of Codex's own controls, so one set of rules serves both hosts. `pkg/integrations/codex/src/instructions.ts` assembles it from the family files, `mise run build` writes the result to `pkg/runtime/src/setup/codex/instructions/`, and a test compares those files with a fresh assembly.

- **The root text in `AGENTS.md`** has the sections of Pi's GPT-6.3 root prompt in the same order. Delegation names `spawn_agent` (with `agent_type` and `fork_turns: "none"` where the call takes it), `send_input` or `followup_task`, `resume_agent` for a closed specialist, `wait_agent`, and `close_agent` or `interrupt_agent`; the workflow tool, Pi's native tools and the screen capability, which Codex lacks, are left out. A question goes through `request_user_input` when the session lists it and is otherwise one plain-text question with the recommended answer. It opens with a line for a specialist that reads the file too, since Codex loads `AGENTS.md` for every thread of the profile: the rules below are the root's, not the specialist's.
- **`developer_instructions` of each `agents/holyagent-<agent>.toml`** is the text the Pi agent of the same name gets: the shared conduct and, for a reader and an inspector, the section on reviewing. `description` stays a one-line purpose. A Codex profile cannot restrict the tools or the sandbox, so no agent is told it has no shell, and each reader and inspector is told to inspect and report without editing project files. The code and security reviewers review the range directly, because no Codex launcher puts a first-pass review prompt at the start of their task, and the librarians use Codex's web search and a read-only `curl`.

Codex 0.172.0 limits the project `AGENTS.md` files it finds from the working directory up to `project_doc_max_bytes` (32 KiB by default) and cuts nothing from the profile's own file: when the profile's file and the project files together exceed the setting, it adds a warning when it loads the instructions (`codex-rs/core/src/agents_md_manager.rs`), and the profile's text takes nothing from the budget of the project files. The root text is well below the default. `holyagent-cli telemetry context` reports the Codex row in bytes against that setting, so the current size of the root text comes from it, not from this page. A spawned specialist inherits the root's loaded `AGENTS.md` text and reads it as well as its own role text, which replaces the root's `developer_instructions` (`codex-rs/core/src/thread_manager.rs`, `agents_md_manager.rs`, `agent/role.rs`); the opening line of the root text is there for that case. This is from reading the Codex source, not from a live session.

Codex 0.172.0 has lifecycle hooks (`SessionStart`, `SubagentStart`, `Stop` and others, from `hooks.json`, a `[hooks]` table or a plugin's `hooks/hooks.json`; the `hooks` feature is on by default). It runs a hook that is not managed only after the person has reviewed and trusted it (`/hooks`), so setup registers none, and the root text tells the root to run `holyagent-cli status` and `holyagent-cli reconcile` itself at the start of a session instead of expecting a hook to inject them. The end-of-work reminder that the stop hook gives on the other hosts has no counterpart in the Codex text.

## The host variable

The HolyAgent CLI words its help, dispatch and plan for the host that calls it, and records its telemetry under that host's name, so it has to know the caller is Codex. Setup writes `HOLYAGENT_HOST = "codex"` to the `[shell_environment_policy.set]` table of the profile's `config.toml`. Codex adds every variable of that table to the environment of each command it runs ([the shell environment policy](https://github.com/openai/codex/blob/main/codex-rs/config/src/shell_environment_policy.rs), `set`), so `holyagent-cli` sees `HOLYAGENT_HOST=codex` in an agent's commands and under it names `spawn_agent`, `send_input`, `followup_task` and the `holyagent-<agent>` profile, offers no workflow, and records its runs under `codex` in `holyagent/telemetry` of the Codex home ([telemetry](../../../docs/guide/telemetry.md)).

Setup appends the one table at the end of the file and leaves every earlier byte as it is, on a fresh profile and on an existing one. It leaves `config.toml` alone, and says why in its plan, when the profile already sets `HOLYAGENT_HOST` to another value, when its `include_only` list would hide the variable, or when the table cannot be added without rewriting the person's settings (an inline `shell_environment_policy` table, or a `set` table that already exists). Add `HOLYAGENT_HOST = "codex"` to `[shell_environment_policy.set]` yourself in those cases. The `holyagent-cli` that Codex runs answers as under Pi unless the variable is exactly `codex`.

The `holyagent-cli telemetry context` command measures the root text of the profile's `AGENTS.md`, in bytes, against Codex's `project_doc_max_bytes` as the `gpt-6.3` family on `codex`, and `codex.telemetry.enable` and `codex.telemetry.autosync` set telemetry for Codex alone ([settings](../../../docs/guide/settings.md)). Codex's own commit attribution, which a person can turn on in Codex, adds `Co-authored-by: Codex <noreply@openai.com>`; `vcs commit` and the `commit-msg` hook remove it ([commit authorship](../../../docs/guide/commit-authorship.md)).

## Managed Codex Cloud

**Untested; pull requests welcome.** The maintainer has not tested managed Codex Cloud and will not: testing the Codex Cloud setup is not worth losing his mind over. Earlier builds worked in local (native) Codex, which stays supported; only the Cloud routes are untested. An agent following a Cloud route proceeds and reports that the route is untested.

Use the environment's Install script, with either the [one setup line](../../../docs/install/codex-cloud.md#the-setup-script-line) or the [installer in your existing personal environment](../../../docs/install/codex-cloud.md#personal-account-prepare-the-existing-environment). Verify native discovery and use separately in a new managed task. The local `CODEX_HOME` setup above does not configure Cloud.

## Updates

`holyagent setup codex` gives every plugin of the local marketplace the version of the installed HolyAgent package, stable or `dev`. Codex renews its copy of a local plugin when that version differs, so a new package always arrives, for the standalone plugins you added from `holyagent-local` too. A marketplace added from this repository's Git address is renewed whenever its commit moves, whatever the version says (`codex-rs/core-plugins/src/manager.rs` and `loader.rs`, Codex 0.180.0, read from the source).

The one case that is held back is setup run from a source checkout twice at the same version. Setup then refuses a changed `holyagent` plugin and says so, and Codex keeps the old copy of a standalone one.

## In T3 Code

T3 Code starts Codex on the profile its provider names. For a profile other than `~/.codex`, open **Settings → Providers**, set **CODEX_HOME path** to its folder and leave **Shadow home path** empty. This is not the Pi provider or its OpenAI Codex model adapter. [T3 Code's Codex provider guide](https://github.com/pingdotgg/t3code/blob/v0.1.12/docs/user/providers-codex.md#manage-multiple-codex-accounts) explains accounts. A separate profile may need its own sign-in, and threads from another profile cannot continue there.

In one of its threads `holyagent-cli status`, which the root runs when a session starts, also prints [the T3 Code rules](../../../docs/guide/t3-code.md). They come from the command, and not from a hook, because Codex runs a hook only after you trust it. **Not verified:** a real thread with this profile.
