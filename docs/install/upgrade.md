# Upgrading from 0.5.2 to 0.6.0

HolyAgent 0.6.0 answers its hooks and most agent commands with a small native program, so sessions start faster and commands that wait hold far less memory. Your settings, task records, and sign-ins carry over. Read [what breaks](#what-breaks) first, then [upgrade](#upgrade).

## What breaks

| If you…                                                                  | In 0.6.0                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| use Windows or an Intel Mac                                              | They are no longer supported, and `holyagent setup` refuses to run on Windows. [Stay on 0.5.2](#stay-on-052).                                                                                                                                                        |
| let one Pi session mix model providers                                   | A session runs every role on one provider, unless you pin a role with `pi.routes.<row>.provider` ([multiple providers](../guide/pi-providers.md#multiple-providers)).                                                                                                |
| set any `routing.*` key                                                  | Those settings are gone. A config file that still has them loads, and they do nothing.                                                                                                                                                                               |
| use Kimi on Pi                                                           | Most specialists run Kimi K3.2 Flash, which needs Pi 1.12.0 or later. A route that names `kimi-for-coding` runs it too.                                                                                                                                              |
| named a GPT-6.2 model in a Pi route                                      | The route runs GPT-6.3 Astra, which needs Pi 1.10.0 or later.                                                                                                                                                                                                        |
| use native Codex                                                         | Every specialist runs GPT-6.3 Astra, which needs Codex CLI 0.177.0 or later.                                                                                                                                                                                         |
| publish task records (`branch` or `work` mode)                           | HolyAgent refuses new text with your home folder, your Git name, or an email address in it ([what stays out](../guide/state.md#what-stays-out-of-shared-records)).                                                                                                   |
| share telemetry between machines                                         | Records move to a new folder layout on the first sync. Upgrade every machine that shares the repository: one still on 0.5.2 does not see the moved records, and its sync can fail until you upgrade it.                                                              |
| have telemetry's background sync on                                      | It also reads your Claude Code sessions and sends token counts, costs, and times, never what was said ([what is recorded](../guide/telemetry.md#your-claude-code-sessions)). To stop that, turn the sync off with `holyagent settings set telemetry.autosync false`. |
| want to keep merged work trees or `node_modules` that agents left behind | Claude Code sessions remove them once a day ([what goes and what stays](../guide/hooks.md#the-daily-cleanup)). To keep them, [turn the cleanup off](#turn-off-the-daily-cleanup) after you upgrade.                                                                  |

## Upgrade

Finish or save the work of open sessions first: a session keeps the version it started with. Then run the steps for each coding agent you use.

| You use         | Run                                                                                         | Then                                       |
| --------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Claude Code     | [Update the plugin](claude-code.md#update)                                                  | Start a new session                        |
| T3 Code with Pi | [Update the CLI and the Pi package](t3-pi.md#update), then `holyagent setup pi`             | Restart T3 Code                            |
| Native Codex    | `npm install -g holyagent@latest`, then `holyagent setup codex`                             | Start a new Codex session                  |
| Antigravity     | [Update the plugin files](antigravity.md#update-and-uninstall)                              | Start a new conversation                   |
| Cloud sessions  | Nothing on the `latest` channel; on an exact version, change it in your environment's setup | Start a new session or publish a new setup |

Claude Code sessions run the native program from the first session after it finishes downloading, on [the systems it exists for](requirements.md#supported-environments). Until then, and everywhere else, the same commands run in JavaScript.

To check the result, run `holyagent --version` and `holyagent doctor`.

### Turn off the daily cleanup

The first cleanup comes a day after the first session on 0.6.0 at the earliest, so there is time to turn it off:

```sh
holyagent settings set leftovers.enable false
```

Upgrade every coding agent on the machine before you do. They share one config file, and 0.5.2 stops with an error at a setting it does not know.

## Stay on 0.5.2

On Windows or an Intel Mac, pin 0.5.2 so that an update does not replace it.

- **npm CLI:** `npm install -g holyagent@0.5.2`. Do not run `holyagent update`, which installs the latest release.
- **Pi package:** `pi install npm:holyagent@0.5.2`.
- **Claude Code plugin, new install:**

  ```sh
  claude plugin marketplace add davidbasilefilho/holyagent#holyagent-0.5.2
  claude plugin install holyagent@holyagent --scope user
  ```

- **Claude Code plugin, already installed:** set `ref` to `holyagent-0.5.2` as in [Track `next` or `dev`](claude-code.md#track-next-or-dev), then run the same `marketplace add` line and `claude plugin update holyagent@holyagent --scope user`.

Its guides are at the [0.5.2 tag](https://github.com/davidbasilefilho/holyagent/tree/holyagent-0.5.2/docs). To remove HolyAgent's settings from a Windows machine that already has 0.6.0, run `holyagent setup claude --undo` or `holyagent setup pi --undo`.
