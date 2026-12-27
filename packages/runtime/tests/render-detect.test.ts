import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test"
import { chmod, mkdir, mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { decode } from "@toon-format/toon"
import { Effect, Layer, Option } from "effect"

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { detectRender } from "../src/render/detect.ts"
import { Shell, type ShellResult } from "../src/setup/shell.ts"

setDefaultTimeout(process.platform === "win32" ? 60_000 : 30_000)
afterAll(() => setDefaultTimeout(30_000))

let folder: string
beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "holyagent-render-")))
})
afterEach(() => rm(folder, { recursive: true, force: true, maxRetries: 5 }))

/** A file where a browser's executable belongs; the stub shell decides whether it starts. */
const install = async (...parts: Array<string>) => {
  const path = join(folder, ...parts)
  await mkdir(dirname(path), { recursive: true })
  await Bun.write(path, "")
  return path
}

const PAGE = "<html><head></head><body></body></html>\n"
const works = (): ShellResult => ({ exitCode: 0, stdout: PAGE, stderr: "" })

/**
 * A shell where each executable ends as `outcomes` says (a result, or an effect that never
 * finishes) and the names in `onPath` are found.
 */
const shell = (
  outcomes: Readonly<Record<string, ShellResult | "hangs">>,
  onPath: Readonly<Record<string, string>> = {},
  ran: Array<string> = [],
) =>
  Layer.succeed(
    Shell,
    Shell.of({
      which: (name) => Effect.succeed(Option.fromNullishOr(onPath[name])),
      run: (command) => {
        ran.push(command)
        const outcome = outcomes[command]
        return outcome === "hangs"
          ? Effect.never
          : Effect.succeed(
              outcome ?? { exitCode: 127, stdout: "", stderr: `cannot start ${command}` },
            )
      },
    }),
  )

const detect = (
  env: Record<string, string>,
  layer: Layer.Layer<Shell>,
  extra: { timeoutSeconds?: number } = {},
) =>
  Effect.runPromise(
    detectRender({ env: { HOME: folder, ...env }, cwd: folder, platform: "linux", ...extra }).pipe(
      Effect.provide(layer),
    ),
  )

describe("detectRender", () => {
  test("finds Playwright's own Chromium where the environment says its browsers are", async () => {
    const shellExe = await install(
      "pw",
      "chromium_headless_shell-1243",
      "chrome-headless-shell-linux64",
      "chrome-headless-shell",
    )

    const found = await detect(
      { PLAYWRIGHT_BROWSERS_PATH: join(folder, "pw") },
      shell({ [shellExe]: works() }),
    )

    expect(found.launch).toMatchObject({
      executablePath: shellExe,
      source: "PLAYWRIGHT_BROWSERS_PATH",
    })
    expect(found.launch?.note).toContain("chromium.launch()")
    expect(found.attempts).toEqual([
      { source: "PLAYWRIGHT_BROWSERS_PATH", target: shellExe, ok: true },
    ])
  })

  test("a browser that aborts is reported and the next one is tried", async () => {
    const google = await install("usr", "bin", "google-chrome")
    const chromium = await install("pw", "chromium-1243", "chrome-linux64", "chrome")

    const found = await detect(
      { CHROME_BIN: google, PLAYWRIGHT_BROWSERS_PATH: join(folder, "pw") },
      shell({
        [google]: { exitCode: 134, stdout: "", stderr: "[1:1:FATAL] Check failed: sandbox\n" },
        [chromium]: works(),
      }),
    )

    expect(found.launch?.executablePath).toBe(chromium)
    expect(found.attempts).toEqual([
      {
        source: "$CHROME_BIN",
        target: google,
        ok: false,
        reason: "ended by SIGABRT: [1:1:FATAL] Check failed: sandbox",
      },
      { source: "PLAYWRIGHT_BROWSERS_PATH", target: chromium, ok: true },
    ])
  })

  test("the newest revision is tried first, and the headless shell before the full Chromium", async () => {
    const ran: Array<string> = []
    const old = await install(
      "pw",
      "chromium_headless_shell-1100",
      "chrome-linux",
      "headless_shell",
    )
    const fresh = await install(
      "pw",
      "chromium_headless_shell-1243",
      "chrome-headless-shell-linux64",
      "chrome-headless-shell",
    )
    const full = await install("pw", "chromium-1243", "chrome-linux64", "chrome")

    await detect(
      { PLAYWRIGHT_BROWSERS_PATH: join(folder, "pw") },
      shell(
        { [old]: works(), [fresh]: { exitCode: 1, stdout: "", stderr: "" }, [full]: works() },
        {},
        ran,
      ),
    )

    expect(ran).toEqual([fresh, old])
  })

  test("with no working browser it keeps every attempt and its reason", async () => {
    const broken = await install("opt", "chrome")
    const hangs = await install("opt", "hangs")

    const found = await detect(
      { CHROME_BIN: broken, CHROME_PATH: hangs },
      shell({ [broken]: { exitCode: 0, stdout: "", stderr: "" }, [hangs]: "hangs" }, {}),
      { timeoutSeconds: 0.05 },
    )

    expect(found.launch).toBeUndefined()
    expect(found.attempts.map(({ source, reason }) => [source, reason])).toEqual([
      ["$CHROME_BIN", "started but printed no page"],
      ["$CHROME_PATH", "did not finish in 0.05 seconds"],
      ["Playwright's default browser cache", "no Chromium or headless shell installed there"],
      ["system browsers", "none on PATH or at the usual places"],
    ])
  })
})

describe("render detect", () => {
  test.skipIf(process.platform === "win32")(
    "prints the launch that works and the attempt before it that did not",
    async () => {
      // SIGTERM leaves no core dump, so the desktop of whoever runs this reports no crash.
      const killed = await install("killed")
      await Bun.write(killed, "#!/bin/sh\necho 'FATAL: no sandbox' >&2\nkill -TERM $$\n")
      await chmod(killed, 0o755)
      const good = await install("good")
      await Bun.write(good, `#!/bin/sh\necho '${PAGE.trim()}'\n`)
      await chmod(good, 0o755)

      const result = await Effect.runPromise(
        run(
          ["render", "detect"],
          {
            cwd: folder,
            env: {
              HOME: folder,
              PATH: "/usr/bin:/bin",
              CHROME_BIN: killed,
              PUPPETEER_EXECUTABLE_PATH: good,
            },
            stdin: Effect.fail(new StdinMissing({ reason: "no stdin in this test" })),
          },
          "agent",
        ),
      )

      expect(result.code).toBe(0)
      const output = decode(result.stdout) as Record<string, unknown>
      expect(output["launch"]).toMatchObject({
        executablePath: good,
        source: "$PUPPETEER_EXECUTABLE_PATH",
      })
      expect(output["attempts"]).toEqual([
        {
          source: "$CHROME_BIN",
          target: killed,
          ok: false,
          reason: expect.stringContaining("ended by SIGTERM"),
        },
        { source: "$PUPPETEER_EXECUTABLE_PATH", target: good, ok: true },
      ])
    },
  )
})
