import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test"
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  stat,
  symlink,
  truncate,
  utimes,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { compile, writeSource } from "../../../../scripts/aot.ts"
import { makeReady } from "../src/aot-fetch.ts"
import { approval, type Builds, LAUNCHED, NO_BUILDS, programFile, SYSTEM } from "../src/aot.ts"
import { ROOT_PLUGIN_DIRECTORY } from "../src/files.ts"
import { aotScripts } from "../src/generate.ts"
import { freshPlugin } from "./built.ts"

// Compiles the whole program once, which takes seconds on a fast machine.
setDefaultTimeout(120_000)

const JAVASCRIPT = "javascript\n"
const NO_BUILD = { url: "", sha256: "", size: 0 }
// Port 1 refuses, as a machine with no network does.
const UNREACHABLE = "http://127.0.0.1:1/build"

let root = ""
let project = ""
let builds: Builds = NO_BUILDS
let packed = new Uint8Array()
let server: Bun.Server<undefined> | undefined
/** What a download waits for, so a test can show that nothing else does. */
let gate: Promise<unknown> = Promise.resolve()

/**
 * A copy of the plugin whose scripts accept `accepted`; a `marked` one has JavaScript that only
 * says so.
 */
const plugin = async (name: string, accepted: Builds, marked = true) => {
  const folder = join(root, name)
  await cp(join(await freshPlugin(), "scripts"), join(folder, "scripts"), { recursive: true })
  for (const { path, content } of await aotScripts(accepted))
    await Bun.write(join(folder, path.slice(ROOT_PLUGIN_DIRECTORY.length + 1)), content)
  if (marked)
    for (const script of LAUNCHED)
      await writeFile(join(folder, "scripts", `${script}.bundle.js`), 'console.log("javascript")')
  return folder
}

/** Runs a script of the plugin as the hooks do, with `data` as the plugin's data folder. */
const run = async (
  folder: string,
  data: string,
  [script = "", ...args]: ReadonlyArray<string>,
  input = "",
  env: Readonly<Record<string, string>> = {},
) => {
  const scripts = join(folder, "scripts")
  const done =
    await $`${process.execPath} --no-env-file --config=${join(scripts, "empty-bunfig.toml")} ${join(scripts, `${script}.js`)} ${args} < ${Buffer.from(input)}`
      .cwd(project)
      .env({
        ...process.env,
        CLAUDE_PLUGIN_DATA: data,
        CLAUDE_PLUGIN_ROOT: folder,
        HOLYAGENT_TELEMETRY: "off",
        // The shell that runs the tests may set either, and both turn the build off.
        BUN_OPTIONS: "",
        HOLYAGENT_AOT: "",
        ...env,
      })
      .quiet()
      .nothrow()
  return { stdout: done.stdout.toString(), stderr: done.stderr.toString(), code: done.exitCode }
}

const newData = () => mkdtemp(join(root, "data-"))

/** A data folder in which the build is ready. */
const readyData = async () => {
  const data = await newData()
  await Effect.runPromise(makeReady(join(data, "aot"), builds))
  return data
}

const failure = (folder: string, accepted: Builds) =>
  Effect.runPromise(Effect.flip(makeReady(folder, accepted)))

const served = (path: string) => `http://127.0.0.1:${server?.port}/${path}`

beforeAll(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "holyagent-aot-")))
  project = join(root, "project")
  await mkdir(project)
  // Neither may reach a run, from the build no more than from JavaScript.
  await writeFile(join(project, ".env"), "HOLYAGENT_HOST=nonsense\n")
  await writeFile(join(project, "bunfig.toml"), 'preload = ["./preload.js"]\n')
  await writeFile(join(project, "preload.js"), 'console.log("preloaded")')
  await writeFile(join(project, "quiet.js"), "")
  const folder = join(root, "build")
  await Effect.runPromise(writeSource(folder))
  const made = await Effect.runPromise(compile(folder))
  packed = await Bun.file(join(folder, `${SYSTEM}.aot.gz`)).bytes()
  server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: async ({ url }) => {
      await gate
      return url.endsWith("/build") ? new Response(packed) : new Response(null, { status: 404 })
    },
  })
  const build = made.systems[SYSTEM]
  if (build === undefined) throw new Error("no build for this system")
  builds = { ...made, systems: { [SYSTEM]: { ...build, url: served("build") } } }
})

afterAll(async () => {
  await server?.stop(true)
  await rm(root, { recursive: true, force: true })
})

describe("the ahead-of-time build", () => {
  test("answers every command and hook as the JavaScript does", async () => {
    // The build is ready in one data folder and out of reach for the other.
    const build = { ...(builds.systems[SYSTEM] ?? NO_BUILD), url: UNREACHABLE }
    const folder = await plugin("same", { ...builds, systems: { [SYSTEM]: build } }, false)
    const ready = await readyData()
    const without = await newData()
    const payload = (event: string, more: object = {}) =>
      JSON.stringify({
        hook_event_name: event,
        session_id: "aot",
        agent_type: "holyagent",
        ...more,
      })
    const runs: ReadonlyArray<readonly [ReadonlyArray<string>, string]> = [
      [["holyagent", "help"], ""],
      [["holyagent", "--version"], ""],
      [["holyagent", "state", "mode"], ""],
      [["holyagent", "doctor", "--no-such-flag"], ""],
      [["holyagent-cli", "help"], ""],
      [["holyagent-cli", "status"], ""],
      [["holyagent-cli", "no-such-command"], ""],
      [["holyagent-cli", "lease", "run", "--", process.execPath, "-e", "process.exit(7)"], ""],
      [["hook", "hook", "session-start"], payload("SessionStart", { source: "startup" })],
      [["hook", "hook", "stop-reminder"], payload("Stop")],
      [["hook", "hook", "stop-reminder"], "not json"],
      [["root-rules", "hook", "root-rules"], payload("UserPromptSubmit", { prompt: "hi" })],
      [
        ["workflow-hook", "hook", "workflow"],
        payload("PreToolUse", { tool_name: "Workflow", tool_input: { script: "x" } }),
      ],
      [["workflow-hook", "hook", "workflow"], "not json"],
    ]
    for (const [args, input] of runs) {
      // The rules reach a session once, by a marker in the temporary folder.
      const answer = async (data: string) => {
        const temporary = await mkdtemp(join(root, "tmp-"))
        const before = process.env["TMPDIR"]
        process.env["TMPDIR"] = temporary
        const result = await run(folder, data, args, input)
        if (before === undefined) delete process.env["TMPDIR"]
        else process.env["TMPDIR"] = before
        return result
      }
      const javascript = await answer(without)
      expect({ args, ...(await answer(ready)) }).toEqual({ args, ...javascript })
    }
  })

  test("runs only when it is ready, whole and made by this Bun for this system", async () => {
    const mine = await plugin("mine", builds)
    const otherBun = await plugin("other-bun", { ...builds, bun: "0".repeat(40) })
    const otherSystem = await plugin("other-system", {
      ...builds,
      systems: { "plan9-mips": builds.systems[SYSTEM] ?? NO_BUILD },
    })
    const ready = await readyData()
    const answer = async (folder: string, data: string) =>
      (await run(folder, data, ["holyagent", "--version"])).stdout
    expect(await answer(mine, ready)).toMatch(/^\d+\.\d+\.\d+\n$/)
    expect(await answer(otherBun, ready)).toBe(JAVASCRIPT)
    expect(await answer(otherSystem, ready)).toBe(JAVASCRIPT)
    expect(await answer(mine, await newData())).toBe(JAVASCRIPT)

    const cut = await readyData()
    await truncate(programFile(join(cut, "aot"), builds), 4096)
    expect(await answer(mine, cut)).toBe(JAVASCRIPT)

    // As many bytes as before, so only the time tells.
    const program = programFile(join(ready, "aot"), builds)
    await writeFile(program, new Uint8Array(builds.systems[SYSTEM]?.size ?? 0))
    expect(await answer(mine, ready)).toBe(JAVASCRIPT)
    // The next session finds the damage and downloads the program again.
    await Effect.runPromise(makeReady(join(ready, "aot"), builds))
    expect(await answer(mine, ready)).not.toBe(JAVASCRIPT)
  })

  test("the setup and telemetry commands stay on JavaScript, and everything with the build turned off", async () => {
    const folder = await plugin("commands", builds)
    const ready = await readyData()
    for (const command of ["setup", "telemetry"])
      expect((await run(folder, ready, ["holyagent", command])).stdout).toBe(JAVASCRIPT)
    const off = await run(folder, ready, ["holyagent", "--version"], "", { HOLYAGENT_AOT: " OFF " })
    expect(off.stdout).toBe(JAVASCRIPT)
  })

  test("runs the JavaScript when BUN_OPTIONS holds flags, some of which the build refuses", async () => {
    const folder = await plugin("options", builds)
    const answer = await run(folder, await readyData(), ["holyagent", "--version"], "", {
      BUN_OPTIONS: "--preload ./quiet.js",
    })
    expect(answer).toEqual({ stdout: JAVASCRIPT, stderr: "", code: 0 })
  })

  test("damage that keeps the size and the time is gone after the next session start", async () => {
    const reach = async (name: string, accepted: Builds, wanted: (stdout: string) => boolean) => {
      const folder = await plugin(name, accepted)
      const data = await readyData()
      const program = programFile(join(data, "aot"), builds)
      const { mtime } = await stat(program)
      await writeFile(program, new Uint8Array(builds.systems[SYSTEM]?.size ?? 0))
      await utimes(program, mtime, mtime)
      // Nothing a start looks at tells the damage, so this one still runs it.
      expect((await run(folder, data, ["hook", "hook", "session-start"])).code).not.toBe(0)
      const deadline = Date.now() + 20_000
      for (;;) {
        const { stdout } = await run(folder, data, ["holyagent", "--version"])
        if (wanted(stdout)) return
        if (Date.now() > deadline) throw new Error(`still damaged: ${JSON.stringify(stdout)}`)
        await Bun.sleep(100)
      }
    }
    const build = { ...(builds.systems[SYSTEM] ?? NO_BUILD), url: UNREACHABLE }
    await reach("offline", { ...builds, systems: { [SYSTEM]: build } }, (out) => out === JAVASCRIPT)
    await reach("online", builds, (out) => /^\d+\.\d+\.\d+\n$/.test(out))
  })
})

describe("the download", () => {
  test("starts with a session, which does not wait for it", async () => {
    const folder = await plugin("session", builds)
    const data = await newData()
    const held = Promise.withResolvers<void>()
    gate = held.promise
    // The download cannot finish before the hook has answered.
    const answer = await run(folder, data, ["hook", "hook", "session-start"])
    expect(answer).toEqual({ stdout: JAVASCRIPT, stderr: "", code: 0 })
    held.resolve()
    const { stdout } = await (async () => {
      for (;;) {
        const next = await run(folder, data, ["holyagent", "--version"])
        if (next.stdout !== JAVASCRIPT) return next
        await Bun.sleep(100)
      }
    })()
    expect(stdout).toMatch(/^\d+\.\d+\.\d+\n$/)
  })

  test("leaves nothing to run when it fails or does not match its checksum", async () => {
    const build = builds.systems[SYSTEM] ?? NO_BUILD
    const wrong = [
      [{ ...build, sha256: "0".repeat(64) }, "does not match its checksum"],
      [{ ...build, size: build.size - 1 }, "cannot unpack"],
      [{ ...build, url: served("missing") }, "HTTP 404"],
      [{ ...build, url: UNREACHABLE }, "cannot download"],
    ] as const
    for (const [accepted, reason] of wrong) {
      const folder = join(await newData(), "aot")
      const error = await failure(folder, { ...builds, systems: { [SYSTEM]: accepted } })
      expect(error).toMatchObject({ reason: expect.stringContaining(reason) })
      expect(await readdir(folder).catch(() => [])).toEqual([])
    }
  })

  test("two sessions at once leave one whole build that runs", async () => {
    const folder = await plugin("twice", builds)
    const data = await newData()
    const aot = join(data, "aot")
    // On Windows the later one cannot replace a program that runs, and gives up.
    await Promise.allSettled([1, 2].map(() => Effect.runPromise(makeReady(aot, builds))))
    const program = programFile(aot, builds)
    const build = builds.systems[SYSTEM] ?? NO_BUILD
    expect(Bun.CryptoHasher.hash("sha256", await readFile(program), "hex")).toBe(build.sha256)
    expect((await readdir(aot)).filter((name) => name.endsWith(".aot"))).toHaveLength(1)
    expect(await Bun.file(approval(program, build) ?? "").exists()).toBe(true)
    expect((await run(folder, data, ["holyagent", "--version"])).stdout).not.toBe(JAVASCRIPT)
  })

  test("removes only builds of other copies of the plugin that are a week old, and never through a link", async () => {
    const age = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000)
    const recent = "1.4.0-aaaaaaaaaaaa.aot"
    const old = "1.4.0-bbbbbbbbbbbb.aot"
    const foreign = ["notes.txt", "photos.aot", `${old}.txt`]
    const fill = async (folder: string) => {
      await mkdir(folder)
      await writeFile(join(folder, recent), "")
      for (const name of [old, `${old}.42.0a1b2c3d`, ...foreign]) {
        await writeFile(join(folder, name), "")
        await utimes(join(folder, name), age, age)
      }
    }
    const aot = join(await newData(), "aot")
    await fill(aot)
    await Effect.runPromise(makeReady(aot, builds))
    const others = (await readdir(aot)).filter((name) => !name.startsWith(builds.id))
    expect(others.toSorted()).toEqual([recent, ...foreign].toSorted())

    const elsewhere = join(await newData(), "elsewhere")
    await fill(elsewhere)
    const before = await readdir(elsewhere)
    const link = join(await newData(), "aot")
    await symlink(elsewhere, link, "junction")
    expect(await failure(link, builds)).toMatchObject({ reason: expect.stringContaining("link") })
    expect(await readdir(elsewhere)).toEqual(before)
  })
})
