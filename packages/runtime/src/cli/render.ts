import { Effect } from "effect"

import { shellLive } from "../setup/shell.ts"
import type { Command } from "./types.ts"
import { present } from "./views.ts"

// The probe loads only when its command runs, so no bundle that merely lists the commands carries it.
const detectModule = () => Effect.promise(() => import("../render/detect.ts"))

/** The `render` commands. */
export const RENDER_COMMANDS: ReadonlyArray<Command> = [
  {
    path: ["render", "detect"],
    usage: "render detect",
    summary:
      "Find a browser that starts headless here (the environment's, Playwright's own Chromium, then the system's) and print the launch that works, or every attempt and why it failed",
    output:
      "TOON: `launch` (executablePath, source and, for Playwright's own install, a note) when a browser started, else `launch: none` and a `next` line; `attempts` rows of source, target, ok and reason, in the order they were tried, up to the one that worked",
    notes: [
      "tries, in order: the executables named by CHROME_BIN, CHROME_PATH, GOOGLE_CHROME_BIN and PUPPETEER_EXECUTABLE_PATH; Playwright's Chromium and headless shell in PLAYWRIGHT_BROWSERS_PATH and then in Playwright's default cache, newest revision first; Chrome, Chromium and Edge on PATH and at their usual places. Each is started once, headless and without a sandbox as Playwright starts it, on an empty page, and works when it exits 0 and prints the page; the first that works ends the search",
      "a browser that fails is not the end: use `launch` as the executablePath of the render target (a Playwright install needs none when the library's revision matches), and give the briefs that name the target this result, not a statement that no browser exists",
      "Chromium family only, and nothing is installed or changed; with no working browser the attempts are the evidence of the blocker, and installing one is a decision for the user or the environment",
    ],
    flags: {},
    positionals: 0,
    stateless: true,
    run: (call) =>
      Effect.gen(function* () {
        const { detectRender } = yield* detectModule()
        const found = yield* detectRender({ env: call.env, cwd: call.cwd }).pipe(
          Effect.provide(shellLive(call.env)),
        )
        return present({
          launch: found.launch ?? "none",
          attempts: found.attempts.map((attempt) => present({ ...attempt })),
          next:
            found.launch === undefined
              ? "No browser started: report these attempts as the blocker, and ask whether a Chromium may be installed (`playwright install chromium-headless-shell`) rather than declaring that none exists"
              : undefined,
        })
      }),
  },
]
