import { existsSync } from "node:fs"
import { homedir } from "node:os"

import { Effect } from "effect"

import { playwrightBrowser } from "./a11y.ts"
import type { RenderEnvironment } from "./schema.ts"
import { launchBrowser } from "./starters/web/scripts/axe-scan.ts"

/** What {@link probeRender} needs from the machine; tests replace it. */
export interface RenderProbe {
  /** Starts headless Chromium as capture does and reports its version; rejects when none starts. */
  readonly launch: (
    env: Readonly<Record<string, string | undefined>>,
  ) => Promise<{ readonly version: string }>
  /**
   * The executable Playwright manages (`playwright install chromium`): its headless shell when
   * installed.
   */
  readonly playwrightExecutable: () => string
  readonly exists: (path: string) => boolean
  readonly home: string
}

const live: RenderProbe = {
  launch: async (env) => {
    const browser = await launchBrowser(env)
    const version = browser.version()
    await browser.close()
    return { version }
  },
  playwrightExecutable: () => playwrightBrowser(),
  exists: existsSync,
  home: homedir(),
}

/** A path with the home folder shown as `~`, so a record names no user. */
const shown = (path: string, home: string) =>
  home !== "" && path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path

/** The first line of an error, short enough for a record. */
const firstLine = (cause: unknown, home: string) => {
  const text = cause instanceof Error ? cause.message : String(cause)
  const line = (text.split("\n").find((entry) => entry.trim() !== "") ?? text).trim()
  const plain = home === "" ? line : line.replaceAll(home, "~")
  return plain.length > 200 ? `${plain.slice(0, 197)}...` : plain
}

/**
 * Finds the browser capture and the judge's kit would start and tries a headless launch of it, as
 * capture does: the executable `BENCHMARK_BROWSER` names, else the one Playwright manages (its
 * headless shell when installed, else its full Chromium), else the Chrome the machine has (found
 * through Playwright's `chrome` channel, so its executable is not named). The answer goes into each
 * run's manifest, so a score never has to guess which browser rendered it. A launch that fails is
 * an answer, not an error: `headless` is `failed` and `detail` has the first line of why.
 *
 * @example
 *   probeRender(process.env) // { source: "playwright", executable: "~/.cache/ms-playwright/...", version: "136.0.7103.25", headless: "launched" }
 */
export const probeRender = (
  env: Readonly<Record<string, string | undefined>> = process.env,
  machine: RenderProbe = live,
): Effect.Effect<RenderEnvironment> =>
  Effect.gen(function* () {
    const named = env["BENCHMARK_BROWSER"]
    const playwright = machine.playwrightExecutable()
    const found =
      named !== undefined && named !== ""
        ? { source: "BENCHMARK_BROWSER" as const, executable: named }
        : machine.exists(playwright)
          ? { source: "playwright" as const, executable: playwright }
          : undefined
    const launched = yield* Effect.tryPromise({
      try: () => machine.launch(env),
      catch: (cause) => firstLine(cause, machine.home),
    }).pipe(Effect.result)
    if (launched._tag === "Failure")
      return {
        source: found?.source ?? "none",
        executable: found === undefined ? null : shown(found.executable, machine.home),
        version: null,
        headless: "failed",
        detail: launched.failure,
      } satisfies RenderEnvironment
    return {
      source: found?.source ?? "system-chrome",
      executable: found === undefined ? null : shown(found.executable, machine.home),
      version: launched.success.version,
      headless: "launched",
    } satisfies RenderEnvironment
  })
