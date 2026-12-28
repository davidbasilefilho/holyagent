---
name: dev-server
description: "@catalog"
---

# Render targets and dev servers

Visual work breaks down when parallel <!-- holyagent-only -->specialists<!-- /holyagent-only --><!-- standalone-only -->agents<!-- /standalone-only --> spin up colliding servers, guess readiness from a bare URL, or give up on the first browser error and fall back to reading code. Share one recorded render target per platform across the task, using unique names per work item for sockets, sessions, displays, devices, and ports.

## Passing a complete target record

Store every running target in notes and pass the full record—never a bare URL—in visual <!-- holyagent-only -->specialists' criteria so each specialist knows<!-- /holyagent-only --><!-- standalone-only -->agents' criteria so each agent knows<!-- /standalone-only --> how to probe, toggle variants, capture, and avoid interfering with ownership: `id`, `platform`, detected stack and signal, working directory, start command and environment, readiness probe, address, capture command and output folder, supported variants (set, reset, and current value), owner and process group, and stop command with cleanup.

## Platform reality and renderer discovery

Know what the host can actually render before burning time: headless Linux containers run web and TUI cleanly, Linux desktop runs software-only (GPU apps fail), Android needs KVM, and iOS, macOS desktop, and Windows desktop need an interactive linked host (macOS also requires Screen Recording permission).

For web targets, <!-- holyagent-only -->run `holyagent-cli render detect` before claiming no browser exists—<!-- /holyagent-only -->a failed or sandboxed system browser does not mean Playwright's Chromium is absent (<!-- holyagent-only -->`render detect` checks<!-- /holyagent-only --><!-- standalone-only -->check<!-- /standalone-only --> `CHROME_BIN`, `CHROME_PATH`, `GOOGLE_CHROME_BIN`, and `PUPPETEER_EXECUTABLE_PATH`, then `PLAYWRIGHT_BROWSERS_PATH` and Playwright's cache newest first, then system Chrome, Chromium, and Edge<!-- holyagent-only -->, without installing anything<!-- /holyagent-only -->). Never substitute code review for visual verification; mark visual criteria `Unknown` only after every available renderer fails, recording the exact error.

## Ownership and lifecycle

- <!-- holyagent-only -->The root<!-- /holyagent-only --><!-- standalone-only -->The main agent<!-- /standalone-only --> starts a shared target (or a lone visual builder with no target starts and stops its own) and captures the baseline before the first edit.
- Weigh independent visual review according to risk, and inspect the final captures behind each finding plus the narrowest and widest views before finishing.
- Stop only targets you started via their recorded stop command—never stop a target marked `reused`.
- For explanatory HTML visuals when no inline thread renderer exists, save a self-contained HTML file and report its path.
