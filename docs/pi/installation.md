# Install HolyAgent on Pi

This page covers what gets installed, where it goes, and what `holyagent setup` and `holyagent doctor` do on your machine. For a first install, follow the steps in the [usage guide](../guide/usage.md#install) instead: they take you from nothing to a working T3 Code thread.

The short version, once you have Pi and T3 Code:

```sh
npm install -g holyagent@<version>
holyagent setup pi --scope user
holyagent doctor --scope user
```

## How HolyAgent installs

`holyagent` is a public npm package. Setup registers the installed package with Pi, then has Pi install a package for each feature you turned on. After that you start Pi as usual, or T3 Code starts it for you through `pi --mode rpc` ([t3-code.md](t3-code.md)).

- **The npm package is what you install.** `pi install git:github.com/davidbasilefilho/holyagent@<tag>` works too, for a version that is not on npm. It is slower and takes much more disk, because Pi runs `npm install` in the checkout, which brings in the tools used to develop HolyAgent.
- **It ships built JavaScript.** The build is `packages/integrations/pi/dist/` ([extensions.md](extensions.md#the-holyagent-package), [development.md](../maintain/development.md#the-generated-pi-package)).
- **Its only dependencies draw the setup screen.** The feature packages are not among them. Setup installs those from your [configuration](configuration.md#holyagent-configjson).

## Global and project-local installs

A global install works in every project, and that is the one to start with. A project-local install belongs to one repository.

| Install       | Command                                 | Declared in                 | Packages go to     |
| ------------- | --------------------------------------- | --------------------------- | ------------------ |
| Global        | `pi install npm:holyagent@<version>`    | `~/.pi/agent/settings.json` | `~/.pi/agent/npm/` |
| Project-local | `pi install -l npm:holyagent@<version>` | `.pi/settings.json`         | `.pi/npm/`         |

**Declare HolyAgent in one place only.** Pi's docs do not say what happens when the same package is in both files, and we have not tried it.

**A project-local install waits for your trust.** Pi loads a project's packages, `.pi/settings.json` and `.pi/extensions` only after you trust the folder. In a terminal Pi asks once and saves the answer in `~/.pi/agent/trust.json`. If you decline, the project's packages are skipped, but `AGENTS.md` and `CLAUDE.md` still load.

T3 Code runs Pi in RPC mode, where Pi cannot ask. There the project install loads only with a saved decision, with `defaultProjectTrust: "always"` in your global settings, or with `--approve` in the launch arguments. T3 should accept `--approve`, since it rejects only arguments that change the mode or pick a session, but this is not verified ([t3-code.md](t3-code.md#how-t3-runs-pi)).

Specialists run inside the root's process, so trusting the folder once covers them too ([approval.md](approval.md#decision-for-030)). A global install needs no trust to load.

### The `--scope` option

`holyagent setup` and `holyagent doctor` take one `--scope`. Pi has two places and Claude Code has three:

| `--scope`        | Claude Code settings file                | Pi packages and tool settings                                  | HolyAgent config read                             |
| ---------------- | ---------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------- |
| `user` (default) | `~/.claude/settings.json`                | global: `~/.pi/agent/settings.json`, `pi install` without `-l` | your `~/.holyagent/config.json` only              |
| `project`        | `.claude/settings.json`, committed       | project: `.pi/settings.json`, `pi install -l`                  | the project's `.holyagent/config.json` over yours |
| `local`          | `.claude/settings.local.json`, untracked | project: `.pi/settings.json`, `pi install -l`                  | the project's `.holyagent/config.json` over yours |

The narrower scope wins for each tool. In Pi, project settings override yours and resource lists are combined ([configuration.md](configuration.md#precedence)). Neither tool reads the other's files, so you can install each at a different scope. Pass the same `--scope` to setup and to doctor. How the default is chosen is in [usage.md](../guide/usage.md#which-scope-a-command-uses).

**At `user` scope a project has no say.** Setup runs Pi from your home folder and ignores the `.holyagent/config.json` of the folder you are in. A cloned repository cannot turn a feature off and have a package removed from your global settings.

**At `project` and `local` scope, use only a repository you trust.** Setup runs in that folder, so Pi reads its `.npmrc` and `.pi/settings.json`.

## What setup and doctor do

Setup works on Pi only when Pi is in use: `pi` is on your `PATH`, or `HOLYAGENT_HOST` is `pi`, which the extension sets. It skips Pi in a claude.ai cloud session. A machine that has only Claude Code never sees a Pi error.

Setup prints each command and change as a line, and `--dry-run` prints them without doing anything. It does not install Pi itself. If changes are due and `pi` cannot be found, it says so and fails.

### Which Pi it uses

Setup checks that the Pi it finds has the package commands, the RPC mode and the extension functions HolyAgent needs, with an offline test. It passes over temporary package-runner copies and ones inside a checkout, can find a persistent install such as Bun's global folder, and tells you which candidates it skipped.

- **T3 Code's Binary path.** If you set one, setup checks that exact program and does not switch to another.
- **Pi's folder.** Setup uses `--agent-dir <path>` from T3's launch arguments when the path is absolute and your Pi supports it, then T3's own `PI_CODING_AGENT_DIR`, then the one in your shell, then `~/.pi/agent`. A relative `PI_CODING_AGENT_DIR` in your shell counts from the folder you run setup in. A relative one in T3 is not used, because it could mean a different folder in each worktree.

Setup's choice does not change how T3 Code starts Pi. If T3 cannot find Pi, set its exact **Binary path** in the provider settings.

### Packages

Setup makes Pi's package list match your configuration:

1. It installs each package that your config turns on and the scope does not list, with `pi install npm:<name>@<range>`.
2. It removes a package your config no longer needs, with `pi remove npm:<name>`, but only if setup installed it. One you installed yourself stays, and a `~` line gives you the command.

It never removes HolyAgent itself or a package HolyAgent does not manage. At `project` and `local` scope a globally installed package counts as present, since Pi loads it there too. At `user` scope a project's list does not count. Removal touches only the file of the scope you chose.

A run can also change what is on. `--<capability> true|false` and the rows of the setup screen write `pi.features.<key>` first, and the packages follow. `--form headless|normal` overrides the detected kind of machine ([configuration.md](configuration.md#capabilities)). On Windows the background process package is not offered, because it supports only macOS and Linux.

If `pi.enable` is `false`, setup installs and removes nothing. Turning it off with `holyagent settings set pi.enable false` also takes back what setup recorded ([usage.md](../guide/usage.md#turning-an-integration-off)).

### Tool settings

Setup then adds a few keys to the settings files that Pi and its packages read ([the list](extensions.md#settings-that-setup-writes)). It never replaces a file or a value of yours:

- A key is written only when it is unset and HolyAgent's value differs from the package's default.
- At `project` and `local` scope, a key your global file already sets is left out too.
- Pi's startup provider, model and thinking level are written together, once, when none of them is set. A later change or reset of yours stays.

Each file gets one line: `+` added, `=` already set, `~` your value kept, `-` no such file at this scope, `!` failed.

| Scope              | Files                                                                                                                                                                                                                                     |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `user`             | `settings.json`, `subagents.json` and `pi-fff.json` in Pi's folder; `~/.pi/providers/kimi-coding/config.json`; Billion Context's file (`BILI_CONFIG_FILE`, else `XDG_CONFIG_HOME`, else `~/.config/billion-context/billion-context.json`) |
| `project`, `local` | `settings.json` and `subagents.json` in the project's `.pi` folder. Billion Context and fff read no project file, so their settings are skipped                                                                                           |

A file that is not a JSON object gets a `!` line, stays as it is and makes the exit code 1. The other files are still written. At `project` and `local` scope, setup refuses a `.pi` folder or file that is a symlink, so a repository cannot send the write somewhere else.

### T3 Code's settings

At `--scope user`, setup also turns on Pi in T3 Code and writes the T3 settings HolyAgent relies on. It writes nothing when T3 Code has no home folder. The keys, values and safeguards are in [t3-code.md](t3-code.md#t3-settings-written-by-setup).

Computer use needs the official Cua Driver on the machine that runs Pi. Setup does not change the system's permissions or T3 Code's access mode ([t3-code.md](t3-code.md#computer-use-through-cua-driver)).

### Undo

```sh
holyagent setup pi --undo
```

This removes the settings that setup recorded and you have not changed since. A changed value stays, and the output names it. The startup provider and model go only as a pair, while both still hold what setup wrote. The packages stay installed. For a project install, add `--scope project`.

The record is `holyagent/setup-records.json` in your Claude Code folder. Undo looks for the files in the places your environment names now. If you changed `PI_CODING_AGENT_DIR`, `BILI_CONFIG_FILE` or `XDG_CONFIG_HOME` since setup, run undo with the old values. If setup could write a file but not the record, its `!` line names that file and says that `--undo` will not remove its keys.

### Doctor

`holyagent doctor` only checks. It installs nothing, and `--fix` never installs Pi, Node.js or a Pi package. In your terminal it covers T3 Code and Pi. It checks that:

- Pi works with HolyAgent, by the same offline test as setup, and Node.js is 22.19 or newer;
- the HolyAgent package and the base packages are listed (`pi package`, `pi base packages`);
- each capability you turned on has its packages and what it needs of the system (`pi capability <name>`);
- the settings files hold the keys setup would write (`~ tool settings <file> lacks <keys>`), and T3 Code's settings are in place (`t3 settings`).

A `FAIL` line comes with its fix, usually a `pi install` command, and `holyagent setup` runs them all. A `~` line is information and fails nothing: for example, computer use on a machine without a display. A capability you turned off has no line.

When Pi is not in use you get one `~ pi: not in use` line. With `pi.enable` set to `false` there is no Pi line at all.

### What you need first

Pi needs Node.js 22.19 or newer. HolyAgent's CLI prefers Bun ([components.md](../guide/components.md#mise-node-bun-gh)).

Setup does not set Pi's `npmCommand` yet, so Pi installs packages with npm, which comes with Node.js. The plan is to set it to `bun`.

## Skills only: the standalone package

If you want HolyAgent's skills without its agent, install this instead:

```sh
pi install npm:pi-holyagent-skills
```

It holds `web-design`, `mobile-design`, `desktop-design`, `tui-design`, `dev-server`, `hillclimb`, `babysit`, `user-busy`, `version-control` and `instruction-writing`. It has no extension, specialist, prompt template, command, dependency or task records.

Install this or `holyagent`, not both, or each skill is listed twice. Both are published at the same version. The skills are in the Kimi K3.1 wording, because without an extension the package cannot pick a wording for your model. [development.md](../maintain/development.md#the-generated-pi-standalone-package) says how it is built.

## The pin

HolyAgent does not freeze the packages it relies on to one version. Each has a minimum version and accepts later releases of the same line. The ranges are in one file, `packages/core/src/config/pi-packages.json`.

- **What setup asks for.** The lower bound without the `^`, for example `npm:@juicesharp/rpiv-todo@2`, because `cmd.exe` reads `^` as an escape. Setup and doctor accept the range, that short form, or any exact release inside the range.
- **How a range moves.** Only `mise run deps:update` changes it, to the newest stable release that is not deprecated, and never down. `mise run deps:check` fails when one is behind. Do not edit the file by hand ([development.md](../maintain/development.md)).
- **Why a minimum.** These packages release often: Pi about weekly and Billion Context about daily ([README.md](README.md#version-risk)).

Your own Pi is yours, and HolyAgent does not pin it. The Pi used for development and tests is a devDependency of `packages/integrations/pi`, fixed by `bun.lock`. The updater does not record the CI fixtures again. If a new Pi breaks something HolyAgent relies on, a replayed test fails before a user sees it ([orchestration.md](orchestration.md#ci-and-windows)).

## Official instructions

These are Pi's own ways to install, read at Pi 1.4.0.

| Route                  | Command                                                                                                 | Source                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Installer, macOS/Linux | `curl -fsSL https://pi.dev/install.sh \| sh`                                                            | [quickstart.md L9-L13][qs-9], [README L27-L29][readme-27]   |
| Installer, Windows     | `powershell -c "irm https://pi.dev/install.ps1 \| iex"`                                                 | [README L31-L35][readme-31]                                 |
| npm                    | `npm install -g --ignore-scripts @earendil-works/pi-coding-agent@latest` (needs Node.js 22.19 or newer) | [quickstart.md L15-L21][qs-15], [README L37-L43][readme-37] |
| Nix                    | `nix profile add github:earendil-works/pi/stable` (builds from source)                                  | [quickstart.md L23-L29][qs-23]                              |

Check it with `pi --version` ([quickstart.md L31-L35][qs-31]).

The installer fixes the version of every dependency. A direct npm install does not ([quickstart.md L15][qs-15-line]). The [installer script](https://pi.dev/install.sh) stops when Node.js 22.19.0 or `npm` is missing, and the package's `engines` field asks for the same Node.js ([package.json L95-L97][pkg-95]).

**Update.** `pi update` updates Pi, `pi update --extensions` its packages and `pi update --models` the model catalog. It cannot update a Nix install ([cli.md L269-L290][cli-269]).

**Uninstall.** Run `npm uninstall -g @earendil-works/pi-coding-agent`, or run the installer again and choose Uninstall. Your configuration, logins and sessions in `~/.pi/agent/` stay ([quickstart.md L116-L136][qs-116]).

## Bun and Pi

Pi runs on Node, even when Bun installed it. Its `pi` command starts with `#!/usr/bin/env node` ([cli.js in 1.4.0](https://unpkg.com/@earendil-works/pi-coding-agent@1.4.0/dist/bundle/cli.js), [package.json L9-L11][pkg-9]), and Pi's maintainer wrote in [issue #6237](https://github.com/earendil-works/pi/issues/6237) that "we can't have a shebang that works for all runtimes". HolyAgent needs Bun for its own CLI, not for Pi.

**Installing with Bun.** On 2026-11-07, [pi.dev](https://pi.dev) listed `bun add -g --ignore-scripts @earendil-works/pi-coding-agent`. The 1.4.0 docs give no Bun command. Pi's own updater handles a Bun install, with `bun install -g --ignore-scripts --minimum-release-age=0 <package>` ([config.ts L79-L95][piconfig-79], [L246-L252][piconfig-246]).

**Bun for Pi's packages.** Pi's `npmCommand` setting accepts `["bun"]` ([issue #4160](https://github.com/earendil-works/pi/issues/4160)). Peer dependencies are not installed for you with npm, pnpm or Bun ([packages.md L88][packages-88]).

**Inside a Bun program.** Pi's SDK runs in a Node.js or a Bun process ([sdk.md L3][sdk-3], [rpc.md L5-L9][rpc-5], [cli-integration.md L7][cli-int-7]). There is one known limit: when a codemode script is stopped on Bun, the call ends promptly, but some built-ins can keep computing in their worker ([codemode.md L227][codemode-227]).

**A compiled binary.** Pi's source can build one with `bun build --compile` ([package.json L35][pkg-35]), and its changelog mentions Bun release archives ([CHANGELOG.md L823][changelog-823]). We could not confirm which binaries are published for 1.4.0, and the install docs do not point to any.

[changelog-823]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/CHANGELOG.md#L823
[cli-269]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli.md#L269-L290
[cli-int-7]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli-integration.md#L7
[codemode-227]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/codemode.md#L227
[packages-88]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/packages.md#L88
[piconfig-79]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/config.ts#L79-L95
[piconfig-246]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/config.ts#L246-L252
[pkg-9]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/package.json#L9-L11
[pkg-35]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/package.json#L35
[pkg-95]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/package.json#L95-L97
[qs-9]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/quickstart.md#L9-L13
[qs-15]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/quickstart.md#L15-L21
[qs-15-line]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/quickstart.md#L15
[qs-23]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/quickstart.md#L23-L29
[qs-31]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/quickstart.md#L31-L35
[qs-116]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/quickstart.md#L116-L136
[readme-27]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/README.md#L27-L29
[readme-31]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/README.md#L31-L35
[readme-37]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/README.md#L37-L43
[rpc-5]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/rpc.md#L5-L9
[sdk-3]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/sdk.md#L3
