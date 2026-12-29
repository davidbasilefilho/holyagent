# Giving a specialist a screen

Some tasks require opening a live website or driving a desktop application. On Pi, the root marks an Assignment with `screen: true`, and HolyAgent gives that specialist the browser or desktop tools that fit your machine.

To turn on browser automation on a desktop computer:

```sh
holyagent setup pi --no-tui --browser-use true
```

## Available screen tools

| Tool set                                      | Setting                   | What it controls                                                 | Where it runs   |
| --------------------------------------------- | ------------------------- | ---------------------------------------------------------------- | --------------- |
| Cua Driver desktop tools                      | `pi.features.computerUse` | Desktop applications (visual specialists only)                   | Desktop machine |
| OpenCode Browse (`mcp__browse__*`)            | `pi.features.browserUse`  | Your real Chromium browser, including your logins and extensions | Desktop machine |
| `browser-use` (`browser_exec` / `screenshot`) | `pi.features.browserUse`  | A temporary headless Chromium instance started by HolyAgent      | Headless host   |
| T3 Preview (`preview_*`, `html_render`, etc.) | `pi.features.mcp`         | T3 Code's built-in browser and inline HTML preview               | Inside T3 Code  |

All of these require `pi.features.mcp: true`. Mobile device simulators (`device_*`) are configured separately for visual specialists ([Device Simulator toolchains](../install/devices.md)).

## Connect your browser (OpenCode Browse)

On desktop machines, OpenCode Browse connects a local CLI to a Chromium browser extension (requires Node.js 22.19 or newer):

1. Run `holyagent setup pi --no-tui --browser-use true`, or open **browser-use** inside the interactive `holyagent setup` screen.
2. If your browser does not have the extension yet, setup opens the [Chrome Web Store page](https://chromewebstore.google.com/detail/opencode-browse/mfnicocicmmlkpjnaffgihfjhdgjkdjg) and waits up to two minutes for you to install it.
3. Setup then opens the extension's Options page and prints a one-time pairing code for you to paste in.

- **Choosing a browser:** pass `--browse-browser <id>` (for example `chrome`) or `--browser-executable <absolute-path>` for a portable browser. Pass `--no-open-browse` to enable `browser-use` without launching the pairing flow.
- **Safety:** setup never installs extensions on its own, never overwrites an existing pairing token, and never opens browser windows during CI, SSH, WSL, cloud, headless, `--dry-run`, or `--non-interactive` runs.
- **Checking which profile paired:** Browse reports that a browser profile connected, not which profile it was. Check the extension's Options page in the profile you intend to use.

## Asking for a screen (`screen: true`)

- Dispatches with `screen: true` launch `<agent>-screen` on desktop machines, or `<agent>-headless-screen` on headless machines and where the system gives agents a screen. Launching a screen Assignment with a non-screen agent (or vice versa) is refused.
- Under Codex on Pi, screen Assignments run on `gpt-6.3-astra` at `medium` or higher effort. Under Kimi, the role keeps its normal route.
- Screen Assignments work on Pi only; Claude Code refuses `screen: true`.

## Desktop vs. headless machines

| Feature        | Desktop (`normal`)                                              | Headless (CI, cloud, or Unix without `DISPLAY`/`WAYLAND_DISPLAY`) |
| -------------- | --------------------------------------------------------------- | ----------------------------------------------------------------- |
| `computer-use` | `cua-driver mcp` (needs a display and `mcp`)                    | Not offered                                                       |
| `browser-use`  | OpenCode Browse (needs display, `npx`, Node.js 22.19+, pairing) | `browser-use` MCP (needs `uvx` and Chromium)                      |

`holyagent doctor` checks the detected machine form (override it for that run with `--form headless` or `--form normal`), checks `node`, `uvx`, and Chromium, and inspects Chromium profiles read-only for the OpenCode Browse extension and pairing file.

## A screen the system gives

Some systems give agents a screen of their own, which needs no `DISPLAY`. Such a machine counts as having a screen:

| System    | How agents reach it                                |
| --------- | -------------------------------------------------- |
| T3 OS     | The MCP server `desktop` in Claude Code and Codex  |
| t1omarchy | `t1omarchy screen` in a shell                      |
| Omarchy   | `omarchy agent computer` in a shell                |
| Others    | `agent-screen: <command>` in the header of a skill |

On such a machine Pi uses that screen, and HolyAgent neither sets up nor offers Cua Driver, OpenCode Browse, or `browser-use`:

- The brief of a screen Assignment names the screen. An MCP server is registered for screen specialists while `pi.features.mcp` and either `pi.features.browserUse` or `pi.features.computerUse` are on. A command needs a shell, which inspectors do not have, so give that work to another specialist.
- `holyagent setup pi` turns off the OpenCode Browse it had set up. The extension in your browser, its pairing, and your `pi.features` stay, so everything works as before if the screen goes away.

`holyagent-cli machine` (with `--json` for programs) shows the screen agents will use, with the agents, browsers, and device toolchains it found. `holyagent doctor` and `holyagent-cli setup status` name the screen too.

## Headless `browser-use` mode

On headless machines (such as servers or CI runners), screen specialists use [`browser-use`](https://github.com/browser-use/browser-use) through `holyagent browser-server`. It launches a temporary Chromium instance with telemetry turned off and deletes its temporary profile, screenshots, and logs when it exits.

- **Requirements:** install [uv](https://docs.astral.sh/uv/) (`uvx`, which supplies Python 3.11+) and a Chromium binary. HolyAgent looks for Chromium in `HOLYAGENT_CHROMIUM_PATH` (or legacy `PLAYWRIGHT_MCP_EXECUTABLE_PATH`), then `PLAYWRIGHT_BROWSERS_PATH`, then `/opt/pw-browsers`. You can install Chromium with `PLAYWRIGHT_BROWSERS_PATH=<dir> uvx playwright install chromium`.
- **Inside T3 Code:** the headless server is not started because specialists use T3 Code's built-in `preview_*` browser instead.
- **Turning it off:** `holyagent setup pi --browser-use false` disables both desktop and headless browser automation.

### Security notes for headless mode

- `browser_exec` runs Python with your account's permissions. HolyAgent strips API keys and sensitive environment variables before starting the server, but treat that as a precaution, not an OS sandbox.
- Chromium's debugging port listens on `127.0.0.1` without authentication, so other local users on a shared host could connect while it is running.
- Running as `root` passes `--no-sandbox` to Chromium.

## Under the hood

- Pairing tokens live in `browser-tokens.json` under `OPENCODE_BROWSER_HOME`, `$XDG_DATA_HOME/browse`, or `~/.local/share/browse`.
- For how screen servers are registered and isolated from project configs, see [Screen servers and headless launcher](../maintain/pi-integration.md#screen-servers-and-headless-launcher).
- **Verification note:** live end-to-end startup of `npx`/`uvx` screen servers and cloud Chromium images has not been verified outside mocked-process tests.
