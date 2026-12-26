# Giving a specialist a screen

Some work has to see or drive a screen: checking a page, clicking through an app, reading an error that only shows in a browser. HolyAgent can give a specialist the tools for that. This page explains which tools there are, how to connect your browser, and what runs on a machine without a display.

The root decides when a task needs the screen. What you do is choose the tools and connect the browser once:

```sh
holyagent setup pi --no-tui --browser-use true
```

This opens your browser and walks you through the pairing ([below](#connect-your-browser)). You can also do it in the setup screen, under **browser-use**.

## The tools

| Tools                                                                                           | Setting                   | What they drive                                                   | Machine            |
| ----------------------------------------------------------------------------------------------- | ------------------------- | ----------------------------------------------------------------- | ------------------ |
| Cua Driver's desktop tools                                                                      | `pi.features.computerUse` | The apps on your desktop, for the visual specialists only         | with a display     |
| `mcp__browse__*`, from OpenCode Browse                                                          | `pi.features.browserUse`  | A web page in your real browser, with your logins and extensions  | with a display     |
| `mcp__browser_use__browser_exec` and `mcp__browser_use__browser_screenshot`, from `browser-use` | `pi.features.browserUse`  | A hidden Chromium that HolyAgent starts, with a temporary profile | without a display  |
| T3's `preview_*`, `t3_preview_*`, `html_render`, `html_preview`                                 | `pi.features.mcp`         | The page shown in T3 Code, and HTML rendered there                | either, in T3 Code |

Turn any of them off with its setting. All of them need `pi.features.mcp`: with it false there are none.

T3's `device_*` tools belong to the visual roles and are not part of this.

## Connect your browser

OpenCode Browse has two parts: a program HolyAgent runs, and an extension you add to your browser. The two are paired once, with a code. It needs Node.js 22.19 or newer.

### From the terminal

On a local desktop:

1. Run `holyagent setup pi --no-tui --browser-use true`.
2. If the browser does not have the extension, setup opens the [official store page](https://chromewebstore.google.com/detail/opencode-browse/mfnicocicmmlkpjnaffgihfjhdgjkdjg) and waits up to two minutes. Add it, or enable it if it was off.
3. Setup opens the extension's Options and prints a one-time code. Enter the code there.

If you cancel or the wait ends, setup lists what is left and keeps the rest of the setup. Run it again when you are ready.

**Which browser.** Setup uses the one you saved, or the system default if it is a Chromium browser and you saved none. If your saved choice is empty, names several or no longer fits, setup does not guess another. Name one for this run with `--browse-browser chrome`. When it cannot find the browser's profile folder, it opens only the store, and you finish by hand.

**To skip it**, add `--no-open-browse`, which leaves the browser tools on. The older `--open-browse` is still accepted. It can reopen the Options of an extension that is already paired.

It opens nothing in CI, SSH, WSL, a cloud session, a headless one, a dry run or with `--non-interactive`.

### From the setup screen

Open **browser-use**, turn it on and mark the browsers you want. With nothing saved, setup marks only the system default, if it is a Chromium browser. Leave all of them unmarked to run nothing. Review and apply saves your choice, an empty one included.

After you apply and close, setup checks the Browse program and starts the pairing for the first marked browser with the extension enabled. The others stay pending.

### Good to know

- **Setup cannot tell which profile was paired.** Browse confirms that the browser that used the code connected, not which profile it was. Check the Options in the profile you want.
- **An existing pairing is kept**, and called unverified. Setup starts no new one, because Browse can replace a pairing when a profile uses a new code. Look at the Options before you run `browse pair` yourself.
- **Setup never installs an extension**, never copies the code into the browser's launch arguments or its report, and changes no other agent's configuration or other Browse installation. It does not run `browse install`.
- **Where the pairing lives.** In `browser-tokens.json`, in `OPENCODE_BROWSER_HOME`, an absolute `$XDG_DATA_HOME/browse`, or `~/.local/share/browse`. An update keeps it.
- **If an older Browse listener is running**, setup leaves it and points you to Browse's own instructions.
- **After you cancel a pairing**, the browser and Browse's relay may stay open.

`--device-access true` in the same setup also prepares T3's phone simulators ([device-toolchains.md](device-toolchains.md)).

## Asking for it

An Assignment (one bounded task for a specialist) asks for the screen with `screen: true`. The root sets it only for work that has to see or drive one.

- **Another agent file is used.** The dispatch names the role's agent with `-screen`, for example `worker-implementation-screen`, or with `-headless-screen` on a machine without a display. Each of the 18 specialists has all three files. The prompt is the same, and the screen tools are added.
- **The specialist is told what it has.** On a headless machine its instructions say that there is a hidden browser and no desktop. If a tool is missing, it reports that and does not work around it.
- **The launch has to match.** Starting a screen Assignment with an agent that has no screen tools is refused, and so is the opposite (`AgentMismatch`). A launch the root records by hand is not checked.
- **T3's tools need T3 Code.** Anywhere else, a call to them is refused.
- **It works on Pi only.** In Claude Code the dispatch is refused: "the screen capability is available under the pi host only".

### The model it runs on

With Codex, a screen Assignment runs on `gpt-6.1-terra`, whatever the role. The effort stays as the role has it, with `medium` as the minimum: `Explorer.lookup` runs at `medium`, and `Worker.debugging` at `xhigh`. With Kimi the role's usual model and effort stay.

## Forms

Setup, doctor and the dispatch look at the machine and choose a form. It is `headless` in a cloud session, in CI, or without `DISPLAY` or `WAYLAND_DISPLAY`, and `normal` otherwise. `--form` overrides it in setup and doctor.

| Feature        | `normal`                                                                            | `headless`                                                                |
| -------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `computer-use` | `cua-driver mcp`. Needs a graphical session and Pi's MCP                            | Not offered                                                               |
| `browser-use`  | `browse`. Needs a graphical session, `npx`, Node.js 22.19 or newer, and the pairing | `browser_use`. Needs `uvx` and a Chromium. No display, Node.js or pairing |
| `mcp`          | T3's preview tools, in T3 Code                                                      | The same                                                                  |

### What doctor and setup report

`holyagent doctor` prints the form, then `pi capability browser-use` with `ok`, `FAIL` with what is missing and its fix, or a `~` note. With a display it also reports the pairing:

| It says                   | It means                                                     |
| ------------------------- | ------------------------------------------------------------ |
| `ok`                      | A browser is paired                                          |
| `~` installed, not paired | The extension is there. Pair it                              |
| `~` not installed         | No browser it looked at has the extension. Add it, then pair |
| `FAIL`                    | The pairing file cannot be read                              |

A `~` never fails doctor. It looks for the extension in the profiles of Chrome and its channels, Chromium, Edge, Brave, Opera, Vivaldi, and Arc on macOS, and names the ones it read. It starts and writes nothing.

It also checks `node --version` with a display, and `uvx` and a Chromium without one. Setup reports the same, with `~` where doctor says `FAIL`. With `pi.features.mcp` off, both note that no server is registered and that screen specialists get none of its tools.

## Headless: the browser-use MCP server

On a machine without a display, a specialist gets [browser-use](https://github.com/browser-use/browser-use), a Python program that drives a Chromium. It needs no model key.

**What you need** is [uv](https://docs.astral.sh/uv/) (`uvx`), which brings the Python 3.11 or newer it uses, and a Chromium. HolyAgent looks for the Chromium here, in order:

1. The path in `HOLYAGENT_CHROMIUM_PATH`, or its old name `PLAYWRIGHT_MCP_EXECUTABLE_PATH`. A path that does not exist counts as no Chromium.
2. The folder in `PLAYWRIGHT_BROWSERS_PATH`. If you set this one, the next is not tried.
3. `/opt/pw-browsers`, where cloud images put it.

In a folder it takes the `chromium` entry, or the newest `chromium-<revision>`. Nothing downloads a browser for you. To get one:

```sh
PLAYWRIGHT_BROWSERS_PATH=<folder> uvx playwright install chromium
```

**To turn it off**, set `pi.features.browserUse: false`, or run `holyagent setup --browser-use false`. That turns off both forms. You cannot turn off the headless one alone.

**In T3 Code it is not started.** The specialist drives T3's own browser with the `preview_*` tools, where you can see it. A second, hidden browser would add nothing. Setup and doctor run outside the session and still list it. OpenCode Browse stays available in T3 Code, because it drives your real browser ([t3-code.md](t3-code.md#browser)).

**Nothing is kept.** The profile, screenshots, logs and login data live in a temporary folder that is deleted at the end, and telemetry is off. Only uv's package cache stays.

### Security of the headless form

- **`browser_exec` runs code on your machine.** It is Python with your account's rights, not only a browser command. HolyAgent does not pass your API keys and other secrets in its environment. That is a precaution and not a boundary: the same Python can read your home folder and the environment of your other processes.
- **The browser's control port has no password.** It listens on 127.0.0.1 only. On a machine you share, another account can connect to it while the browser runs.
- **As root, Chromium runs without its sandbox** (`--no-sandbox`), as on cloud images. A page that exploits the browser is then not contained.

## How it works inside

This part is for people who work on HolyAgent.

### Starting the servers

The extension registers both browser servers when a screen specialist's session starts, and nowhere else (`registerScreenServers` in `screen.ts`). A server in `~/.pi/agent/mcp.json` would start in the root and in all 18 specialists, so setup writes no file. The root is kept from every tool of both.

Neither is a Pi package. Their versions come from `pi-packages.json` and `pypi-packages.json`, and `mise run deps:update` moves them, to a stable release and never down.

**A repository cannot redirect where the code comes from:**

- The npm ones run as `npx --registry=https://registry.npmjs.org/ --@<scope>:registry=https://registry.npmjs.org/ -y <package>@<floor> ...`. Both registry flags are there because a project's `.npmrc` can set either.
- `browser-use` runs with `--no-config` and the public index, so a project's `uv.toml` or `pyproject.toml` is ignored:

  ```sh
  uvx --no-config --default-index https://pypi.org/simple --from 'browser-use>=1.0.0,<2.0.0' browser-use --cli-mcp
  ```

- Both start in your home folder, because `npx` would run a package it finds in the project's own `node_modules`.

If a server cannot be registered, the specialist is told on its first run.

### The tools of each server

OpenCode Browse, read at 0.0.15: `execute` (Playwright code in your tab), `status`, `settings`, `network`, `recording`, `flight_recorder`, `session_new`, `session_use`, `session_list`, `session_reset`, `session_delete`, `session_adopt`, `session_allowlist`, `tabs_cleanup`, `secrets_list`, `secrets_status`, `secrets_refresh` and `secrets_run`. The pairing is described in [its README](https://github.com/anomalyco/browse/blob/v0.1.5/README.md#pairing) at 0.1.5, and the program is [`@opencode/browse`](https://github.com/anomalyco/browse).

`browser-use`, read at 1.0.0: `browser_exec`, whose variables stay between calls, `browser_screenshot` and `browser_login`. The last is not given to specialists, because it waits for a person.

### The headless launcher

`browser-use` needs a browser that is already running. Without one it may start its own, or attach to a Chrome you have open, with your tabs and logins. So the extension registers `holyagent browser-server`, which:

1. catches `SIGINT`, `SIGTERM` and `SIGHUP`;
2. creates a temporary folder;
3. starts Chromium with `--headless=new --remote-debugging-port=0 --remote-debugging-address=127.0.0.1 --user-data-dir=<temporary>/profile`, and `--no-sandbox` only as root. With port 0, Chromium picks a free port and writes it to `DevToolsActivePort`, so no other program can take it first;
4. waits up to 20 seconds for `http://127.0.0.1:<port>/json/version` to answer;
5. runs `uvx` with `BU_CDP_URL=http://127.0.0.1:<port>`, `BU_NAME=holyagent-<port>`, `ANONYMIZED_TELEMETRY=0`, and `BROWSER_USE_CONFIG_DIR`, `BH_HOME` and `BROWSER_HARNESS_HOME` in the temporary folder.

The server gets only the variables in `SERVER_ENVIRONMENT_ALLOWLIST` (`pi/browser-launch.ts`): the basics such as `PATH` and `HOME`, the proxy and certificate ones, uv's cache, Python and TLS settings, the XDG folders, and what Windows needs. `UV_INDEX`, `UV_EXTRA_INDEX_URL`, `UV_FIND_LINKS`, `PIP_*` and `PYTHONPATH` are left out, since they could change where the package comes from. Chromium itself gets the whole environment.

**When it ends**, for any reason, it stops the server, then Chromium, then deletes the folder. Each is asked to stop and killed after three seconds, with its child processes (`taskkill /T /F` at once on Windows). A start that fails is undone the same way. Only `SIGKILL` leaves a Chromium and a folder behind.

## What is not confirmed

The launcher is tested with fake processes. No test has started Pi, a browser, a server, `uvx` or T3 Code, so these are open:

- whether a server connects before the specialist's first call, and whether `npx` or `uvx` downloads its package in time on a new machine;
- whether a cloud image's Chromium starts with these flags, `browser-use` attaches to it, and its background process ends with the browser;
- whether `BROWSER_USE_CONFIG_DIR`, `BH_HOME` and `BROWSER_HARNESS_HOME` are all respected;
- what Browse's own update (`OPENCODE_BROWSER_AUTO_UPDATE`) does under `npx`;
- whether `npx` prefers the registry's copy over one in a project's `node_modules`.
