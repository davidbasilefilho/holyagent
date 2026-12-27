import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { $ } from "bun"

import { TELEMETRY_OFF } from "../../../runtime/tests/fixtures.ts"
import { completeSetup } from "../../../runtime/tests/setup-fixture.ts"
import { cleanup, GIT_ENV, initRepo, seed, sh } from "../../../runtime/tests/vcs-fixtures.ts"
import { freshPlugin } from "./built.ts"
import { BUN_FOLDER, pathEnv, systemEnv } from "./host.ts"

// These tests run real processes against locks that live processes hold, so that the agent-launch
// hook is seen to record a launch without waiting for any of them: the host kills it after 10
// seconds, and parallel launches used to fail with StateLocked while a state commit held the lock.

let home: string
beforeAll(async () => {
  home = await mkdtemp(join(tmpdir(), "holyagent-hook-locks-home-"))
  await completeSetup(home)
})
afterAll(async () => {
  await rm(home, { recursive: true, force: true })
  await cleanup()
})

const bundle = join(await freshPlugin(), "scripts", "holyagent.js")
const env = () => ({
  ...TELEMETRY_OFF,
  ...GIT_ENV,
  ...pathEnv([BUN_FOLDER]),
  ...systemEnv(),
  HOME: home,
})

/** Runs the built CLI with the text on stdin, as the hooks do. */
const cli = async (args: ReadonlyArray<string>, stdin: string, cwd: string) => {
  const result =
    await $`${process.execPath} --no-env-file ${bundle} ${args} < ${new Response(stdin)}`
      .cwd(cwd)
      .env(env())
      .quiet()
      .nothrow()
  return {
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
    code: result.exitCode,
  }
}

/**
 * The agent-launch hook as the host runs it: the command, arguments and timeout of `hooks.json`,
 * killed when the timeout expires. Bun's shell cannot kill a process on a timeout, so this spawns
 * directly.
 */
const hostRun = async (stdin: string, cwd: string) => {
  const plugin = await freshPlugin()
  const file = (await Bun.file(join(plugin, "hooks", "hooks.json")).json()) as {
    hooks: Record<
      string,
      Array<{
        matcher?: string
        hooks: Array<{ args: Array<string>; timeout: number }>
      }>
    >
  }
  const registered = file.hooks.PostToolUse?.find((entry) =>
    entry.matcher?.startsWith("Agent"),
  )?.hooks.find((candidate) => candidate.args.includes("agent-launch"))
  if (registered === undefined) throw new Error("hooks.json registers no agent-launch hook")
  const started = Date.now()
  const child = Bun.spawn(
    [
      process.execPath,
      ...registered.args.map((arg) => arg.replaceAll("${CLAUDE_PLUGIN_ROOT}", plugin)),
    ],
    {
      cwd,
      env: env(),
      stdin: new Response(stdin),
      stdout: "pipe",
      stderr: "pipe",
      timeout: registered.timeout * 1000,
      killSignal: "SIGKILL",
    },
  )
  const [stdout, stderr] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ])
  return {
    stdout,
    stderr,
    code: child.exitCode,
    killed: child.signalCode !== null,
    timeoutMs: registered.timeout * 1000,
    ms: Date.now() - started,
  }
}

const WRITER = {
  roleTask: "Worker.implementation",
  objective: "Build the parser",
  criteria: [{ text: "parses", blocking: true, dimension: "behavior" }],
  ownershipPaths: ["src/parser.ts"],
}

/** A repository with an Intent and one dispatched Assignment, in the state mode `mode`. */
const project = async (mode: "branch" | "local") => {
  const dir = await initRepo()
  await seed(dir, { "a.txt": "a\n" })
  await sh(dir, ["git", "config", "holyagent.stateMode", mode])
  await checkedCli(["intent", "create"], '{"objective":"Ship it"}', dir)
  const { stdout } = await checkedCli(["assignment", "dispatch"], JSON.stringify(WRITER), dir)
  const [fields = "", prompt = ""] = stdout.split("\nprompt:\n")
  const id = /^id: (\S+)$/m.exec(fields)?.[1] ?? ""
  expect(id).not.toBe("")
  return { dir, id, prompt: prompt.replace(/\n$/, "") }
}

const launch = (prompt: string, agentId: string) =>
  JSON.stringify({
    hook_event_name: "PostToolUse",
    tool_name: "Agent",
    tool_input: { subagent_type: "holyagent:worker-implementation", prompt },
    tool_response: { isAsync: true, status: "async_launched", agentId, prompt },
  })

/** The files below `folder` matching `pattern`. */
const filesIn = async (folder: string, pattern: string) =>
  (await Array.fromAsync(new Bun.Glob(pattern).scan({ cwd: folder, onlyFiles: true }))).map(
    (name) => join(folder, name),
  )

/** A lock file of this live test process, taken just now, so that a contender keeps waiting. */
const holdLock = (file: string) =>
  Bun.write(file, JSON.stringify({ pid: process.pid, token: "held", acquiredAt: Date.now() }))

/** {@link cli} for a call that has to succeed. */
const checkedCli = async (args: ReadonlyArray<string>, stdin: string, cwd: string) => {
  const result = await cli(args, stdin, cwd)
  expect(result, args.join(" ")).toMatchObject({ code: 0 })
  return result
}

/** The state lock of a project: the one file that every write of its records takes. */
const stateLockOf = async (dir: string, mode: "branch" | "local") => {
  if (mode === "local") return join(dir, ".holyagent", "local", "lock")
  const [marker = ""] = await filesIn(
    join(dir, ".git", "holyagent"),
    "holyagent-state-*/.holyagent/local/.gitignore",
  )
  expect(marker).not.toBe("")
  return join(dirname(marker), "lock")
}

describe("the agent-launch hook under the host's kill", () => {
  const locks = {
    // The lock of the worktree of the state branch, which its creation and checkout hold.
    branch: async (dir: string) => join(dir, ".git", "holyagent", "worktree.lock"),
    // The lock of the clone's exclude file, which the `local` mode takes to add its entry.
    local: async (dir: string) => join(dir, ".git", "holyagent", "exclude.lock"),
  } as const

  test.each(["branch", "local"] as const)(
    "records the launch in the %s mode while every lock on its path is held, and takes none of them",
    async (mode) => {
      const { dir, id, prompt } = await project(mode)
      const first = await locks[mode](dir)
      const state = await stateLockOf(dir, mode)
      // Both locks are held for good: only a hook that never asks for them can finish.
      await Promise.all([holdLock(first), holdLock(state)])
      const result = await hostRun(launch(prompt, "agent-1"), dir)
      expect(result).toMatchObject({ killed: false, code: 0, stderr: "" })
      expect(result.stdout).toContain(`recorded agent agent-1 for ${id}`)
      expect(result.ms).toBeLessThan(result.timeoutMs - 2000)
      // Both locks are still the test's, and reads, which take none, already show the agent.
      expect(await Bun.file(first).text()).toContain('"token":"held"')
      expect(await Bun.file(state).text()).toContain('"token":"held"')
      expect((await checkedCli(["assignment", "show", id, "--full"], "", dir)).stdout).toContain(
        "agent: agent-1",
      )
      await Promise.all([Bun.file(first).delete(), Bun.file(state).delete()])
      // The next state change writes the launch into the record.
      await checkedCli(["intent", "create"], '{"objective":"After"}', dir)
      expect((await checkedCli(["assignment", "show", id, "--full"], "", dir)).stdout).toContain(
        "agent: agent-1",
      )
    },
    60_000,
  )
})
