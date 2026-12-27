---
name: dev-server
description: "@catalog"
---

# Render targets

<!-- holyagent-only -->Visual specialists that each start<!-- /holyagent-only --><!-- standalone-only -->Parallel sessions that each start<!-- /standalone-only --> their own app collide on ports, sockets and emulators and waste minutes on startup, so one target per platform serves the whole piece of visual work. Detect the platform, never assume it. Every tool named below is an interchangeable example: use what the project and the machine provide.

## Detect

<!-- holyagent-only -->For direct visual work, detect, start and stop the target yourself. When several specialists share it, start it yourself or dispatch Worker.operations to. A single Worker.visual whose brief names no target starts its own, stops it when done and puts its record in the report.

<!-- /holyagent-only -->Find the platform and stack from the project (manifests, build files, the documented run command) and record the signal you used. A project with several platforms gets one target each.

## Target record

Keep one record per target in <!-- holyagent-only -->the task list under<!-- /holyagent-only --><!-- standalone-only -->your task list or notes for<!-- /standalone-only --> the visual work, so a resume or compaction still finds it. <!-- holyagent-only -->Put the record, not a bare URL, in the criteria of every Worker.visual and Reviewer.visual Assignment for the work.<!-- /holyagent-only --><!-- standalone-only -->Give the record, not a bare URL, to anyone else who captures or reviews the work.<!-- /standalone-only --> It holds:

- the id, the platform, and the detected stack with its signal;
- the working directory, the start command with its environment, the readiness probe and the address (URL, session, display or device);
- the capture command and its output folder;
- the supported variants, each with its set and reset commands and current value;
- the owner and process group, the stop command, and what stopping cleans up.

Give every socket, session, display, device and port a name unique to this work, so parallel targets never collide.

## Start and share

1. <!-- holyagent-only -->Check the task list for a target for this work. If one is there, run its readiness probe and reuse it; start a second only after the first is confirmed gone.<!-- /holyagent-only --><!-- standalone-only -->Check your notes for a target for this work. If one is there, run its readiness probe and reuse it; start a second only after the first is confirmed gone.<!-- /standalone-only -->
2. <!-- holyagent-only -->Start the target in the background per the record, wait for the probe, and record in the task list whether you started it or reused one. When Worker.operations starts it, put the record and this file's absolute path in its brief: the record carries the values, and this file's "Target record" section is the only list of its fields. Its report carries the completed record and says whether it started the target or reused one.<!-- /holyagent-only --><!-- standalone-only -->Start the target in the background per the record and wait for the probe. Complete the record and note whether you started the target or reused one.<!-- /standalone-only -->
3. <!-- holyagent-only -->Tell every visual specialist that shares it, as a constraint, to use that target and start none of its own. Worker.visual and Worker.operations produce the captures; Reviewer.visual judges those captures (or for web inspects the URL through its browser tools) and lists the captures it judged from. A specialist that finds the named target down, and a Reviewer.visual with neither a record nor captures, reports the inspection as blocked, and you restart the target.<!-- /holyagent-only --><!-- standalone-only -->Capture and inspect from that target, and tell anyone else who inspects the work to use it and start none of their own. Someone without a shell judges your captures (or for web inspects the URL through its browser tools) and lists the captures it judged from. Anyone who finds the target down, or has no record, reports the inspection as blocked until the target is restarted.<!-- /standalone-only -->

## Platforms

Flags change between versions, so check each against the installed one before relying on it.

- Web: the documented dev command, or for a static or single-file build a static file server over its output folder, answering at a URL. A headless browser varies the viewport, color scheme, reduced motion and forced colors, and takes screenshots.
- Terminal UI: run it in a terminal multiplexer session at a fixed size and send keys. Capture text frames with and without escape sequences, and render image frames through a scripted terminal recorder. Vary the environment for color tiers, `NO_COLOR` and locale.
- Linux desktop: run under a virtual X display or a headless Wayland compositor, with screenshots and synthetic input. Rendering is software-only, so an app that needs the GPU fails. Theme and scale variables are toolkit-specific, so read them from the detected toolkit.
- Android: an SDK emulator, fast only with KVM, so check acceleration first. A debug bridge sets the night mode, font scale and display size variants and takes screenshots.
- iOS: the Simulator, which runs on macOS with Xcode only. Its control tool sets appearance, content size and increased contrast, and takes screenshots.
- macOS and Windows desktop: only on a linked user computer with an interactive session; macOS also needs the Screen Recording permission.

## Environment and blocked targets

A headless Linux container fully supports web and terminal UI, supports Linux desktop with software rendering, supports Android only with KVM, and cannot run iOS, macOS or Windows targets.

Before a target is reported blocked, try each renderer the environment provides, in order, and record each attempt's exact error. For web that is a browser the harness or environment documents, then Playwright's own Chromium (`require('playwright')` and `chromium.launch()` with no `executablePath`, or `HOLYAGENT_CHROMIUM_PATH` when set), then the installed system browsers (`render detect` runs that order and prints the launch that works, or every failed attempt with its reason); for another platform, start with the tool the environment documents. One failed attempt never blocks the target: a system browser the sandbox stops says nothing about Playwright's Chromium. A failed render is a blocker to fix, through the render target, a launch flag or a different browser, and never a reason to swap the visual route for writers and code review. If every attempt fails, the visual criteria stay Unknown in the report with each attempt and its error, and no brief repeats a claim that no browser can start unless those attempts show it.

When a target cannot run, <!-- holyagent-only -->whoever tried to start it reports<!-- /holyagent-only --><!-- standalone-only -->report<!-- /standalone-only --> it blocked with the reason and what would unblock it (a linked computer, KVM, a device). <!-- holyagent-only -->You then judge<!-- /holyagent-only --><!-- standalone-only -->Then judge<!-- /standalone-only --> from the closest honest substitute, if any, and say so in the report: a web build of a native app is not the native render.

## Stop

<!-- holyagent-only -->When the visual work ends (the review accepted, or the work abandoned), stop the target yourself with its recorded stop command, whoever started it for this work: a specialist's start for this work counts as yours, so no agent is dispatched to stop it. Stop only the recorded process group, and confirm the port, socket, session or device is released; a target the record marks as reused belongs to someone else and stays running. Record that the target is stopped.<!-- /holyagent-only --><!-- standalone-only -->Only the owner stops a target. When the visual work ends (the review accepted, or the work abandoned), stop it per the record. Stop the recorded process group only when you started it for this work, confirm the port, socket, session or device is released and report; a target someone else started, which your notes mark as reused, stays running. Record that the target is stopped.<!-- /standalone-only -->

<!-- holyagent-only -->

## Visual work

Work whose result renders (an interface's screens, components, styles or layout, or a terminal screen) is visual work whatever the request calls it, a feature, a bug fix or a short request to improve it included. Inspect a bounded local change to what renders directly when authorized. For a larger one, a request to improve or polish an interface included, weigh an independent visual review: someone who did not build it sees what you have stopped seeing, so it pays when people will use the result and a miss would cost more than the look. Work whose task, risk or project requires one gets it. One Reviewer.visual judges sibling items together at the depth the `orchestration` skill names. Give every specialist whose work changes or judges what renders (Worker.visual and Reviewer.visual, and Worker.implementation or Worker.debugging when theirs does) the absolute path of each design file for its target, or the skills' native identifiers if the host exposes no file, and require their checklist and capture list: `common-design`, with `gui-design` and its reference for the one platform, or with `tui-design` for a terminal. Put a concrete list of patterns to avoid in each of those briefs, built as the direction part of `common-design` describes (each of the user's own dislikes, complete, come first). Whoever builds the change captures the original render before the first edit, in the same Assignment for delegated work, so no separate collector runs; require those baseline captures as evidence in its brief.

Your final pass decides visual acceptance. For delegated work, read against the platform checklist the captures behind each finding plus the narrowest and the widest final capture of each item, rather than every capture or new ones of your own. Reviewer observations of viewport or frame, interaction and visible result inform your decision. A report alone cannot establish a visual pass. If captures are missing or unviewable, request them from the visual worker or operator and name the gap. Open other images only to deliver them to the user or settle an evidence question.

Use the checklist's materiality rule, with the project's design system and the user's requirements ahead of taste. Repair material defects within scope and existing authority when no choice needs the user's decision. Have the visual reviewer recheck affected states and regressions when review is required, then judge the changed final captures. Use the supported question control with a recommended option for a choice that belongs to the user. Keep the best supported result and stop when the criterion is met, no reproducible gain remains, or a trade-off or permission needs a decision. Report remaining material findings, any decision that overruled the reviewer, and preferences left unchanged.

When an explanatory visual earns its place, use one self-contained HTML page. Preview it and show it inline when the host offers those tools; otherwise save the file, check what you can and give the user its path. An illustration is not a product check.
<!-- /holyagent-only -->
