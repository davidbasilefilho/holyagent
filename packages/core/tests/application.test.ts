import { describe, expect, test } from "bun:test"
import { spawnSync } from "node:child_process"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Deferred, Effect, Fiber } from "effect"

import type { Context } from "../src/api/context.ts"
import { createIntent } from "../src/domain/intent.ts"
import { assignment, intent, migrate } from "../src/index.ts"
import { WorkTree } from "../src/state/local.ts"
import { withFileLock } from "../src/state/lock.ts"
import { spawn } from "../src/state/process.ts"
import { readState, updateState } from "../src/state/store.ts"
import { resolveState } from "../src/state/tree.ts"

const fixture = async () => {
  const cwd = await mkdtemp(join(tmpdir(), "holyagent-core-bun-"))
  const context: Context = {
    cwd,
    env: { HOME: cwd },
    host: "claude",
    execution: { host: "claude", workflowsAvailable: false },
    authorize: () => true,
  }
  return { cwd, context, close: () => rm(cwd, { recursive: true, force: true }) }
}

describe("direct shared application operations", () => {
  // Node startup plus real Git/state operations exceeded the default on hosted Windows, and a busy
  // hosted Linux runner needed more than 4 seconds. The limit only stops a hang.
  test("Node executes real lifecycle, brief and handoff without Bun", () => {
    const run = spawnSync(
      "node",
      ["--experimental-strip-types", join(import.meta.dir, "node-fixture.mjs")],
      { encoding: "utf8", timeout: 15_000 },
    )
    expect(run.error).toBeUndefined()
    expect(run.status).toBe(0)
    expect(run.stdout).toContain("node direct lifecycle, brief and handoff passed")
    expect(run.stderr).toBe("")
  }, 20_000)
  test("strict inputs and denied authority fail without creating state", async () => {
    const f = await fixture()
    try {
      const denied: Context = { ...f.context, authorize: () => false }
      const refused = await Effect.runPromise(
        intent.create(denied, { objective: "denied" }).pipe(Effect.flip),
      )
      expect(refused._tag).toBe("Unauthorized")
      const invalid = await Effect.runPromise(
        intent.create(f.context, { objective: "invalid", extra: true } as never).pipe(Effect.flip),
      )
      expect(invalid._tag).toBe("InvalidDraft")
      expect(await Bun.file(join(f.cwd, ".holyagent", "local", "lock")).exists()).toBe(false)
    } finally {
      await f.close()
    }
  })
  test("revoked authority is rechecked under the state lock", async () => {
    const f = await fixture()
    try {
      let checks = 0
      const context: Context = { ...f.context, authorize: () => ++checks === 1 }
      const result = await Effect.runPromiseExit(intent.create(context, { objective: "revoked" }))
      expect(result._tag).toBe("Failure")
      expect((await Effect.runPromise(intent.list(f.context, {}))).intents).toHaveLength(0)
    } finally {
      await f.close()
    }
  })
  test("read authority does not initialize or migrate staged worktree state", async () => {
    const f = await fixture()
    try {
      const git = (...args: string[]) => {
        const result = spawnSync("git", args, { cwd: f.cwd, encoding: "utf8" })
        if (result.status !== 0) throw new Error(result.stderr)
        return result.stdout
      }
      expect(spawnSync("git", ["-C", f.cwd, "rev-parse", "--show-toplevel"]).status).not.toBe(0)
      git("init", "-b", "main")
      git("config", "user.name", "Fixture")
      git("config", "user.email", "fixture@example.test")
      git("commit", "--allow-empty", "-m", "fixture")
      await mkdir(join(f.cwd, ".holyagent"), { recursive: true })
      await writeFile(join(f.cwd, ".holyagent", "fixture"), "state")
      git("add", ".holyagent/fixture")
      const before = git("status", "--porcelain")
      const readOnly: Context = {
        ...f.context,
        authorize: (capability) => capability === "intent.list",
      }
      await Effect.runPromiseExit(intent.list(readOnly, {}))
      expect(git("status", "--porcelain")).toBe(before)
      expect(await readFile(join(f.cwd, ".holyagent", "fixture"), "utf8")).toBe("state")
      expect(git("worktree", "list", "--porcelain")).not.toContain("holyagent/state")
      expect(git("branch", "--list", "holyagent/state").trim()).toBe("")
    } finally {
      await f.close()
    }
  })

  test("initialization rechecks authority after waiting for the worktree lock", async () => {
    const f = await fixture()
    try {
      const git = (...args: string[]) => {
        const result = spawnSync("git", args, { cwd: f.cwd, encoding: "utf8" })
        if (result.status !== 0) throw new Error(result.stderr)
        return result.stdout
      }
      expect(spawnSync("git", ["-C", f.cwd, "rev-parse", "--show-toplevel"]).status).not.toBe(0)
      git("init", "-b", "main")
      // The worktree lock belongs to the state branch: a clone with no mode set keeps its state locally.
      git("config", "holyagent.stateMode", "branch")
      git("config", "user.name", "Fixture")
      git("config", "user.email", "fixture@example.test")
      git("commit", "--allow-empty", "-m", "fixture")
      const started = await Effect.runPromise(Deferred.make<void>())
      const finish = await Effect.runPromise(Deferred.make<void>())
      const holder = Effect.runFork(
        withFileLock(
          join(f.cwd, ".git", "holyagent", "worktree.lock"),
          Deferred.succeed(started, undefined).pipe(Effect.andThen(Deferred.await(finish))),
        ),
      )
      await Effect.runPromise(Deferred.await(started))
      let allowed = true
      const context: Context = { ...f.context, authorize: () => allowed }
      const operation = Effect.runFork(intent.create(context, { objective: "revoked" }))
      await new Promise((resolve) => setTimeout(resolve, 150))
      allowed = false
      await Effect.runPromise(Deferred.succeed(finish, undefined))
      await Effect.runPromise(Fiber.join(holder))
      expect((await Effect.runPromise(Fiber.await(operation)))._tag).toBe("Failure")
      expect(git("worktree", "list", "--porcelain")).not.toContain("holyagent/state")
      expect(git("branch", "--list", "holyagent/state").trim()).toBe("")
      expect(git("status", "--porcelain")).toBe("")
    } finally {
      await f.close()
    }
  })
  test("interruption waits for the post-commit artifact and releases the lock", async () => {
    const f = await fixture()
    try {
      const git = (...args: ReadonlyArray<string>) => {
        const result = spawnSync("git", args, {
          cwd: f.cwd,
          encoding: "utf8",
          env: { ...process.env, HOME: f.cwd },
        })
        if (result.status !== 0) throw new Error(result.stderr)
        return result.stdout
      }
      git("init", "-b", "main")
      git("config", "holyagent.stateMode", "branch")
      git("config", "user.name", "Fixture")
      git("config", "user.email", "fixture@example.test")
      git("commit", "--allow-empty", "-m", "fixture")
      const state = await Effect.runPromise(resolveState(f.cwd, f.context.env, "create"))
      const directory = state.directory
      const started = await Effect.runPromise(Deferred.make<void>())
      const finish = await Effect.runPromise(Deferred.make<void>())
      const operation = updateState(
        directory,
        ({ project }) =>
          createIntent(project, {
            id: "intent-critical",
            objective: "critical",
            now: new Date().toISOString(),
          }),
        {},
        undefined,
        state.resolved,
        () => Deferred.succeed(started, undefined).pipe(Effect.andThen(Deferred.await(finish))),
      ).pipe(Effect.provideService(WorkTree, f.cwd))
      const fiber = Effect.runFork(operation)
      await Effect.runPromise(Deferred.await(started))
      const interruption = Effect.runPromise(Fiber.interrupt(fiber))
      await Effect.runPromise(Deferred.succeed(finish, undefined))
      await interruption
      const snapshot = await Effect.runPromise(
        readState(directory).pipe(Effect.provideService(WorkTree, f.cwd)),
      )
      expect(snapshot.project.intents.map((item) => item.id)).toContain("intent-critical")
      expect(git("log", "holyagent/state", "--format=%s", "-1")).toContain("intent-critical")
      expect(await Bun.file(join(directory, "local", "lock")).exists()).toBe(false)
    } finally {
      await f.close()
    }
  })
  test("interruption before persistence releases the lock without a write", async () => {
    const f = await fixture()
    try {
      const directory = join(f.cwd, ".holyagent")
      const started = await Effect.runPromise(Deferred.make<void>())
      const operation = updateState(
        directory,
        () => Deferred.succeed(started, undefined).pipe(Effect.andThen(Effect.never)),
        {},
        undefined,
        { mode: "local" },
      ).pipe(Effect.provideService(WorkTree, f.cwd))
      const fiber = Effect.runFork(operation)
      await Effect.runPromise(Deferred.await(started))
      await Effect.runPromise(Fiber.interrupt(fiber))
      const snapshot = await Effect.runPromise(
        readState(directory).pipe(Effect.provideService(WorkTree, f.cwd)),
      )
      expect(snapshot.project.intents).toHaveLength(0)
      expect(await Bun.file(join(directory, "local", "lock")).exists()).toBe(false)
    } finally {
      await f.close()
    }
  })
  test.skipIf(process.platform === "win32")(
    "interrupting a Node subprocess kills its helper process group",
    async () => {
      const f = await fixture()
      try {
        const marker = join(f.cwd, "process.json")
        const script = `const fs=require("node:fs");const {spawn}=require("node:child_process");const child=spawn(process.execPath,["-e","setInterval(()=>{},1000)"],{stdio:"ignore"});fs.writeFileSync(process.argv[1],JSON.stringify({parent:process.pid,child:child.pid}));setInterval(()=>{},1000)`
        const env = Object.fromEntries(
          Object.entries(process.env).filter(
            (entry): entry is [string, string] => entry[1] !== undefined,
          ),
        )
        const fiber = Effect.runFork(spawn("node", ["-e", script, marker], { cwd: f.cwd, env }))
        for (let attempt = 0; attempt < 100 && !(await Bun.file(marker).exists()); attempt++)
          await Bun.sleep(20)
        const pids = JSON.parse(await readFile(marker, "utf8")) as { parent: number; child: number }
        expect(pids.parent).toBeGreaterThan(1)
        expect(pids.child).toBeGreaterThan(1)
        await Effect.runPromise(Fiber.interrupt(fiber))
        const alive = (pid: number) => {
          const result = spawnSync("ps", ["-o", "stat=", "-p", String(pid)], { encoding: "utf8" })
          const state = result.stdout.trim()
          return state !== "" && !state.startsWith("Z")
        }
        for (let attempt = 0; attempt < 100 && (alive(pids.parent) || alive(pids.child)); attempt++)
          await Bun.sleep(20)
        expect(alive(pids.parent)).toBe(false)
        expect(alive(pids.child)).toBe(false)
      } finally {
        await f.close()
      }
    },
  )
  const rejectLinkedTarget = async () => {
    const f = await fixture()
    const linked = `${f.cwd}-linked`
    try {
      const git = (...args: ReadonlyArray<string>) => {
        const result = spawnSync("git", args, {
          cwd: f.cwd,
          encoding: "utf8",
          env: { ...process.env, HOME: f.cwd },
        })
        if (result.status !== 0) throw new Error(result.stderr)
      }
      git("init", "-b", "main")
      git("config", "holyagent.stateMode", "branch")
      git("config", "user.name", "Fixture")
      git("config", "user.email", "fixture@example.test")
      git("commit", "--allow-empty", "-m", "fixture")
      git("worktree", "add", "-b", "fixture-linked", linked)
      await Effect.runPromise(intent.create(f.context, { objective: "Ownership fixture" }))
      const operational = (target: string) =>
        assignment.create(f.context, {
          roleTask: "Worker.implementation",
          objective: "Write",
          criteria: [{ text: "works", blocking: true, dimension: "behavior" }],
          operationalResources: [{ kind: "local-path", target }],
        })
      const result = await Effect.runPromiseExit(operational(join(linked, ".holyagent", "owned")))
      expect(result._tag).toBe("Failure")
      expect(await Effect.runPromise(assignment.list(f.context, {}))).toHaveLength(0)
      const inside = await Effect.runPromise(operational(join(linked, "owned.txt")))
      const started = await Effect.runPromise(assignment.start(f.context, { id: inside.id }))
      expect(started).toMatchObject({ state: "Running", specialist: { direct: true } })
    } finally {
      await rm(linked, { recursive: true, force: true })
      await f.close()
    }
  }
  // Creating a real linked worktree and exercising several Git-backed operations exceeds 5s on Windows.
  test(
    "direct ownership checks accept a linked worktree's files as a work location and reject its state folder",
    rejectLinkedTarget,
    process.platform === "win32" ? 30_000 : 5_000,
  )
  test("direct migration preserves legacy state and makes its records readable", async () => {
    const f = await fixture()
    try {
      const folder = join(f.cwd, ".holyclaude", "intents", "legacy-intent-0001")
      await mkdir(folder, { recursive: true })
      await writeFile(
        join(folder, "intent.json"),
        JSON.stringify({
          id: "intent-0001",
          objective: "Legacy objective",
          requirements: "legacy requirement",
          revision: 1,
          state: "open",
        }),
      )
      const dry = await Effect.runPromise(migrate(f.context, { dryRun: true }))
      expect(dry).toMatchObject({ dryRun: true, problems: [] })
      const moved = await Effect.runPromise(migrate(f.context, {}))
      expect(moved).toMatchObject({ migrated: true })
      expect((await Effect.runPromise(intent.list(f.context, {}))).intents[0]?.objective).toBe(
        "Legacy objective",
      )
      expect(await Bun.file(join(folder, "intent.json")).exists()).toBe(true)
    } finally {
      await f.close()
    }
  })
})
