import { expect, test } from "bun:test"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import type { Env } from "@holyagent/core/setup/environment.ts"
import { asStep, installCtx7 } from "@holyagent/core/setup/steps.ts"
import { Effect, Option } from "effect"

import {
  Context7ProbeTransport,
  installCtx7Anonymously,
  verifyCtx7Anonymous,
} from "../../core/src/setup/ctx7-anonymous.ts"
import { Shell } from "../src/setup/shell.ts"
import { scratch } from "./setup-fixture.ts"

const expected = "/reactjs/react.dev"
const fixture = (
  options: {
    readonly missing?: boolean
    readonly blocked?: boolean
    /** The public service answers the library lookup with its monthly quota message. */
    readonly quota?: boolean
    readonly response?: unknown
  } = {},
) => {
  let installed = options.missing !== true
  const installs: Array<ReadonlyArray<string>> = []
  const requests: Array<{ readonly args: ReadonlyArray<string>; readonly env: Env }> = []
  const env = {
    HOME: join(tmpdir(), "synthetic-ctx7-user-home"),
    BUN_INSTALL: join(tmpdir(), "synthetic-bun-install"),
    CONTEXT7_API_KEY: "synthetic-key",
    CONTEXT7_BASE_URL: "https://unexpected.invalid/",
    NODE_OPTIONS: "--require=unexpected",
    HTTPS_PROXY: "http://synthetic:password@example.invalid/",
  }
  const shell = Shell.of({
    which: (name) =>
      Effect.succeed(name === "ctx7" && installed ? Option.some("fixture-ctx7") : Option.none()),
    run: () => Effect.die("standard setup must not install with the inherited Shell environment"),
  })
  const probe = Context7ProbeTransport.of({
    run: ({ args, env: isolated }) =>
      Effect.sync(() => {
        if (args.includes("add")) {
          expect(isolated.HOME).not.toBe(env.HOME)
          expect(isolated.BUN_INSTALL).toBe(join(env.HOME, ".holyagent", "tools", "ctx7"))
          expect(isolated.BUN_INSTALL).not.toBe(env.BUN_INSTALL)
          expect(isolated).not.toHaveProperty("CONTEXT7_API_KEY")
          expect(isolated).not.toHaveProperty("HTTPS_PROXY")
          installs.push(args)
          installed = true
          return { exitCode: 0, stdout: "", stderr: "" }
        }
        requests.push({ args, env: isolated })
        const response =
          args[0] === "--version"
            ? "0.13.1"
            : args[0] === "library"
              ? JSON.stringify([{ id: expected, title: "React" }])
              : JSON.stringify(
                  options.response ?? {
                    codeSnippets: [{ codeList: [{ code: "useState(0)" }] }],
                    infoSnippets: [],
                  },
                )
        if (args[0] === "library" && options.quota === true)
          return {
            exitCode: 1,
            stdout: "",
            stderr:
              "\u2716 Monthly quota exceeded. Create a free API key at https://context7.com/dashboard for more requests.",
          }
        return args[0] === "docs" && options.blocked === true
          ? { exitCode: 1, stdout: "", stderr: "401 Unauthorized synthetic-private-reply" }
          : { exitCode: 0, stdout: response, stderr: "" }
      }),
  })
  const check = (preview = false) =>
    Effect.runPromise(
      asStep("ctx7", installCtx7(env, preview, true)).pipe(
        Effect.provideService(Shell, shell),
        Effect.provideService(Context7ProbeTransport, probe),
      ),
    )
  return { check, installs, requests }
}

test.each([false, true])(
  "ctx7 is installed if missing (%s) and verified without credentials",
  async (missing) => {
    const { check, installs, requests } = fixture({ missing })
    expect((await check()).join("\n")).toContain(
      "ctx7 0.13.1: anonymous public documentation verified",
    )
    expect(installs).toHaveLength(missing ? 1 : 0)
    if (missing) expect(installs[0]).toContain("--ignore-scripts")
    expect(requests.map(({ args }) => args[0])).toEqual(["--version", "library", "docs"])
    expect(requests[2]?.args[1]).toBe(expected)
    for (const { env } of requests) {
      expect(env.HOME).not.toBe(join(tmpdir(), "synthetic-ctx7-user-home"))
      expect(env.XDG_CONFIG_HOME).toBe(env.HOME)
      for (const name of ["CONTEXT7_API_KEY", "CONTEXT7_BASE_URL", "NODE_OPTIONS", "HTTPS_PROXY"])
        expect(env).not.toHaveProperty(name)
    }
  },
)

test("an unauthenticated service failure blocks readiness without exposing the response", async () => {
  const { check, installs } = fixture({ blocked: true })
  const result = (await check()).join("\n")
  expect(result).toContain("! ctx7: anonymous ctx7 documentation query failed")
  expect(result).toContain("anonymous access was refused by the public service")
  expect(result).not.toMatch(/synthetic-private-reply|login|verified/)
  expect(installs).toEqual([])
})

test("a quota-exceeded answer is reported as a quota, not as an unresponsive endpoint", async () => {
  const { check, installs } = fixture({ quota: true })
  const result = (await check()).join("\n")
  expect(result).toContain(
    "! ctx7: anonymous ctx7 library lookup failed: the public usage quota was exceeded",
  )
  expect(result).not.toContain("did not respond successfully")
  // The service's advice to create a key is not repeated: setup never asks for credentials.
  expect(result).not.toMatch(/api key|dashboard/i)
  expect(installs).toEqual([])
})

test.each([
  { codeSnippets: [{ codeList: [], title: "useState" }], infoSnippets: [] },
  { error: "refused", codeSnippets: [{ codeList: [{ code: "useState" }] }], infoSnippets: [] },
])("an error or a title-only hit never verifies documentation", async (response) => {
  const { check } = fixture({ response })
  expect((await check()).join("\n")).toContain(
    "! ctx7: anonymous ctx7 query returned no matching documentation",
  )
})

test("preview neither installs nor makes anonymous requests", async () => {
  const { check, installs, requests } = fixture({ missing: true })
  expect(await check(true)).toContain(
    "+ ctx7: would install in HolyAgent's tool directory and check anonymous documentation",
  )
  expect(installs).toEqual([])
  expect(requests).toEqual([])
})

test("a partially present managed graph is not reopened or cleaned as if setup owns it", async () => {
  const { directory, remove } = await scratch("holyagent-ctx7-managed-")
  try {
    const global = join(directory, ".holyagent", "tools", "ctx7", "install", "global")
    const config = join(global, ".npmrc")
    const original = "registry=https://synthetic.invalid/\n"
    await mkdir(global, { recursive: true })
    await writeFile(config, original)
    await expect(
      Effect.runPromise(
        installCtx7Anonymously({ HOME: directory }, "must-not-enter-a-package-graph"),
      ),
    ).rejects.toThrow("could not create a fresh user-owned ctx7 install directory")
    expect(await readFile(config, "utf8")).toBe(original)
  } finally {
    await remove()
  }
})

test("a PATH candidate in a different checkout is refused before execution", async () => {
  const { directory, remove } = await scratch("holyagent-ctx7-foreign-")
  try {
    const foreign = join(directory, "foreign")
    const cwd = join(directory, "current")
    const executable = join(foreign, process.platform === "win32" ? "ctx7.cmd" : "ctx7")
    await mkdir(join(foreign, ".git"), { recursive: true })
    await mkdir(cwd)
    await writeFile(join(foreign, ".git", "HEAD"), "ref: refs/heads/fixture\n")
    await writeFile(executable, "fixture must not execute")
    await expect(
      Effect.runPromise(
        verifyCtx7Anonymous({ HOME: directory }, executable, cwd).pipe(
          Effect.provideService(Shell, {
            which: () => Effect.die("should not resolve Node for a refused launcher"),
            run: () => Effect.die("should not execute a refused launcher"),
          }),
        ),
      ),
    ).rejects.toThrow("ctx7 resolves inside the checkout")
  } finally {
    await remove()
  }
})
