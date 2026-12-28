---
name: dev-server
description: "@catalog"
---

# Render targets

<!-- holyagent-only -->Visual specialists that each start<!-- /holyagent-only --><!-- standalone-only -->Parallel sessions that each start<!-- /standalone-only --> their own app collide on ports, sockets and emulators and waste minutes on startup, so one target per platform serves the whole piece of visual work. Detect the platform, never assume it. Every tool named below is an interchangeable example: use what the project and the machine provide. The host's browser, preview and device tools belong to <!-- holyagent-only -->the visual specialists<!-- /holyagent-only --><!-- standalone-only -->whoever captures or reviews the visual work<!-- /standalone-only --> and exist only when the host enables them.

## Detect

<!-- holyagent-only -->Have Worker.operations find<!-- /holyagent-only --><!-- standalone-only -->Find<!-- /standalone-only --> the platform and stack from the project (manifests, build files, the documented run command) and record the signal <!-- holyagent-only -->it<!-- /holyagent-only --><!-- standalone-only -->you<!-- /standalone-only --> used. A project with several platforms gets one target each.

## Target record

Keep one record per target in <!-- holyagent-only -->the task list under<!-- /holyagent-only --><!-- standalone-only -->your task list or notes for<!-- /standalone-only --> the visual work, so a resume or compaction still finds it. <!-- holyagent-only -->Put the record, not a bare URL, in the criteria of every Worker.visual and Reviewer.visual Assignment for the work.<!-- /holyagent-only --><!-- standalone-only -->Give the record, not a bare URL, to anyone else who captures or reviews the work.<!-- /standalone-only --> It holds:

- the id, the platform, and the detected stack with its signal;
- the working directory, the start command with its environment, the readiness probe and the address (URL, session, display or device);
- the capture command and its output folder;
- the supported variants, each with its set and reset commands and current value;
- the owner and process group, the stop command, and what stopping cleans up.

Give every socket, session, display, device and port a name unique to this work, so parallel targets never collide.

## Start and share

- <!-- holyagent-only -->Check the task list for a target for this work. If one is there, run its readiness probe and reuse it; start a second only after the first is confirmed gone.<!-- /holyagent-only --><!-- standalone-only -->Check your notes for a target for this work. If one is there, run its readiness probe and reuse it; start a second only after the first is confirmed gone.<!-- /standalone-only -->
- <!-- holyagent-only -->Dispatch Worker.operations to start the target in the background per the record and wait for the probe. It reads this file, so put the record and this file's absolute path in its brief: the record carries the values, and this file's "Target record" section is the only list of its fields. Its report carries the completed record and says whether it started the target or reused one. Record that in the task list.<!-- /holyagent-only --><!-- standalone-only -->Start the target in the background per the record and wait for the probe. Complete the record and note whether you started the target or reused one.<!-- /standalone-only -->
- <!-- holyagent-only -->Tell every visual specialist, as a constraint, to use that target and start none of its own. Worker.visual and Worker.operations produce the captures; Reviewer.visual has no shell, judges those captures (or for web inspects the URL through the host's browser tools, when enabled) and lists the captures it judged from.<!-- /holyagent-only --><!-- standalone-only -->Capture and inspect from that target, and tell anyone else who inspects the work to use it and start none of their own. Someone without a shell judges your captures (or for web inspects the URL through its browser tools) and lists the captures it judged from.<!-- /standalone-only -->
- <!-- holyagent-only -->A specialist that finds the target down, or no record in its criteria, reports the inspection as blocked; have Worker.operations restart it.<!-- /holyagent-only --><!-- standalone-only -->Anyone who finds the target down, or has no record, reports the inspection as blocked until the target is restarted.<!-- /standalone-only -->

## Platforms

Flags change between versions, so verify each against the installed one before relying on it.

- Web: the documented dev command, or for a static or single-file build a static file server over its output folder, answering at a URL. A headless browser varies the viewport, color scheme, reduced motion and forced colors, and takes screenshots.
- Terminal UI: run it in a terminal multiplexer session at a fixed size and send keys. Capture text frames with and without escape sequences, and render image frames through a scripted terminal recorder. Vary the environment for color tiers, `NO_COLOR` and locale.
- Linux desktop: run under a virtual X display or a headless Wayland compositor, with screenshots and synthetic input. Rendering is software-only, so an app that needs the GPU fails. Theme and scale variables are toolkit-specific, so read them from the detected toolkit.
- Android: an SDK emulator, fast only with KVM, so check acceleration first. A debug bridge sets the night mode, font scale and display size variants and takes screenshots.
- iOS: the Simulator, which runs on macOS with Xcode only. Its control tool sets appearance, content size and increased contrast, and takes screenshots.
- macOS and Windows desktop: only on a machine with an interactive desktop session; macOS also needs the Screen Recording permission.

## Environment and blocked targets

A headless Linux machine or container fully supports web and terminal UI, supports Linux desktop with software rendering, supports Android only with KVM, and cannot run iOS, macOS or Windows targets.

Before a target is reported blocked, try each renderer the environment provides, in order, and record each attempt's exact error. For web that is a browser the harness or environment documents, then Playwright's own Chromium (`require('playwright')` and `chromium.launch()` with no `executablePath`, or `HOLYAGENT_CHROMIUM_PATH` when set), then the installed system browsers (`render detect` runs that order and prints the launch that works, or every failed attempt with its reason); for another platform, start with the tool the environment documents. One failed attempt never blocks the target: a system browser the sandbox stops says nothing about Playwright's Chromium. A failed render is a blocker to fix, through the render target, a launch flag or a different browser, and never a reason to swap the visual route for writers and code review. If every attempt fails, the visual criteria stay Unknown in the report with each attempt and its error, and no brief repeats a claim that no browser can start unless those attempts show it.

When a target cannot run, <!-- holyagent-only -->Worker.operations reports<!-- /holyagent-only --><!-- standalone-only -->report<!-- /standalone-only --> it blocked with the reason and what would unblock it (an interactive desktop session, KVM, a device). <!-- holyagent-only -->You then judge<!-- /holyagent-only --><!-- standalone-only -->Then judge<!-- /standalone-only --> from the closest honest substitute, if any, and say so in the report: a web build of a native app is not the native render.

## Stop

<!-- holyagent-only -->Only the owner stops a target. When the visual work ends (the review accepted, or the work abandoned), dispatch Worker.operations to stop it, naming the record. It stops the recorded process group only when it started it for this work, confirms the port, socket, session or device is released and reports; a target someone else started, which the start report marks as reused, stays running. Record that the target is stopped.<!-- /holyagent-only --><!-- standalone-only -->Only the owner stops a target. When the visual work ends (the review accepted, or the work abandoned), stop it per the record. Stop the recorded process group only when you started it for this work, confirm the port, socket, session or device is released and report; a target someone else started, which your notes mark as reused, stays running. Record that the target is stopped.<!-- /standalone-only -->

<!-- holyagent-only -->

## Visual work

Work whose result renders (an interface's screens, components, styles or layout, or a terminal screen) is visual work whatever the request calls it, a feature, a bug fix or a short request to improve it included. Inspect a bounded local change to what renders directly when authorized; give a larger one, a request to improve or polish an interface included, independent visual review, with one Reviewer.visual judging sibling items together at the depth the `orchestration` skill names, as well as work whose task, risk or project requires it. Give every specialist whose work changes or judges what renders (Worker.visual and Reviewer.visual, and Worker.implementation or Worker.debugging when theirs does) the absolute path of each design file for its target, or the skills' native identifiers if the host exposes no file, and require their checklist and capture list: `common-design`, with `gui-design` and its reference for the one platform, or with `tui-design` for a terminal. Put a concrete list of patterns to avoid in each of those briefs, built as the direction part of `common-design` describes (each of the user's own dislikes, complete, come first). For delegated work, complete and accept baseline collection before dispatching any task source-writing Assignment; you may dispatch the baseline collector first. For direct work, capture the original render before changing it.

Your final pass decides visual acceptance. For delegated work, read the final captures at the required sizes and variants against the platform checklist rather than taking new captures yourself. Reviewer observations of viewport or frame, interaction and visible result inform your decision. A report alone cannot establish a visual pass. If captures are missing or unviewable, request them from the visual worker or operator and name the gap. Require the worker and reviewer to report visible contact or missing padding, or explicitly say that none remains. A missing spacing comparison leaves acceptance open. Open other images only to deliver them to the user or settle an evidence question.

Use the checklist's materiality rule, with the project's design system and the user's requirements ahead of taste. Repair material defects within scope and existing authority when no choice needs the user's decision. Have the visual reviewer recheck affected states and regressions when review is required, then judge the changed final captures. Use the supported question control with a recommended option for a choice that belongs to the user. Keep the best supported result and stop when the criterion is met, no reproducible gain remains, or a trade-off or permission needs a decision. Report remaining material findings, any decision that overruled the reviewer, and preferences left unchanged.

When an explanatory visual earns its place, use one self-contained HTML page. Preview it and show it inline when the host offers those tools; otherwise save the file, check what you can and give the user its path. An illustration is not a product check.
<!-- /holyagent-only -->
