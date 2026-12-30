# T3 Code with Pi

Use this guide when you want to run HolyAgent in [T3 Code](https://github.com/pingdotgg/t3code) with [Pi](https://pi.dev) as the backend. T3 Code is the desktop interface you work in, and Pi runs the models behind it. Running Pi standalone without T3 Code is not the supported workflow.

## Install

1. Install [T3 Code](https://github.com/pingdotgg/t3code) and open it once so it creates its settings folder. Make sure you also have Bun, Node.js 22.19 or newer, Git, and `gh` signed in ([requirements](requirements.md)).
2. Install Pi (0.80.5 or newer for T3 Code) and make sure `pi` is on your `PATH`. You can use the [official Pi installer](https://docs.pi.dev/latest/quickstart) or install it with npm:

   ```sh
   npm install -g --ignore-scripts @earendil-works/pi-coding-agent@latest
   ```

3. Install HolyAgent globally and run setup:

   ```sh
   npm install -g holyagent@latest
   holyagent --version
   holyagent setup pi --scope user
   ```

   You can also install the package with `bun add -g holyagent@latest`, or through mise with `MISE_NPM_PACKAGE_MANAGER=npm mise use --global npm:holyagent@latest`.

   If you want to preview every change before writing anything, run `holyagent setup pi --scope user --non-interactive --dry-run`.

4. Follow the [setup screen](../guide/t3-code.md#the-setup-screen-and-its-flags) to choose your [model providers](../guide/pi-providers.md) and options, then apply. Check the result with `holyagent doctor --scope user`.
5. Restart T3 Code. Confirm that Pi is enabled in T3 Code's provider settings and points to the same `pi` binary your terminal uses (set **Binary path** in T3 Code if you have more than one).
6. [Sign in to your model provider](../guide/pi-providers.md), open a new Pi thread in a repository you trust, and set the thread's access mode to **Full access** ([why Full access is required](../guide/t3-code.md#full-access-is-required)).

A clean `holyagent doctor` run or a working `pi` command in your terminal does not prove T3 Code loaded HolyAgent. Always confirm in a new Pi thread inside T3 Code.

## Update

Update the global HolyAgent CLI and the Pi package together, then restart T3 Code:

```sh
holyagent update --dry-run   # preview what will update
holyagent update             # update the CLI and Pi package together
```

To install a specific stable release that is newer than yours, pass `--version <0.x.y>`. A version from the `next` or `dev` channel is not updated this way: the command names the `npm install` line of its channel instead.

## What setup configures

Setup runs Pi steps only when `pi` is available on your `PATH` (or `HOLYAGENT_HOST=pi` is set). It never installs Pi itself, and it preserves providers, startup choices, and settings you have already customized.

During setup, HolyAgent configures five things:

1. **Capabilities:** switches you pick in the setup screen (or pass as flags such as `--computer-use false`) are saved to your HolyAgent config before packages are installed or removed. You can pass `--form headless` or `--form normal` if automatic display detection does not match your machine ([Pi capabilities](../guide/settings.md#pi-capabilities)).
2. **Pi packages:** setup installs the Pi packages required by your enabled capabilities and removes packages that setup previously installed for capabilities you turned off. Packages you installed yourself are left alone.
3. **Pi tool settings:** setup fills in missing defaults for Pi and its companion tools without overwriting values you changed. At `user` scope, it configures Pi's `settings.json`, `subagents.json`, `pi-fff.json`, Kimi's provider config, and Billion Context's config. At `project` or `local` scope, it only updates `.pi/settings.json` and `.pi/subagents.json`.
4. **T3 Code settings:** at `user` scope, when T3 Code has an initialized home folder, Pi setup enables the Pi provider, fills in your initial startup model when unset, and applies **all seven** of HolyAgent's [T3 Code setting groups](../guide/t3-code.md#t3-codes-own-settings) (`worktrees`, `devices`, `background`, `writing`, `threads`, `branches`, and `cleanup`). The setup screen only asks you about **worktrees** and **device access**; the other five groups are applied automatically whenever their keys are unset.

   In particular, this turns on T3 Code's **storage cleanup** (`cleanup`). With storage cleanup on, T3 Code deletes a thread's worktree as soon as its pull request merges, or 14 days after the thread settles (worktrees with uncommitted changes are always kept), deletes logs after 30 days, and deletes browser captures after 14 days. You can change or turn off any of those cleanup rules anytime in T3 Code's Settings, directly in `T3CODE_HOME/userdata/settings.json` (defaults to `~/.t3/userdata/settings.json`), or by removing setup's unchanged T3 settings with `holyagent setup pi --undo`.

5. **Telemetry:** interactive setup asks three telemetry questions once after applying. For scripts, pass `--telemetry`, `--telemetry-remote`, and `--telemetry-autosync` ([choosing telemetry at setup](../guide/telemetry.md#choosing-at-setup)).

For browser pairing and desktop controls, see [Browser and desktop controls](../guide/setup-surfaces.md) and [Giving a specialist a screen](../guide/screen.md). For Android emulators and iOS simulators, see [Device Simulator toolchains](devices.md).

## Scopes and project trust

Both `holyagent setup pi` and `holyagent doctor` accept `--scope user`, `--scope project`, or `--scope local`.

| `--scope`          | Where Pi declares packages  | Where Pi installs them | HolyAgent config read                            |
| ------------------ | --------------------------- | ---------------------- | ------------------------------------------------ |
| `user` (default)   | `~/.pi/agent/settings.json` | `~/.pi/agent/npm/`     | `~/.holyagent/config.json` only                  |
| `project`, `local` | `.pi/settings.json`         | `.pi/npm/`             | `.holyagent/config.json` merged over user config |

- **Pick one scope and stick to it.** Start with `user`. Declaring HolyAgent in both global and project settings is untested.
- **User scope ignores project configs.** At `user` scope, setup runs Pi from your home folder and ignores the current project's `.holyagent/config.json`, so cloning an untrusted repository cannot alter your global packages.
- **Project scope requires a trusted repository.** At `project` or `local` scope, Pi reads the repository's `.npmrc` and `.pi/settings.json`, so use it only in repositories you trust.
- **Trusting a project in T3 Code:** T3 Code runs Pi in RPC mode, which cannot show an interactive trust prompt. A project-local Pi install therefore loads in T3 Code only if you already saved a trust decision in `~/.pi/agent/trust.json`, set `defaultProjectTrust: "always"` in global Pi settings, or passed `--approve` in launch arguments (passing `--approve` in T3 Code has not been verified). Specialists run inside the root's Pi process and inherit its trust.

## Undo, uninstall, and doctor

To roll back unchanged settings or turn the Pi integration off:

```sh
holyagent setup pi --undo               # remove recorded unchanged settings (keeps Pi packages)
holyagent settings set pi.enable false  # turn Pi off and remove recorded packages and settings
```

Undo keeps any setting you edited after setup. Your startup provider and model are removed only together, while both still match what setup wrote. Pass `--scope project` if you set up a project install.

To diagnose problems at any time, run:

```sh
holyagent doctor --scope user
```

`holyagent doctor` checks Bun, `ctx7`, T3 Code, Pi compatibility, Node.js 22.19+, the HolyAgent and base packages, each enabled capability's packages and system requirements, Pi tool settings, T3 settings, and enabled council members. Passing `--fix` repairs settings and missing setup steps, but it never installs Bun, Pi, Node.js, or Pi packages—failing checks print the exact command to run instead.

## Standalone skills package

If you only want HolyAgent's reusable skills on Pi—without the root agent, extension, or specialists—install the standalone package instead:

```sh
pi install npm:pi-holyagent-skills
```

It includes seven skills (`common-design`, `gui-design`, `tui-design`, `3d-design`, `hillclimb`, `commits-and-pull-requests`, and `instruction-writing`) written in the Kimi K3.1 wording. Install either `holyagent` or `pi-holyagent-skills`, not both, or every skill will appear twice.

## Official Pi installers and common notes

- **Pi installers:** you can install Pi with `curl -fsSL https://pi.dev/install.sh | sh` on macOS or Linux, `npm install -g --ignore-scripts @earendil-works/pi-coding-agent@latest`, or `nix profile add github:earendil-works/pi/stable`.
- **Updating or removing Pi:** run `pi update`, `pi update --extensions`, or `pi update --models`. Uninstall with `npm uninstall -g @earendil-works/pi-coding-agent` or the installer script (your `~/.pi/agent/` folder stays).
- **Bun and Pi:** Pi itself runs on Node.js even if installed with Bun. HolyAgent needs Bun for its own CLI, not to run Pi.
- **Migrating from standalone Pi:** run the installation steps above; your user settings and provider logins carry over. Remove any old `git:` HolyAgent package source before adding the `npm:` package.
- **Installing from a Git tag:** `pi install git:github.com/davidbasilefilho/holyagent@<tag>` works for unpublished tags, but it is slower and pulls development dependencies, so prefer npm whenever a release exists.

## Maintainer notes and package version pins

### Package version pins

HolyAgent keeps minimum compatible ranges for third-party Pi packages in `pkg/core/src/config/pi-packages.json` (updated only through `mise run deps:update`). Setup passes the lower bound without a leading caret—for example `npm:@juicesharp/rpiv-todo@2`. Your own `pi` version is never pinned.

- **Pi binary and agent-dir resolution:** setup checks T3 Code's configured **Binary path** when set, otherwise verifies the `pi` on `PATH` offline (skipping temporary package-runner copies and repo checkouts). It resolves Pi's agent directory in order: an absolute `--agent-dir` in T3 launch arguments, T3's `PI_CODING_AGENT_DIR`, your shell's `PI_CODING_AGENT_DIR`, and finally `~/.pi/agent`.
- **Undo records:** setup stores recorded keys in `holyagent/setup-records.json` inside your Claude Code config folder, and refuses symlinked `.pi/` paths at project scope.
- **Planned:** configuring Pi's `npmCommand` to `["bun"]` during setup is planned and not implemented yet, so Pi currently installs packages with `npm`.
