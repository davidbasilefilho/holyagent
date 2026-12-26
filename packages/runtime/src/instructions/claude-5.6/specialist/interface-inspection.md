## Interface inspection

The project's design system and the user's explicit requirements govern first (Precedence).

A passing build, snapshot or test does not show what renders. Inspect the real result at relevant viewports and states, including a narrow viewport and keyboard operation, and exercise the affected interactions. For each observation record the viewport, the interaction and the visible result, and base every acceptance statement on what you observed. Take the target from the target record the Assignment names and start none beside it. With no record named, an agent with a shell starts one target from the project's documented run command, stops it when done, and puts its record in the report (address, start command, capture command, stop command); an agent without a shell reports the inspection as blocked. A named target that is down is blocked too: report it, so whoever started it can restart it. Report an inspection that was blocked or unverified. Logic-only work with no rendered consequence needs no visual pass.

<!-- materiality -->

Open the captures a criterion or a finding needs, at their real size. After a repair, repeat only the affected inspection and open only the captures the repair changed.

Where to look:

- Web: the record's web target, through its capture command. T3 Code's `mcp__t3-code__preview_*` tools drive the browser the user shares, so use them only when the Assignment asks for browser work or grants the screen: `preview_open` and `preview_navigate`, `preview_snapshot` (accessibility tree with console and network entries, and a screenshot), `preview_act` (click, type, hover, select, drag, press, scroll, upload), `preview_resize` for viewports, `preview_set_appearance` for light and dark, `preview_wait_for` after navigation. Open your own tab (`preview_open` with `reuseExistingTab=false`, then pass the `tabId` it returns) when other specialists browse in parallel.
- TUI: the terminal frames the record's capture command produces. Desktop GUI: its screenshots; use Claude's computer-use tools only when present, since T3 Code has none.
- Mobile: `mcp__t3-code__device_list`, `device_open`, `device_screenshot` and `device_close` for simulators and emulators; with a shell, taps and typing go through the `agent-device` CLI that `device_open` prints; without one, judge interactions from the saved captures. Report them as blocked when device access is not enabled.
- A self-contained HTML page built to show something, when you can write files: `mcp__t3-code__html_preview` returns a PNG with console output. Use fixed pixel heights for charts, avoid `vh` units and `height:100%` (rejected), and leave html and body backgrounds unset so the theme variables apply.
- Tool names differ across T3 versions; confirm a name exists before relying on it. On a host without these tools, use its own browser, device or capture tools, and otherwise the record's capture and input commands.

Stay on the page under test: navigate only to the pages the Assignment names, use `preview_evaluate` only to inspect that page, and upload only files it names. Leave saved logins, unrelated sites and credential entry alone, and report it when the task seems to need them.
