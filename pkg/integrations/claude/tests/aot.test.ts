import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test"
import {
  chmod,
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
  truncate,
  utimes,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { compile, published, writeSource } from "../../../../scripts/aot.ts"
import { approval } from "../src/aot-bun.ts"
import { makeReady } from "../src/aot-fetch.ts"
import { type Build, programUrl, recordUrl, type Site } from "../src/aot-record.ts"
import { nativePaths } from "../src/aot-source.ts"
import { LAUNCHED, NATIVE, nativeApproval, programFile, recordFile, SYSTEM } from "../src/aot.ts"
import { ROOT_PLUGIN_DIRECTORY } from "../src/files.ts"
import { aotScripts } from "../src/generate.ts"
import { freshPlugin } from "./built.ts"

// Compiles both programs once: seconds on a fast machine, over two minutes on a busy macOS runner.
setDefaultTimeout(300_000)

const JAVASCRIPT = "javascript\n"
// Port 1 refuses, as a machine with no network does.
const UNREACHABLE: Site = { records: "http://127.0.0.1:1", releases: "http://127.0.0.1:1" }

let root = ""
let project = ""
let id = ""
let build: Build = { url: "", sha256: "", size: 0 }
let packed = new Uint8Array()
/** The program in Blood, as `build` and `packed` have the one in JavaScript. */
let native: Build = { url: "", sha256: "", size: 0 }
let nativePacked = new Uint8Array()
let server: Bun.Server<undefined> | undefined
/** What the server has, by address. */
const served = new Map<string, string | Uint8Array<ArrayBuffer>>()
/** The site that has the record and the program of this build. */
let site = UNREACHABLE
/** What a download waits for, so a test can show that nothing else does. */
let gate: Promise<unknown> = Promise.resolve()

/** Puts the record and the program of this build on the site, `change` made to the record. */
const connect = (to: Site, program = packed, change: object = {}) => {
  const url = programUrl(to, id, SYSTEM)
  const nativeUrl = programUrl(to, id, NATIVE)
  const systems = { [SYSTEM]: { ...build, url }, [NATIVE]: { ...native, url: nativeUrl } }
  const record = { id, bun: Bun.revision, systems, ...change }
  served.set(recordUrl(to, id), JSON.stringify(record))
  served.set(url, program)
  served.set(nativeUrl, nativePacked)
}

/** A site of its own with this build, or with `program` and `change` in its place. */
const newSite = (program = packed, change: (own: Site) => object = () => ({})): Site => {
  const base = `http://127.0.0.1:${server?.port}/${crypto.randomUUID()}`
  const own = { records: `${base}/records`, releases: `${base}/releases` }
  connect(own, program, change(own))
  return own
}

/** Takes the site away, as for a machine that has lost its network. */
const disconnect = (from: Site) => {
  served.delete(recordUrl(from, id))
  served.delete(programUrl(from, id, SYSTEM))
  served.delete(programUrl(from, id, NATIVE))
}

/**
 * A copy of the plugin that accepts the build `accepted` of a site; a `marked` one has JavaScript
 * that only says so.
 */
const plugin = async (name: string, from: Site, accepted = id, marked = true) => {
  const folder = join(root, name)
  await cp(join(await freshPlugin(), "scripts"), join(folder, "scripts"), { recursive: true })
  for (const { path, content } of await aotScripts(accepted, from))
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
const readyData = async (from = site) => {
  const data = await newData()
  await Effect.runPromise(makeReady(join(data, "aot"), id, from))
  return data
}

const failure = (folder: string, from: Site) =>
  Effect.runPromise(Effect.flip(makeReady(folder, id, from)))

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
      const content = served.get(url)
      return new Response(content, { status: content === undefined ? 404 : 200 })
    },
  })
  nativePacked = await Bun.file(join(folder, `${NATIVE}.aot.gz`)).bytes()
  const [own, blood] = [made.systems[SYSTEM], made.systems[NATIVE]]
  if (own === undefined || blood === undefined) throw new Error("no build for this system")
  id = made.id
  build = own
  native = blood
  site = newSite()
})

afterAll(async () => {
  await server?.stop(true)
  await rm(root, { recursive: true, force: true })
})

describe("the ahead-of-time build", () => {
  test("answers every command and hook as the JavaScript does", async () => {
    // The build is ready in one data folder and out of reach for the other.
    const from = newSite()
    const folder = await plugin("same", from, id, false)
    const ready = await readyData(from)
    const without = await newData()
    disconnect(from)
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
    // The session's own check left the build in use, so the runs above were not all JavaScript.
    const approved = approval(programFile(join(ready, "aot"), id)) ?? ""
    expect(await Bun.file(approved).exists()).toBe(true)
  })

  test("runs only when it is ready, whole and made by this Bun for this system", async () => {
    const mine = await plugin("mine", site)
    const otherSource = await plugin("other-source", site, `${Bun.version}-000000000000`)
    const otherBun = await plugin("other-bun", site, id.replace(Bun.version, "1.4.0"))
    const ready = await readyData()
    const answer = async (folder: string, data: string) =>
      (await run(folder, data, ["holyagent", "--version"])).stdout
    expect(await answer(mine, ready)).toMatch(/^\d+\.\d+\.\d+\n$/)
    expect(await answer(otherSource, ready)).toBe(JAVASCRIPT)
    // Even with a program of that name, approved for this Bun.
    const renamed = programFile(join(ready, "aot"), id.replace(Bun.version, "1.4.0"))
    await cp(programFile(join(ready, "aot"), id), renamed)
    await writeFile(approval(renamed) ?? "", "")
    expect(await answer(otherBun, ready)).toBe(JAVASCRIPT)
    expect(await answer(mine, await newData())).toBe(JAVASCRIPT)

    const cut = await readyData()
    await truncate(programFile(join(cut, "aot"), id), 4096)
    expect(await answer(mine, cut)).toBe(JAVASCRIPT)

    // As many bytes as before, so only the time tells.
    const program = programFile(join(ready, "aot"), id)
    await writeFile(program, new Uint8Array(build.size))
    expect(await answer(mine, ready)).toBe(JAVASCRIPT)
    // The next session finds the damage and downloads the program again.
    await Effect.runPromise(makeReady(join(ready, "aot"), id, site))
    expect(await answer(mine, ready)).not.toBe(JAVASCRIPT)
  })

  test("the setup and telemetry commands stay on JavaScript, and everything with the build turned off", async () => {
    const folder = await plugin("commands", site)
    const ready = await readyData()
    for (const command of ["setup", "telemetry"])
      expect((await run(folder, ready, ["holyagent", command])).stdout).toBe(JAVASCRIPT)
    const off = await run(folder, ready, ["holyagent", "--version"], "", { HOLYAGENT_AOT: " OFF " })
    expect(off.stdout).toBe(JAVASCRIPT)
  })

  test("runs the JavaScript when BUN_OPTIONS holds flags, some of which the build refuses", async () => {
    const folder = await plugin("options", site)
    const answer = await run(folder, await readyData(), ["holyagent", "--version"], "", {
      BUN_OPTIONS: "--preload ./quiet.js",
    })
    expect(answer).toEqual({ stdout: JAVASCRIPT, stderr: "", code: 0 })
  })

  test("damage that keeps the size and the time is gone after the next session start", async () => {
    const reach = async (online: boolean, wanted: (stdout: string) => boolean) => {
      const from = newSite()
      const folder = await plugin(`damaged-${online}`, from)
      const data = await readyData(from)
      if (!online) disconnect(from)
      const program = programFile(join(data, "aot"), id)
      // The time as the approval reads it: `stat` can round it up to the next millisecond.
      const time = new Date(Bun.file(program).lastModified)
      await writeFile(program, new Uint8Array(build.size))
      await utimes(program, time, time)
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
    await reach(false, (out) => out === JAVASCRIPT)
    await reach(true, (out) => /^\d+\.\d+\.\d+\n$/.test(out))
  })
})

describe("the program in Blood", () => {
  test("gives its sources to the name of the build, so a change to one makes a new build", () => {
    expect(nativePaths()).toEqual(
      expect.arrayContaining([
        "workspace.blood",
        // What pins the packages of other repositories.
        "package.lock",
        "apps/holyagent/main.blood",
        "pkg/core/blood/context.blood",
        "pkg/lease/run.blood",
      ]),
    )
  })

  /** Runs a hook as the host does for those of `start-hook.sh`, with a script that names itself. */
  const answers = async (data: string, env: Readonly<Record<string, string>> = {}) => {
    const folder = join(root, "native")
    if (!(await Bun.file(join(folder, "scripts/start-hook.sh")).exists()))
      await plugin("native", site)
    const input = JSON.stringify({
      hook_event_name: "PreToolUse",
      session_id: "native",
      tool_name: "Bash",
      tool_input: { command: "git push" },
    })
    const done =
      await $`sh ${join(folder, "scripts/start-hook.sh")} hook.js push-check < ${Buffer.from(input)}`
        .cwd(project)
        .env({
          PATH: process.env["PATH"] ?? "",
          HOME: project,
          CLAUDE_PLUGIN_DATA: data,
          CLAUDE_PLUGIN_ROOT: folder,
          HOLYAGENT_TELEMETRY: "off",
          ...env,
        })
        .quiet()
        .nothrow()
    expect(done.stderr.toString()).toBe("")
    expect(done.exitCode).toBe(0)
    return done.stdout.toString() === JAVASCRIPT ? "JavaScript" : "Blood"
  }

  test("answers a hook once it is ready, and the JavaScript does until then or when it is turned off", async () => {
    const data = await readyData()
    expect(await answers(data)).toBe("Blood")
    expect(await answers(await newData())).toBe("JavaScript")
    expect(await answers("")).toBe("JavaScript")
    expect(await answers(data, { HOLYAGENT_AOT: "Off" })).toBe("JavaScript")
  })

  test("is ready also when no program in JavaScript is, and taken back when it is damaged", async () => {
    const from = newSite(packed, () => ({ bun: "0".repeat(40) }))
    const data = await newData()
    const aot = join(data, "aot")
    expect(await failure(aot, from)).toMatchObject({ reason: expect.stringContaining("no build") })
    expect(await answers(data)).toBe("Blood")
    const program = programFile(aot, id, NATIVE)
    await truncate(program, native.size - 1)
    disconnect(from)
    await failure(aot, from)
    expect(await Bun.file(nativeApproval(program)).exists()).toBe(false)
    expect(await answers(data)).toBe("JavaScript")
  })

  test("answers in the shell of a session, and leaves the rest to the JavaScript", async () => {
    const folder = await plugin("claude/plugins/cache/market.one/holyagent/1", site)
    const plain = await plugin("claude/plugins/cache/market/holyagent/1", site)
    await Effect.runPromise(
      makeReady(join(root, "claude/plugins/data/holyagent-market/aot"), id, site),
    )
    const says = async (words: ReadonlyArray<string>, from = plain, env = {}) => {
      const done = await $`sh ${join(from, "scripts/holyagent-cli")} ${words}`
        .cwd(project)
        .env({
          PATH: process.env["PATH"] ?? "",
          HOME: project,
          TMPDIR: project,
          HOLYAGENT_TELEMETRY: "off",
          // Keeps the ready build in JavaScript out, so the script that names itself answers.
          BUN_OPTIONS: "--smol --smol",
          ...env,
        })
        .quiet()
      return done.stdout.toString()
    }
    expect(await says(["lease", "status"])).toStartWith("running: []\n")
    expect(await says(["lease", "run", "--", "echo", "a  b"])).toBe("a  b\n")
    expect(await says(["lease", "help"])).toBe(JAVASCRIPT)
    expect(await says(["note", "list"])).toBe("notes: []\n")
    expect(await says(["status", "--help"])).toBe(JAVASCRIPT)
    expect(await says(["plan"])).toBe(JAVASCRIPT)
    expect(await says(["lease", "status"], plain, { HOLYAGENT_AOT: "off" })).toBe(JAVASCRIPT)
    expect(await says(["lease", "status"], folder)).toBe(JAVASCRIPT)
  })
})

describe("the download", () => {
  test("starts with a session, which does not wait for it", async () => {
    const folder = await plugin("session", site)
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

  test("leaves nothing to run when the record is refused or the program is not the recorded one", async () => {
    const own = (change: Partial<Build>) => (from: Site) => ({
      systems: { [SYSTEM]: { ...build, url: programUrl(from, id, SYSTEM), ...change } },
    })
    /** A site whose record is the text. */
    const says = (text: string) => {
      const from = newSite()
      served.set(recordUrl(from, id), text)
      return from
    }
    const elsewhere = programUrl(site, id, SYSTEM)
    const missing = newSite()
    served.delete(programUrl(missing, id, SYSTEM))
    const wrong: ReadonlyArray<readonly [Site, string]> = [
      [UNREACHABLE, "cannot download"],
      [{ ...site, records: `${site.records}/none` }, "HTTP 404"],
      [says("not json"), "the record is not one"],
      [says(" ".repeat(65 * 1024)), "larger than it can be"],
      [newSite(packed, () => ({ extra: 1 })), "the record is not one"],
      [newSite(packed, own({ size: -1 })), "the record is not one"],
      [newSite(packed, () => ({ id: `${Bun.version}-000000000000` })), "the record is for"],
      [newSite(packed, own({ url: elsewhere })), "outside the release"],
      [newSite(packed, () => ({ bun: "0".repeat(40) })), "no build for this Bun and system"],
      [newSite(packed, () => ({ systems: {} })), "no build for this Bun and system"],
      [missing, "HTTP 404"],
      [newSite(packed, own({ sha256: "0".repeat(64) })), "does not match its checksum"],
      [newSite(packed, own({ size: build.size - 1 })), "cannot unpack"],
      [newSite(packed.slice(0, 4096)), "cannot unpack"],
    ]
    for (const [from, reason] of wrong) {
      const folder = join(await newData(), "aot")
      expect(await failure(folder, from)).toMatchObject({ reason: expect.stringContaining(reason) })
      const kept = await readdir(folder).catch(() => [])
      const javascript = kept.filter((name) => !name.endsWith(".json") && !name.includes(NATIVE))
      expect(javascript).toEqual([])
    }
  })

  test("needs no network for a good build, and downloads again when its program or record is damaged", async () => {
    const from = newSite()
    const aot = join(await readyData(from), "aot")
    const program = programFile(aot, id)
    const approved = approval(program) ?? ""
    disconnect(from)
    await Effect.runPromise(makeReady(aot, id, from))
    expect(await Bun.file(approved).exists()).toBe(true)

    const record = recordFile(aot, id)
    const damaged = (await readFile(record, "utf8")).replace(build.sha256, "0".repeat(64))
    for (const text of ["{", damaged]) {
      await writeFile(record, text)
      expect(await failure(aot, from)).toMatchObject({ reason: expect.stringContaining("404") })
      expect(await Bun.file(approval(program) ?? "").exists()).toBe(false)
      connect(from)
      await Effect.runPromise(makeReady(aot, id, from))
      expect(await Bun.file(approval(program) ?? "").exists()).toBe(true)
      disconnect(from)
    }
  })

  test("a build counts as published only when its record and every program can be used", async () => {
    const isPublished = (from: Site) => Effect.runPromise(published(id, from))
    const halfway = newSite()
    served.delete(programUrl(halfway, id, SYSTEM))
    expect(await isPublished(site)).toBe(true)
    expect(await isPublished(halfway)).toBe(false)
    expect(await isPublished(newSite(packed.slice(0, 4096)))).toBe(false)
    expect(await isPublished(UNREACHABLE)).toBe(false)
  })

  test("two sessions at once leave one whole build that runs", async () => {
    const folder = await plugin("twice", site)
    const data = await newData()
    const aot = join(data, "aot")
    await Promise.allSettled([1, 2].map(() => Effect.runPromise(makeReady(aot, id, site))))
    const program = programFile(aot, id)
    expect(Bun.CryptoHasher.hash("sha256", await readFile(program), "hex")).toBe(build.sha256)
    expect((await readdir(aot)).filter((name) => name.endsWith(".aot"))).toHaveLength(2)
    expect(await Bun.file(approval(program) ?? "").exists()).toBe(true)
    expect((await run(folder, data, ["holyagent", "--version"])).stdout).not.toBe(JAVASCRIPT)
  })

  // An administrator reads every file.
  test.skipIf(process.getuid?.() === 0)(
    "takes back a program that can no longer be read, and downloads it again",
    async () => {
      const from = newSite()
      const aot = join(await readyData(from), "aot")
      const program = programFile(aot, id)
      const approved = approval(program) ?? ""
      disconnect(from)
      await chmod(program, 0)
      expect(await failure(aot, from)).toMatchObject({ reason: expect.stringContaining("404") })
      expect(await Bun.file(approved).exists()).toBe(false)
      connect(from)
      await Effect.runPromise(makeReady(aot, id, from))
      expect(await Bun.file(approval(program) ?? "").exists()).toBe(true)
    },
  )

  test.skipIf(Bun.which("openssl") === null)(
    "refuses a server it cannot verify, whatever the environment says about certificates",
    async () => {
      const folder = await newData()
      const [key, cert] = [join(folder, "key.pem"), join(folder, "cert.pem")]
      await $`openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost -keyout ${key} -out ${cert}`.quiet()
      let asked = 0
      const impostor = Bun.serve({
        port: 0,
        hostname: "127.0.0.1",
        tls: { key: Bun.file(key), cert: Bun.file(cert) },
        fetch: () => {
          asked += 1
          return new Response("{}")
        },
      })
      const before = process.env["NODE_TLS_REJECT_UNAUTHORIZED"]
      process.env["NODE_TLS_REJECT_UNAUTHORIZED"] = "0"
      try {
        const address = `https://127.0.0.1:${impostor.port}`
        await failure(join(folder, "aot"), { records: address, releases: address })
        expect(asked).toBe(0)
      } finally {
        if (before === undefined) delete process.env["NODE_TLS_REJECT_UNAUTHORIZED"]
        else process.env["NODE_TLS_REJECT_UNAUTHORIZED"] = before
        await impostor.stop(true)
      }
    },
  )

  test("removes only builds of other copies of the plugin that are a week old, and never through a link", async () => {
    const age = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000)
    const recent = "1.4.0-aaaaaaaaaaaa.linux-x64.aot"
    const old = "1.4.0-bbbbbbbbbbbb.linux-x64.aot"
    const oldNative = "1.4.0-bbbbbbbbbbbb.linux-x64-native.aot"
    const oldRecord = "1.4.0-bbbbbbbbbbbb.json"
    const foreign = ["settings.json", "notes.txt", "photos.aot", `${old}.txt`]
    const fill = async (folder: string) => {
      await mkdir(folder)
      await writeFile(join(folder, recent), "")
      for (const name of [
        old,
        `${old}.1x2y3z.ok`,
        `${old}.42.0a1b2c3d`,
        oldNative,
        oldRecord,
        ...foreign,
      ]) {
        await writeFile(join(folder, name), "")
        await utimes(join(folder, name), age, age)
      }
    }
    const aot = join(await newData(), "aot")
    await fill(aot)
    await Effect.runPromise(makeReady(aot, id, site))
    const others = (await readdir(aot)).filter((name) => !name.startsWith(id))
    expect(others.toSorted()).toEqual([recent, ...foreign].toSorted())

    const elsewhere = join(await newData(), "elsewhere")
    await fill(elsewhere)
    const before = await readdir(elsewhere)
    const link = join(await newData(), "aot")
    await symlink(elsewhere, link)
    expect(await failure(link, site)).toMatchObject({ reason: expect.stringContaining("link") })
    expect(await readdir(elsewhere)).toEqual(before)
  })
})
