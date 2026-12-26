import { existsSync, realpathSync } from "node:fs"
import { dirname, join } from "node:path"

import { Effect, Schema } from "effect"
import { chromium } from "playwright"

/**
 * The script of a starter that runs the capture's axe scan on its own build (`bun run check:a11y`).
 * A session runs it before it finishes, and the preflight checks that it runs in the sandbox.
 */
export const A11Y_SCRIPT = "check:a11y"

/** The file the preflight session writes the check's output to, in its workspace. */
export const A11Y_OUTPUT = "a11y-check.txt"

/** The line the check prints when it ends passed; the preflight looks for it in its output. */
export const A11Y_PASSED = /^a11y check passed: /m

const PackageJson = Schema.Struct({
  scripts: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
})

/**
 * Whether the starter in `directory` defines {@link A11Y_SCRIPT}; a folder with no package.json has
 * none.
 */
export const hasA11yCheck = (directory: string) =>
  Effect.tryPromise(() => Bun.file(join(directory, "package.json")).text()).pipe(
    // A package.json holds many keys besides the scripts, so the ones left out are ignored.
    Effect.flatMap(
      Schema.decodeUnknownEffect(Schema.fromJsonString(PackageJson), {
        onExcessProperty: "ignore",
      }),
    ),
    Effect.map((manifest) => manifest.scripts?.[A11Y_SCRIPT] !== undefined),
    Effect.orElseSucceed(() => false),
  )

/** What a sandboxed session needs to start the Chromium the capture uses. */
export interface SessionBrowser {
  /** The variable that names the executable, for the session's environment. */
  readonly env: Readonly<Record<string, string>>
  /** The folders to open for reading in the session's sandbox. */
  readonly readable: ReadonlyArray<string>
}

const HEADLESS_SHELL =
  process.platform === "win32" ? "chrome-headless-shell.exe" : "chrome-headless-shell"

/**
 * The executable Playwright manages for headless runs: its headless shell when one of the same
 * revision is installed beside the full Chromium `executable`, else `executable` itself. The full
 * Chromium can die inside a session's sandbox ("Target page, context or browser has been closed")
 * where the headless shell, which is what Playwright launches itself for a headless run, works.
 *
 * @example
 *   playwrightBrowser("/opt/pw/chromium-1243/chrome-linux64/chrome") // "/opt/pw/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell"
 */
export const playwrightBrowser = (executable: string = chromium.executablePath()): string => {
  const revision = /^(.*)[/\\]chromium-(\d+)[/\\]/.exec(executable)
  if (revision?.[1] === undefined || revision[2] === undefined) return executable
  const root = join(revision[1], `chromium_headless_shell-${revision[2]}`)
  if (!existsSync(root)) return executable
  const shell = new Bun.Glob(`chrome-headless-shell-*/${HEADLESS_SHELL}`).scanSync({ cwd: root })
  const [found] = [...shell].toSorted()
  return found === undefined ? executable : join(root, found)
}

/**
 * The Chromium the capture would launch, named for a sandboxed session: `BENCHMARK_BROWSER`, else
 * the one Playwright manages ({@link playwrightBrowser}: its headless shell when installed, else
 * the full Chromium). The sandbox hides the home folder, where Playwright keeps its browser, so the
 * folder holding the executable (the whole app bundle on macOS) is opened for reading and the
 * executable is passed as `BENCHMARK_BROWSER`. Undefined when neither exists: the session then
 * finds a Chrome of the system, or none, and the preflight says so.
 */
export const sessionBrowser = (
  env: Readonly<Record<string, string | undefined>> = process.env,
  playwright: () => string = playwrightBrowser,
): SessionBrowser | undefined => {
  const named = env["BENCHMARK_BROWSER"]
  const executable = named !== undefined && named !== "" ? named : playwright()
  if (!existsSync(executable)) return undefined
  const real = realpathSync(executable)
  const bundle = /^(.*?\.app)\//.exec(real)?.[1]
  return { env: { BENCHMARK_BROWSER: executable }, readable: [bundle ?? dirname(real)] }
}

/** What the sessions of a starter need to run its `check:a11y`: nothing for a starter without one. */
export interface A11ySession extends SessionBrowser {
  /** Whether the starter has the script, so the preflight runs it. */
  readonly check: boolean
}

/**
 * What the sessions of the starter in `directory` need for {@link A11Y_SCRIPT}. A starter that
 * defines it gets the browser opened in the sandbox and named in the environment (`browser` finds
 * it, {@link sessionBrowser} by default); one that does not, as the terminal and desktop starters,
 * gets nothing.
 */
export const a11ySession = (
  directory: string,
  browser: () => SessionBrowser | undefined = sessionBrowser,
) =>
  hasA11yCheck(directory).pipe(
    Effect.map((check): A11ySession => ({
      check,
      ...(check ? (browser() ?? { env: {}, readable: [] }) : { env: {}, readable: [] }),
    })),
  )

/** The last lines of the check's output, on one line, for a message about why it did not pass. */
export const outputTail = (text: string | undefined) => {
  const lines = (text ?? "").trim().split("\n").slice(-3)
  return text === undefined || text.trim() === "" ? "it left no output" : lines.join(" | ")
}
