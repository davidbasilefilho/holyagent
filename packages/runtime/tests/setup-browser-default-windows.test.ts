import { expect, test } from "bun:test"
import { Buffer } from "node:buffer"

import { Effect, Fiber, Layer, Option, Schema } from "effect"
import { TestClock } from "effect/testing"

import { windowsDefaultExecutables } from "../../core/src/setup/browser-default-windows.ts"
import type { Env } from "../../core/src/setup/environment.ts"
import { Shell, type ShellResult } from "../../core/src/setup/shell.ts"

const PROJECT = "C:\\Users\\Fixture\\project"
const OS_ROOT = "C:\\Windows"
const POWERSHELL = `${OS_ROOT}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`
const HELIUM = "C:\\Users\\Dália\\AppData\\Local\\imput\\Helium\\Application\\chrome.exe"
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
const FIREFOX = "C:\\Program Files\\Mozilla Firefox\\firefox.exe"

const response = (stdout: string, exitCode = 0): ShellResult => ({ stdout, exitCode, stderr: "" })

const fixture = (result: ShellResult) => {
  const started: Array<{
    command: string
    args: ReadonlyArray<string>
    cwd: string
    stdin?: "closed"
  }> = []
  const layer = Layer.succeed(
    Shell,
    Shell.of({
      which: () => Effect.succeed(Option.none()),
      run: (command, args, { cwd, stdin }) =>
        Effect.sync(() => {
          started.push({ command, args, cwd, ...(stdin === undefined ? {} : { stdin }) })
          return result
        }),
    }),
  )
  return {
    started,
    read: (env: Env = { SYSTEMROOT: OS_ROOT }) =>
      Effect.runPromise(windowsDefaultExecutables(env, PROJECT).pipe(Effect.provide(layer))),
  }
}

test("queries both Windows defaults in one read-only OS process and preserves branded chrome.exe", async () => {
  const probe = fixture(response(JSON.stringify({ http: HELIUM, https: HELIUM }) + "\r\n"))
  expect(await probe.read()).toEqual({ http: HELIUM, https: HELIUM })
  expect(probe.started).toHaveLength(1)
  const [call] = probe.started
  expect(call).toMatchObject({ command: POWERSHELL, cwd: OS_ROOT, stdin: "closed" })
  expect(call?.args.slice(0, 4)).toEqual([
    "-NoLogo",
    "-NoProfile",
    "-NonInteractive",
    "-EncodedCommand",
  ])
  const script = Buffer.from(call?.args[4] ?? "", "base64").toString("utf16le")
  expect(script).toContain('EntryPoint = "AssocQueryStringW"')
  expect(script).toContain("IsProtocol | NoFixups | NotTruncate")
  expect(script).toContain("DllImportSearchPath.System32")
  expect(script).toContain("ExecutableFor('http')")
  expect(script).toContain("ExecutableFor('https')")
  expect(script).not.toMatch(/UserChoice|Start-Process|Invoke-Expression|ExecutionPolicy/)
  expect(script).not.toContain(HELIUM)
})

test("keeps protocol-specific identities distinct, including non-Chromium handlers", async () => {
  const probe = fixture(response(JSON.stringify({ http: HELIUM, https: EDGE })))
  expect(await probe.read({ windir: OS_ROOT })).toEqual({ http: HELIUM, https: EDGE })
  expect(await fixture(response(JSON.stringify({ http: FIREFOX, https: FIREFOX }))).read()).toEqual(
    { http: FIREFOX, https: FIREFOX },
  )
})

test("missing, malformed, unrelated and nonlocal associations provide no candidate", async () => {
  const cases = [
    response(""),
    response("not JSON"),
    response(JSON.stringify({ http: HELIUM })),
    response(JSON.stringify({ http: HELIUM, https: null })),
    response(JSON.stringify({ http: HELIUM, https: "HeliumHTML" })),
    response(JSON.stringify({ http: HELIUM, https: '"' + EDGE + '" "%1"' })),
    response(JSON.stringify({ http: "\\\\server\\share\\chrome.exe", https: HELIUM })),
    response(JSON.stringify({ http: HELIUM + "\n", https: HELIUM })),
    response(JSON.stringify({ http: HELIUM, https: EDGE, unexpected: 1 })),
    response(JSON.stringify({ http: HELIUM, https: EDGE }), 127),
    response(" ".repeat(65_537) + JSON.stringify({ http: HELIUM, https: EDGE })),
  ]
  for (const result of cases) {
    const probe = fixture(result)
    expect(await probe.read()).toBeUndefined()
    expect(probe.started.map(({ command }) => command)).toEqual([POWERSHELL])
  }
})

test("never searches PATH for PowerShell when the Windows root is absent or unsafe", async () => {
  const probe = fixture(response(JSON.stringify({ http: HELIUM, https: EDGE })))
  expect(await probe.read({ PATH: PROJECT })).toBeUndefined()
  expect(await probe.read({ SystemRoot: "\\\\server\\Windows" })).toBeUndefined()
  expect(await probe.read({ SystemRoot: "C:\\Windows\\..\\repo" })).toBeUndefined()
  expect(probe.started).toEqual([])
})

test("a stalled Windows probe is interrupted and leaves the choice unresolved", async () => {
  let interrupted = false
  const stalled = Layer.succeed(
    Shell,
    Shell.of({
      which: () => Effect.succeed(Option.none()),
      run: () =>
        Effect.never.pipe(Effect.onInterrupt(() => Effect.sync(() => void (interrupted = true)))),
    }),
  )
  const found = await Effect.runPromise(
    Effect.gen(function* () {
      const fiber = yield* windowsDefaultExecutables({ SystemRoot: OS_ROOT }, PROJECT).pipe(
        Effect.provide(stalled),
        Effect.forkChild,
      )
      yield* TestClock.adjust("20 seconds")
      return yield* Fiber.join(fiber)
    }).pipe(Effect.provide(TestClock.layer())),
  )
  expect(found).toBeUndefined()
  expect(interrupted).toBe(true)
})

test.skipIf(process.platform !== "win32")(
  "the system PowerShell probe compiles and returns native association data without changing defaults",
  async () => {
    const results: Array<ShellResult> = []
    await Effect.runPromise(
      Effect.gen(function* () {
        const native = yield* Shell
        const observe = Layer.succeed(
          Shell,
          Shell.of({
            ...native,
            run: (command, args, options) =>
              native
                .run(command, args, options)
                .pipe(Effect.tap((result) => Effect.sync(() => void results.push(result)))),
          }),
        )
        yield* windowsDefaultExecutables(process.env, process.cwd()).pipe(Effect.provide(observe))
      }).pipe(Effect.provide(Shell.live(process.env))),
    )
    expect(results).toHaveLength(1)
    expect(results[0]?.exitCode).toBe(0)
    // The runner need not have a usable browser. Do not log or assert its personal paths.
    const reply = Schema.fromJsonString(
      Schema.Struct({ http: Schema.NullOr(Schema.String), https: Schema.NullOr(Schema.String) }),
    )
    expect(
      await Effect.runPromise(
        Schema.decodeUnknownEffect(reply)(results[0]?.stdout, { onExcessProperty: "error" }).pipe(
          Effect.as(true),
          Effect.orElseSucceed(() => false),
        ),
      ),
    ).toBe(true)
  },
  27_000,
)
