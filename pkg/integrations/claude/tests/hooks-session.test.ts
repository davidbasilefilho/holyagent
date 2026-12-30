import { describe, expect, test } from "bun:test"
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises"
import { tmpdir, userInfo } from "node:os"
import { dirname, join } from "node:path"

import { DATA_NOTICE } from "@holyagent/core/domain/project-data.ts"
import { PLUGIN_VERSION_FILE, REPLACED_FILE } from "@holyagent/core/setup/plugin-copy.ts"

import {
  CLOUD_IDENTITY,
  CONTEXT_BUDGET,
  ROOT_TAKEOVER,
} from "../../../runtime/src/cli/sessioncontext.ts"
import { BUNDLED_VERSION } from "../../../runtime/src/cli/version.ts"
import { T3_RULES } from "../../../runtime/src/instructions/t3-code.ts"
import { cliBundle } from "../../../runtime/tests/run-cli.ts"
import { PLUGIN } from "./built.ts"
import {
  useHooks,
  addedContext,
  additionalOf,
  cli,
  dispatched,
  hook,
  hookProcess,
  nothing,
  project,
} from "./hooks-fixture.ts"

useHooks(await cliBundle())

describe("hook session-start", () => {
  const start = (agent_type?: string) => ({
    hook_event_name: "SessionStart",
    source: "startup",
    ...(agent_type === undefined ? {} : { agent_type }),
  })
  const context = (additionalContext: string) =>
    `${JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext } })}\n`
  const additional = (stdout: string) =>
    (JSON.parse(stdout) as { hookSpecificOutput: { additionalContext: string } }).hookSpecificOutput
      .additionalContext
  /** The smallest state the migrate rule counts: one Intent folder, for either legacy tool. */
  const writeLegacyState = async (root: string, legacy: string) => {
    const file =
      legacy === ".holyclaude"
        ? join(root, legacy, "intents", "x", "intent.json")
        : join(root, legacy, "x", "intent.toon")
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, "")
  }

  test("adds the T3 Code rules inside a T3 Code thread only, after a compaction too and not on a resume", async () => {
    const thread = { CLAUDE_CODE_ENTRYPOINT: "t3-code", T3CODE_THREAD_ID: "mcp:thread" }
    for (const source of ["startup", "resume", "compact"]) {
      const inside = await hook(
        "session-start",
        { ...start("holyagent:holyagent"), source },
        project,
        thread,
      )
      // The resumed conversation still holds them.
      expect(inside.stdout, source).toBe(source === "resume" ? "" : context(T3_RULES))
    }
    // T3 Code's own terminal sets the thread id too, and a plain `claude` there has no T3 tools.
    for (const env of [{}, { CLAUDE_CODE_ENTRYPOINT: "cli", T3CODE_THREAD_ID: "mcp:thread" }])
      expect(await hook("session-start", start("holyagent:holyagent"), project, env)).toEqual({
        stdout: "",
        stderr: "",
        code: 0,
      })
  })

  test("adds the status, and the root rules only when the root is not the main thread", async () => {
    const stated = await mkdtemp(join(tmpdir(), "holyagent-hook-state-"))
    try {
      const created = await cli(["intent", "create"], '{"objective":"Ship it"}', stated)
      expect(created.code).toBe(0)
      const status = await cli(["status"], "", stated)
      const state = `holyagent status:\n${status.stdout.trimEnd()}`
      expect(state).toContain("Ship it")

      // The root has these rules in its prompt: it gets the status and nothing else.
      for (const agent of ["holyagent", "holyagent:holyagent"])
        expect(await hook("session-start", start(agent), stated)).toEqual({
          stdout: context(`${DATA_NOTICE}\n\n${state}`),
          stderr: "",
          code: 0,
        })
      for (const agent of [undefined, "general-purpose"])
        expect(await hook("session-start", start(agent), stated)).toEqual({
          stdout: context(`${ROOT_TAKEOVER}\n\n${DATA_NOTICE}\n\n${state}`),
          stderr: "",
          code: 0,
        })
    } finally {
      await rm(stated, { recursive: true, force: true })
    }
  })

  test("sends a main thread that is not the root to the root file", async () => {
    const stated = await mkdtemp(join(tmpdir(), "holyagent-hook-readable-"))
    try {
      expect((await cli(["intent", "create"], '{"objective":"Ship it"}', stated)).code).toBe(0)
      const plugin = PLUGIN
      const takeover = ROOT_TAKEOVER.replaceAll("${CLAUDE_PLUGIN_ROOT}", plugin)
      for (const folder of [stated, project])
        for (const agent of [undefined, "general-purpose"]) {
          const text = additional(
            (await hook("session-start", start(agent), folder, { CLAUDE_PLUGIN_ROOT: plugin }))
              .stdout,
          )
          expect(text).toStartWith(takeover)
        }
    } finally {
      await rm(stated, { recursive: true, force: true })
    }
  })

  test("a project with only a legacy folder gets the root and the line that names migrate", async () => {
    for (const legacy of [".holyclaude", ".holycodex"]) {
      const legacyOnly = await mkdtemp(join(tmpdir(), "holyagent-hook-legacy-"))
      try {
        await mkdir(join(legacyOnly, legacy, "intents"), { recursive: true })
        // A legacy folder with no state to convert is neither announced nor migrated.
        expect((await hook("session-start", start("holyagent"), legacyOnly)).stdout).toBe("")
        expect(additional((await hook("session-start", start(), legacyOnly)).stdout)).not.toContain(
          "holyagent-cli migrate",
        )
        await writeLegacyState(legacyOnly, legacy)
        for (const payload of [start(), start("general-purpose")]) {
          const result = await hook("session-start", payload, legacyOnly)
          expect({ code: result.code, stderr: result.stderr }).toEqual({ code: 0, stderr: "" })
          const text = additional(result.stdout)
          expect(text).toStartWith(ROOT_TAKEOVER)
          expect(text).toContain("holyagent-cli migrate --dry-run")
          expect(text).toContain("`holyagent-cli migrate`")
          expect(text).not.toContain("holyagent status:")
        }
        // The root has its rules in the system prompt, so it gets the line only.
        const root = additional(
          (await hook("session-start", start("holyagent"), legacyOnly)).stdout,
        )
        expect(root).toContain("holyagent-cli migrate --dry-run")
        expect(root).not.toContain(ROOT_TAKEOVER)
        // A legacy folder ignored once `.holyagent` exists.
        await mkdir(join(legacyOnly, ".holyagent"))
        const migrated = additional((await hook("session-start", start(), legacyOnly)).stdout)
        expect(migrated).toContain("holyagent status:")
        expect(migrated).not.toContain("holyagent-cli migrate")
      } finally {
        await rm(legacyOnly, { recursive: true, force: true })
      }
    }
  })
})

describe("hook session-start, after a resume or compaction", () => {
  const start = (source: string) => ({
    hook_event_name: "SessionStart",
    source,
    agent_type: "holyagent",
  })
  const additional = (stdout: string) =>
    (JSON.parse(stdout) as { hookSpecificOutput: { additionalContext: string } }).hookSpecificOutput
      .additionalContext

  test("adds the Running rows of the reconcile result after the status on resume and compact, and only then", async () => {
    const stated = await mkdtemp(join(tmpdir(), "holyagent-hook-resume-"))
    try {
      const { id } = await dispatched(stated)
      expect((await cli(["assignment", "record", id, "--agent", "agent-7"], "", stated)).code).toBe(
        0,
      )
      const status = (await cli(["status"], "", stated)).stdout.trimEnd()
      // The reconcile output without its `next` line, which is an instruction and not data.
      const running = (await cli(["reconcile"], "", stated)).stdout
        .split("\n")
        .filter((line) => !line.startsWith("next:") && line !== "")
        .join("\n")
      const state = `holyagent status:\n${status}`

      for (const source of ["resume", "compact"]) {
        const text = additional((await hook("session-start", start(source), stated)).stdout)
        expect(text).toBe(`${DATA_NOTICE}\n\n${state}\n\nholyagent reconcile:\n${running}`)
        // The rules already hold the instruction, so the injected data carries none.
        expect(text).toContain("agent-7")
        expect(text).not.toContain("interrupted")
      }
      for (const source of ["startup", "clear", "fork"])
        expect(additional((await hook("session-start", start(source), stated)).stdout)).toBe(
          `${DATA_NOTICE}\n\n${state}`,
        )
    } finally {
      await rm(stated, { recursive: true, force: true })
    }
  })

  test("injects the requirements of the Intent in use as data on resume and compact only", async () => {
    const stated = await mkdtemp(join(tmpdir(), "holyagent-hook-requirements-"))
    try {
      const draft = { objective: "Ship it", requirements: ["Parse every file", "Keep it fast"] }
      expect((await cli(["intent", "create"], JSON.stringify(draft), stated)).code).toBe(0)
      for (const source of ["resume", "compact"]) {
        const text = additional((await hook("session-start", start(source), stated)).stdout)
        expect(text).toContain("holyagent requirements:")
        expect(text).toContain("Parse every file")
        expect(text).toContain("Keep it fast")
        expect(text.indexOf("holyagent status:")).toBeLessThan(
          text.indexOf("holyagent requirements:"),
        )
      }
      for (const source of ["startup", "clear", "fork"]) {
        const text = additional((await hook("session-start", start(source), stated)).stdout)
        expect(text).not.toContain("holyagent requirements:")
        expect(text).not.toContain("Parse every file")
      }
    } finally {
      await rm(stated, { recursive: true, force: true })
    }
  })

  test("cuts requirements that exceed the budget and names holyagent-cli intent show", async () => {
    const stated = await mkdtemp(join(tmpdir(), "holyagent-hook-requirements-big-"))
    try {
      const requirements = Array.from(
        { length: 40 },
        (_, at) => `Requirement ${at}: ${"keep this behavior stable. ".repeat(20)}`,
      )
      const draft = { objective: "Ship it", requirements }
      expect((await cli(["intent", "create"], JSON.stringify(draft), stated)).code).toBe(0)
      for (const source of ["resume", "compact"]) {
        const text = additional((await hook("session-start", start(source), stated)).stdout)
        expect(text.length).toBeLessThanOrEqual(CONTEXT_BUDGET)
        expect(text).toContain("Requirement 0:")
        expect(text).not.toContain("Requirement 39:")
        expect(text).toMatch(/\+\d+ more requirements; run `holyagent-cli intent show`/)
      }
    } finally {
      await rm(stated, { recursive: true, force: true })
    }
  })
})

/** The takeover line as the hook fills it in for the plugin folder these tests name. */
const SENT = ROOT_TAKEOVER.replaceAll("${CLAUDE_PLUGIN_ROOT}", () => "/opt/plugin")

describe("hook root-rules, a main thread whose SessionStart output never arrived", () => {
  const PLUGIN = { CLAUDE_PLUGIN_ROOT: "/opt/plugin" }
  const prompt = (session_id: string, extra: Record<string, unknown> = {}) => ({
    hook_event_name: "UserPromptSubmit",
    session_id,
    ...extra,
  })
  const tool = (session_id: string, extra: Record<string, unknown> = {}) => ({
    hook_event_name: "PreToolUse",
    session_id,
    tool_name: "Read",
    tool_input: {},
    ...extra,
  })
  const start = (session_id: string, source = "startup") => ({
    hook_event_name: "SessionStart",
    session_id,
    source,
  })
  const delivery = (hookEventName: string) => ({
    stdout: `${JSON.stringify({ hookSpecificOutput: { hookEventName, additionalContext: SENT } })}\n`,
    stderr: "",
    code: 0,
  })
  /** The environment that points a child's temporary folder at `folder`. */
  const temporaryIn = (folder: string) => ({ TMPDIR: folder, TEMP: folder, TMP: folder })
  /** Runs the hook with its own temporary folder, so markers of other tests cannot interfere. */
  const withMarkers = async (run: (env: Record<string, string>) => Promise<void>) => {
    const markers = await mkdtemp(join(tmpdir(), "holyagent-hook-markers-"))
    try {
      await run({ ...PLUGIN, ...temporaryIn(markers) })
    } finally {
      await rm(markers, { recursive: true, force: true })
    }
  }
  const root = (name: string, payload: unknown, env: Record<string, string>) =>
    hook(name, payload, project, env)
  /** The same in a process of its own, for runs that race or a marker folder that is not usable. */
  const rootProcess = (name: string, payload: unknown, env: Record<string, string>) =>
    hookProcess(name, payload, project, env)
  /** A claude.ai cloud session. */
  const CLOUD_ENV = { CLAUDE_CODE_REMOTE: "true" }

  test("gives the rules on the first prompt, once, and nothing on a later prompt or tool call", async () => {
    await withMarkers(async (env) => {
      expect(await root("root-rules", prompt("s1"), env)).toEqual(delivery("UserPromptSubmit"))
      expect(await root("root-rules", prompt("s1"), env)).toEqual(nothing)
      expect(await root("root-rules", tool("s1"), env)).toEqual(nothing)
    })
  })

  test("says nothing for a subagent, a specialist type, the root and a payload with no usable session", async () => {
    await withMarkers(async (env) => {
      for (const payload of [
        prompt("s4", { agent_id: "agent-1", agent_type: "general-purpose" }),
        prompt("s4", { agent_id: "agent-1" }),
        prompt("s4", { agent_type: "holyagent:worker-debugging" }),
        prompt("s4", { agent_type: "holyagent" }),
        prompt("s4", { agent_type: "holyagent:holyagent" }),
        prompt("../escape"),
        prompt(""),
        { hook_event_name: "UserPromptSubmit" },
        tool("s4"),
        { hook_event_name: "Stop", session_id: "s4" },
        { tool_name: "Bash", tool_input: {} },
      ]) {
        expect(await root("root-rules", payload, env)).toEqual(nothing)
        expect(await root("root-rules", payload, { ...env, ...CLOUD_ENV })).toEqual(nothing)
      }
      // None of them used up the session's delivery.
      const first = await root("root-rules", prompt("s4"), { ...env, ...CLOUD_ENV })
      expect(additionalOf(first.stdout)).toContain(SENT)
      expect(additionalOf(first.stdout)).toContain(CLOUD_IDENTITY)
    })
  })

  test("a SessionStart that did deliver is not followed by a second delivery", async () => {
    await withMarkers(async (env) => {
      const started = await hook("session-start", start("s6"), project, env)
      expect(additionalOf(started.stdout)).toContain(SENT)
      expect(await root("root-rules", prompt("s6"), env)).toEqual(nothing)
      expect(await root("root-rules", tool("s6"), env)).toEqual(nothing)
    })
  })

  test("compaction delivers the rules again, and the session stays quiet after it", async () => {
    await withMarkers(async (env) => {
      expect(await root("root-rules", prompt("s8"), env)).toEqual(delivery("UserPromptSubmit"))
      const compacted = await hook("session-start", start("s8", "compact"), project, env)
      expect(additionalOf(compacted.stdout)).toContain(SENT)
      expect(await root("root-rules", tool("s8"), env)).toEqual(nothing)
    })
  })

  /** The marker folder of this user inside a temporary folder: named by the user id. */
  const folderIn = (temporary: string) =>
    join(
      temporary,
      `holyagent-sessions-${(process.getuid?.() ?? userInfo().username).toString().replace(/[^\w.-]/g, "_")}`,
    )
  /** Runs the hook with a temporary folder in which `prepare` may set up a bad marker folder. */
  const withBlocked = async (
    prepare: (temporary: string) => Promise<void>,
    run: (env: Record<string, string>, temporary: string) => Promise<void>,
  ) => {
    const blocked = await mkdtemp(join(tmpdir(), "holyagent-hook-blocked-"))
    try {
      await prepare(blocked)
      await run({ ...PLUGIN, ...temporaryIn(blocked) }, blocked)
    } finally {
      await rm(blocked, { recursive: true, force: true })
    }
  }

  test("keeps the markers in a folder of this user that only this user can use", async () => {
    await withMarkers(async (env) => {
      expect(await root("root-rules", prompt("m1"), env)).toEqual(delivery("UserPromptSubmit"))
      const folder = folderIn(env.TMPDIR!)
      const found = await lstat(folder)
      expect(found.isDirectory()).toBe(true)
      expect(found.mode & 0o777).toBe(0o700)
      expect(found.uid).toBe(process.getuid?.() ?? found.uid)
      expect(await readdir(env.TMPDIR!)).toEqual([folder.slice(env.TMPDIR!.length + 1)])
    })
  })

  test("a marker folder that cannot be used is quiet on every call, not a repeated delivery", async () => {
    const folderIsAFile = (temporary: string) =>
      writeFile(folderIn(temporary), "a file where the folder should be")
    await withBlocked(folderIsAFile, async (env) => {
      for (const payload of [prompt("s9"), prompt("s9")])
        expect(await rootProcess("root-rules", payload, { ...env, ...CLOUD_ENV })).toEqual(nothing)
    })
  })

  test("a marker folder that is a link is not used and nothing is written through it", async () => {
    let target = ""
    await withBlocked(
      async (temporary) => {
        target = join(temporary, "elsewhere")
        await mkdir(target, { mode: 0o700 })
        await symlink(target, folderIn(temporary))
      },
      async (env) => {
        expect(await rootProcess("root-rules", prompt("s11"), { ...env, ...CLOUD_ENV })).toEqual(
          nothing,
        )
        const started = await hookProcess("session-start", start("s11"), project, env)
        expect({ code: started.code, stderr: started.stderr }).toEqual({ code: 0, stderr: "" })
        expect(await readdir(target)).toEqual([])
      },
    )
  })

  test("a marker folder open to other users is not used", async () => {
    await withBlocked(
      async (temporary) => {
        await mkdir(folderIn(temporary))
        await chmod(folderIn(temporary), 0o777)
      },
      async (env, temporary) => {
        expect(await rootProcess("root-rules", prompt("s12"), { ...env, ...CLOUD_ENV })).toEqual(
          nothing,
        )
        expect(await readdir(folderIn(temporary))).toEqual([])
      },
    )
  })

  test("a marker replaced by a link is not followed when session-start records the delivery", async () => {
    let victim = ""
    await withBlocked(
      async (temporary) => {
        victim = join(temporary, "victim.txt")
        await writeFile(victim, "keep me")
        // The shared folder of earlier versions gets the same link, so the test also fails on them.
        for (const folder of [folderIn(temporary), join(temporary, "holyagent-sessions")]) {
          await mkdir(folder, { mode: 0o700 })
          await symlink(victim, join(folder, "s14"))
        }
      },
      async (env) => {
        const started = await hook("session-start", start("s14"), project, env)
        expect({ code: started.code, stderr: started.stderr }).toEqual({ code: 0, stderr: "" })
        expect(additionalOf(started.stdout)).toContain(SENT)
        expect(await readFile(victim, "utf8")).toBe("keep me")
        expect(await root("root-rules", prompt("s14"), env)).toEqual(nothing)
      },
    )
  })

  test("session-start still answers when its marker cannot be written", async () => {
    const blocked = await mkdtemp(join(tmpdir(), "holyagent-hook-blocked-"))
    try {
      await writeFile(folderIn(blocked), "a file where the folder should be")
      const result = await hook("session-start", start("s10"), project, {
        ...PLUGIN,
        ...temporaryIn(blocked),
      })
      expect({ code: result.code, stderr: result.stderr }).toEqual({ code: 0, stderr: "" })
      expect(additionalOf(result.stdout)).toContain(SENT)
    } finally {
      await rm(blocked, { recursive: true, force: true })
    }
  })

  describe("a plugin update while the session is open", () => {
    // The next major version and above, for the copies the updates below install.
    const MAJOR = Number(BUNDLED_VERSION.split(".")[0]) + 1
    const NEWER = `${MAJOR}.0.0`
    const NEWEST = `${MAJOR}.1.0`
    const ROOT_AGENT = { agent_type: "holyagent" }
    const markerOf = (markers: string, name: string) => join(folderIn(markers), name)

    /**
     * A plugin cache as the host lays it out, `plugins/cache/<marketplace>/<plugin>/<copy>`,
     * holding the folder of the build under test, and a temporary folder of its own for the session
     * markers. `install` updates the plugin as the host does: it adds the new copy's folder and
     * marks every other one as replaced. `says` is the version in the copy's own file, for a folder
     * named for a commit.
     */
    const withCache = async (
      body: (cache: {
        readonly env: Record<string, string>
        readonly plugin: string
        readonly markers: string
        readonly install: (folder: string, says?: string) => Promise<void>
      }) => Promise<void>,
    ) => {
      const folder = await mkdtemp(join(tmpdir(), "holyagent-hook-cache-"))
      const plugin = join(folder, "plugins", "cache", "market", "holyagent")
      const markers = join(folder, "tmp")
      try {
        await mkdir(join(plugin, BUNDLED_VERSION), { recursive: true })
        await mkdir(markers)
        await body({
          env: { CLAUDE_PLUGIN_ROOT: join(plugin, BUNDLED_VERSION), ...temporaryIn(markers) },
          plugin,
          markers,
          install: async (copy, says) => {
            await mkdir(join(plugin, copy, "scripts"), { recursive: true })
            if (says !== undefined)
              await writeFile(join(plugin, copy, PLUGIN_VERSION_FILE), `${says}\n`)
            await rm(join(plugin, copy, REPLACED_FILE), { force: true })
            for (const name of await readdir(plugin))
              if (name !== copy) await writeFile(join(plugin, name, REPLACED_FILE), "1")
          },
        })
      } finally {
        await rm(folder, { recursive: true, force: true })
      }
    }
    const startRoot = (id: string, env: Record<string, string>, source = "startup") =>
      hook("session-start", { ...start(id, source), ...ROOT_AGENT }, project, env)
    const promptRoot = (id: string, env: Record<string, string>) =>
      root("root-rules", prompt(id, ROOT_AGENT), env)
    /** The line a prompt added, with the checks every answer has to pass. */
    const said = (result: { stdout: string; stderr: string; code: number }) => {
      expect({ code: result.code, stderr: result.stderr }).toEqual({ code: 0, stderr: "" })
      expect(addedContext(result.stdout)?.hookEventName).toBe("UserPromptSubmit")
      return additionalOf(result.stdout)
    }

    test("tells the root how long the person was away, and nothing after a short wait or without a transcript", async () => {
      const folder = await mkdtemp(join(tmpdir(), "holyagent-transcript-"))
      try {
        const env = { XDG_RUNTIME_DIR: folder }
        const transcript = join(folder, "session.jsonl")
        const line = (type: string, minutesAgo: number) =>
          JSON.stringify({
            type,
            timestamp: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
            message: { content: 'quotes "assistant"' },
          })
        const asked = async (...lines: ReadonlyArray<string>) => {
          await writeFile(transcript, `${lines.join("\n")}\n`)
          return await root(
            "root-rules",
            prompt("p1", { ...ROOT_AGENT, transcript_path: transcript }),
            env,
          )
        }
        const padding = "x".repeat(300_000)
        expect(
          said(
            await asked(padding, line("assistant", 190), line("assistant", 185), line("user", 0)),
          ),
        ).toContain("3 hours 5 minutes since last reply")
        expect(await asked(line("assistant", 60), line("assistant", 1))).toEqual(nothing)
        expect(await asked(line("user", 60))).toEqual(nothing)
        const missing = prompt("p1", { ...ROOT_AGENT, transcript_path: join(folder, "none") })
        expect(await root("root-rules", missing, env)).toEqual(nothing)
      } finally {
        await rm(folder, { recursive: true, force: true })
      }
    })

    test("tells the root once after an update, and once more for a still newer version, never while the version is the same", async () => {
      await withCache(async ({ env, install }) => {
        expect(await startRoot("u1", env)).toEqual(nothing)
        expect(await promptRoot("u1", env)).toEqual(nothing)
        await install(NEWER)
        const first = said(await promptRoot("u1", env))
        expect(first).toContain(`(${BUNDLED_VERSION} -> ${NEWER})`)
        expect(await promptRoot("u1", env)).toEqual(nothing)
        expect(await promptRoot("u1", env)).toEqual(nothing)
        await install(NEWEST)
        const again = said(await promptRoot("u1", env))
        expect(again).toContain(`(${BUNDLED_VERSION} -> ${NEWEST})`)
        expect(await promptRoot("u1", env)).toEqual(nothing)
      })
    })

    test("tells two builds of one version apart by their commits, as on the development channel", async () => {
      await withCache(async ({ env, plugin, install }) => {
        await install("69377b4935c9", "0.5.1")
        const dev = { ...env, CLAUDE_PLUGIN_ROOT: join(plugin, "69377b4935c9") }
        expect(await startRoot("u3", dev)).toEqual(nothing)
        expect(await promptRoot("u3", dev)).toEqual(nothing)
        await install("dea61617f012", "0.5.1")
        expect(said(await promptRoot("u3", dev))).toContain(
          "(0.5.1 (69377b4935c9) -> 0.5.1 (dea61617f012))",
        )
        expect(await promptRoot("u3", dev)).toEqual(nothing)
      })
    })

    test("compares with the copy session-start recorded, and a later session-start records the one it runs", async () => {
      await withCache(async ({ env, markers }) => {
        await startRoot("u4", env)
        const file = markerOf(markers, "u4.started")
        expect(await readFile(file, "utf8")).toBe(BUNDLED_VERSION)
        // A session that started on an older plugin than the one installed now.
        await writeFile(file, "0.0.1")
        const told = said(await promptRoot("u4", env))
        expect(told).toContain(`(0.0.1 -> ${BUNDLED_VERSION})`)
        // A resumed session may be a new process that loaded the newer plugin: its record follows.
        await startRoot("u4", env, "resume")
        expect(await readFile(file, "utf8")).toBe(BUNDLED_VERSION)
      })
    })
  })
})

describe("hook session-start, when the project state cannot be read", () => {
  const broken = async () => {
    const directory = await mkdtemp(join(tmpdir(), "holyagent-hook-broken-start-"))
    const file = join(directory, ".holyagent", "intents", "x-intent-1", "intent.json")
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, "{ not json")
    return directory
  }

  test("a main thread that is not the root still gets the rules and a line about the failure", async () => {
    const directory = await broken()
    try {
      const result = await hook(
        "session-start",
        { hook_event_name: "SessionStart", source: "startup" },
        directory,
        { CLAUDE_PLUGIN_ROOT: "/opt/plugin" },
      )
      expect({ code: result.code, stderr: result.stderr }).toEqual({ code: 0, stderr: "" })
      const text = additionalOf(result.stdout)
      expect(text).toContain(SENT)
      expect(text).toContain("Project state could not be read (CorruptRecord)")
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
})

describe("hook session-start, in a claude.ai cloud session", () => {
  const CLOUD = { CLAUDE_CODE_REMOTE: "true" }
  const text = async (agent_type: string | undefined, cwd: string, env: Record<string, string>) => {
    const result = await hook(
      "session-start",
      { hook_event_name: "SessionStart", source: "startup", ...(agent_type ? { agent_type } : {}) },
      cwd,
      env,
    )
    expect({ code: result.code, stderr: result.stderr }).toEqual({ code: 0, stderr: "" })
    return result.stdout === ""
      ? ""
      : (JSON.parse(result.stdout) as { hookSpecificOutput: { additionalContext: string } })
          .hookSpecificOutput.additionalContext
  }

  test("adds how the commit author is set only when CLAUDE_CODE_REMOTE is true", async () => {
    const stated = await mkdtemp(join(tmpdir(), "holyagent-hook-cloud-"))
    try {
      expect((await cli(["intent", "create"], '{"objective":"Ship it"}', stated)).code).toBe(0)
      for (const agent of ["holyagent", undefined]) {
        const cloud = await text(agent, stated, CLOUD)
        expect(cloud).toContain(CLOUD_IDENTITY)
        expect(cloud.indexOf(CLOUD_IDENTITY)).toBeLessThan(cloud.indexOf("holyagent status:"))
        expect(cloud.length).toBeLessThanOrEqual(CONTEXT_BUDGET)
        for (const env of [{}, { CLAUDE_CODE_REMOTE: "false" }, { CLAUDE_CODE_REMOTE: "1" }]) {
          const local = await text(agent, stated, env)
          expect(local).not.toContain(CLOUD_IDENTITY)
          expect(local).not.toContain("vcs identity")
          expect(local).not.toContain("get_me")
        }
      }
    } finally {
      await rm(stated, { recursive: true, force: true })
    }
  })

  test("a large state still fits the budget with the author text in", async () => {
    const big = await mkdtemp(join(tmpdir(), "holyagent-hook-cloud-big-"))
    try {
      for (let at = 0; at < 14; at += 1)
        expect(
          (
            await cli(
              ["intent", "create"],
              JSON.stringify({ objective: `Intent ${at}: ${"make it reliable ".repeat(60)}` }),
              big,
            )
          ).code,
        ).toBe(0)
      const cloud = await text("general-purpose", big, CLOUD)
      expect(cloud.length).toBeLessThanOrEqual(CONTEXT_BUDGET)
      expect(cloud).toContain(CLOUD_IDENTITY)
    } finally {
      await rm(big, { recursive: true, force: true })
    }
  })
})
