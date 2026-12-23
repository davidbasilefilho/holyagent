import { describe, expect, spyOn, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import { delimiter, join } from "node:path"

import { toPosix } from "@holyagent/core/domain/paths.ts"
import {
  fetchEnvironment,
  fetchRemoteBranch,
  killGroup,
  releaseGroup,
} from "@holyagent/core/state/tree.ts"
import { $ } from "bun"
import { Effect, Exit } from "effect"

import {
  cloneOf,
  createIntent,
  holy,
  published,
  seeded,
  STATE,
  useStateRepos,
} from "./state-branch-fixture.ts"
import { fakeGitHub, GIT_ENV, put, scratch, sh, toon, vcs } from "./vcs-fixtures.ts"

useStateRepos()

describe("a state branch the remote has", () => {
  test("the state worktree is made from origin/holyagent/state", async () => {
    const { remote, intent } = await published()
    const second = await cloneOf(remote)
    expect(await sh(second, ["git", "branch", "--list", STATE])).toBe("")

    const listed = toon(await holy(second, ["intent", "list"])) as {
      intents: Array<{ id: string }>
    }

    expect(listed.intents.map((row) => row.id)).toEqual([intent])
    expect(await sh(second, ["git", "rev-parse", STATE])).toBe(
      await sh(remote, ["git", "rev-parse", STATE]),
    )
    expect((await sh(second, ["git", "config", `branch.${STATE}.remote`])).trim()).toBe("origin")
  })

  test("is fetched from origin when the clone has no remote-tracking ref for it", async () => {
    const { remote, intent } = await published()
    const second = await cloneOf(remote)
    await sh(second, ["git", "update-ref", "-d", `refs/remotes/origin/${STATE}`])
    expect(await sh(second, ["git", "branch", "--all", "--list", `*${STATE}`])).toBe("")

    const added = await createIntent(second, "Ship the printer")
    const listed = toon(await holy(second, ["intent", "list"])) as {
      intents: Array<{ id: string }>
    }

    expect(listed.intents.map((row) => row.id).toSorted()).toEqual([added, intent].toSorted())
    await sh(second, [
      "git",
      "merge-base",
      "--is-ancestor",
      (await sh(remote, ["git", "rev-parse", STATE])).trim(),
      STATE,
    ])
    expect((await sh(second, ["git", "config", `branch.${STATE}.remote`])).trim()).toBe("origin")
  })
})

describe("the fetch of the remote state branch", () => {
  /**
   * A clone whose origin is an ssh URL and whose `ssh` is a script that logs how it was called (its
   * arguments and the askpass variables) and then runs `behavior`, so nothing leaves the machine.
   */
  const overSsh = async (behavior: string) => {
    const { dir } = await seeded.create()
    // Even if ssh lookup fails, the fallback cannot reach an external host.
    await sh(dir, ["git", "remote", "add", "origin", "ssh://git@127.0.0.1:1/octo/project.git"])
    const bin = await scratch("holyagent-bin-")
    // Git runs the ssh command through a POSIX shell, where a backslash escapes the next character,
    // so the paths in the command and in the script are written the way git prints them.
    const log = toPosix(join(bin, "ssh.log"))
    const script = toPosix(join(bin, "ssh"))
    await writeFile(
      script,
      `#!/bin/sh\necho "args: $*" >> "${log}"\necho "askpass: [${"$"}{SSH_ASKPASS-unset}] [${"$"}{SSH_ASKPASS_REQUIRE-unset}] [${"$"}{GIT_ASKPASS-unset}]" >> "${log}"\n${behavior}\n`,
      { mode: 0o755 },
    )
    const logged = async () => ((await Bun.file(log).exists()) ? await Bun.file(log).text() : "")
    const path = `${bin}${delimiter}${process.env["PATH"] ?? process.env["Path"] ?? ""}`
    // Windows can inherit Path and PATH as separate object keys; Git may read either one.
    const env = { PATH: path, ...(process.platform === "win32" ? { Path: path } : {}) }
    return { dir, bin, script, env, logged }
  }

  /** Git for Windows may resolve its bundled ssh before the fixture's PATH entry. */
  const fixtureSsh = async (behavior: string) => {
    const fixture = await overSsh(behavior)
    if (process.platform === "win32") {
      // Set the Git config, not GIT_SSH_COMMAND: fetch must still append its own safety options.
      await sh(fixture.dir, ["git", "config", "core.sshCommand", `"${fixture.script}"`])
    }
    return fixture
  }

  /** Runs the fetch alone, which "ssh runs in batch mode" runs through a command. */
  const fetched = (dir: string, env: Record<string, string> = {}) =>
    Effect.runPromise(fetchRemoteBranch(dir, { ...GIT_ENV, ...env }, STATE))

  test("the default ssh environment is non-interactive", () => {
    const env = fetchEnvironment(
      {
        ...GIT_ENV,
        GIT_SSH: undefined,
        GIT_SSH_COMMAND: undefined,
        SSH_ASKPASS: "/bin/false",
        SSH_ASKPASS_REQUIRE: "force",
        GIT_ASKPASS: "/bin/false",
      },
      undefined,
    )

    expect(env.GIT_SSH_COMMAND).toBe("ssh -o BatchMode=yes -o ConnectTimeout=5")
    expect(env.SSH_ASKPASS).toBeUndefined()
    expect(env.SSH_ASKPASS_REQUIRE).toBeUndefined()
    expect(env.GIT_ASKPASS).toBe("")
    expect(env.GIT_TERMINAL_PROMPT).toBe("0")
    expect(env.GCM_INTERACTIVE).toBe("never")
  })

  test("ssh runs in batch mode with a connect timeout and no askpass program", async () => {
    const { dir, env, logged } = await fixtureSsh("exit 255")

    toon(
      await vcs(
        dir,
        ["intent", "create"],
        fakeGitHub().layer,
        { objective: "Ship the parser" },
        {
          ...env,
          SSH_ASKPASS: "/bin/false",
          SSH_ASKPASS_REQUIRE: "force",
          GIT_ASKPASS: "/bin/false",
        },
      ),
    )

    const log = await logged()
    expect(log).toContain("BatchMode=yes")
    expect(log).toContain("ConnectTimeout=5")
    expect(log).toContain("askpass: [unset] [unset] []")
    // An unreachable remote still leaves a working state branch.
    expect((await sh(dir, ["git", "rev-parse", "--verify", STATE])).trim()).not.toBe("")
  })

  test("an ssh command the user chose is kept", async () => {
    const { dir, script, logged } = await overSsh("exit 255")

    await fetched(dir, { GIT_SSH_COMMAND: `${script} -o Chosen=yes` })

    const log = await logged()
    expect(log).toContain("Chosen=yes")
    expect(log).not.toContain("BatchMode")
  })

  test("a configured core.sshCommand is still used, in batch mode with a connect timeout", async () => {
    const { dir, script, logged } = await overSsh("exit 255")
    await sh(dir, ["git", "config", "core.sshCommand", `${script} -o Configured=yes`])

    await fetched(dir)

    const log = await logged()
    expect(log).toContain("Configured=yes")
    expect(log).toContain("BatchMode=yes")
    expect(log).toContain("ConnectTimeout=")
  })

  test("a configured core.sshCommand wins over GIT_SSH, so it gets the batch options too", async () => {
    const { dir, script, logged } = await overSsh("exit 255")
    await sh(dir, ["git", "config", "core.sshCommand", `${script} -o Configured=yes`])

    await fetched(dir, { GIT_SSH: join(dir, "not-used-ssh") })

    const log = await logged()
    expect(log).toContain("Configured=yes")
    expect(log).toContain("BatchMode=yes")
    expect(log).toContain("ConnectTimeout=")
  })

  test("the credential helpers the user configured still answer an https remote", async () => {
    const { dir } = await seeded.create()
    const bin = await scratch("holyagent-bin-")
    const log = toPosix(join(bin, "helper.log"))
    const helper = toPosix(join(bin, "helper.sh"))
    await writeFile(helper, `#!/bin/sh\necho "$1" >> "${log}"\n`, { mode: 0o755 })
    // A server that demands credentials, so git asks its helper for them.
    const server = Bun.serve({
      port: 0,
      fetch: () =>
        new Response("denied", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="x"' } }),
    })
    try {
      await sh(dir, [
        "git",
        "remote",
        "add",
        "origin",
        `http://127.0.0.1:${server.port}/octo/p.git`,
      ])
      await sh(dir, ["git", "config", "credential.helper", helper])

      // 127.0.0.1 and a longer timeout than the default: on Windows, `localhost` and a slow git
      // start can spend the default 8 s before git asks its helper, which is what this checks.
      const found = await Effect.runPromise(fetchRemoteBranch(dir, GIT_ENV, STATE, 30_000))

      expect(found).toBe(false)
      expect(await Bun.file(log).text()).toContain("get")
    } finally {
      await server.stop(true)
    }
  })

  test("a fetch that hangs is killed at its timeout and counts as no remote branch", async () => {
    const { dir, script } = await overSsh("sleep 5")
    const started = Date.now()

    const found = await Effect.runPromise(
      fetchRemoteBranch(dir, { ...GIT_ENV, GIT_SSH_COMMAND: script }, STATE, 300),
    )

    expect(found).toBe(false)
    expect(Date.now() - started).toBeLessThan(4000)
  })

  describe("the group kill", () => {
    /** Runs `body` with `process.kill` recorded instead of sent. */
    const recording = async (body: () => Promise<void>) => {
      const calls: Array<[number, string | number | undefined]> = []
      const spy = spyOn(process, "kill").mockImplementation((pid, signal) => {
        calls.push([pid, signal])
        return true
      })
      try {
        await body()
      } finally {
        spy.mockRestore()
      }
      return calls
    }
    const kill = () => {}
    const failed = Exit.fail("interrupted")

    test("never signals a pid of 1 or less, which would reach every process or none", async () => {
      const calls = await recording(async () => {
        for (const pid of [1, 0, -1, -7, 1.5, Number.NaN, undefined as unknown as number])
          await Effect.runPromise(killGroup({ pid, kill }, "linux"))
      })

      expect(calls).toEqual([])
    })

    test("signals the group of a child with a real pid", async () => {
      const calls = await recording(() =>
        Effect.runPromise(killGroup({ pid: 4242, kill }, "linux")),
      )

      expect(calls).toEqual([[-4242, "SIGKILL"]])
    })

    test("a failed use kills the group of a running child but not of one that already exited", async () => {
      const calls = await recording(async () => {
        await Effect.runPromise(releaseGroup({ pid: 4242, kill, exitCode: null }, failed, "linux"))
        await Effect.runPromise(releaseGroup({ pid: 4343, kill, exitCode: 0 }, failed, "linux"))
        await Effect.runPromise(releaseGroup({ pid: 4444, kill, exitCode: 128 }, failed, "linux"))
        await Effect.runPromise(
          releaseGroup({ pid: 4545, kill, exitCode: null }, Exit.succeed(0), "linux"),
        )
      })

      expect(calls).toEqual([[-4242, "SIGKILL"]])
    })

    test("on Windows, which has no process groups, the child is killed itself and no group is signalled", async () => {
      const killed: Array<string | number | undefined> = []
      // A pid no process has, so the tree kill that Windows runs first reaches nothing real.
      const child = {
        pid: 2_000_000_000,
        kill: (signal?: string | number) => void killed.push(signal),
      }

      const calls = await recording(() => Effect.runPromise(killGroup(child, "win32")))

      expect(calls).toEqual([])
      expect(killed).toEqual(["SIGKILL"])
    })

    test.skipIf(process.platform === "win32")(
      "on Windows the tree kill runs the system taskkill.exe, never a taskkill found by name",
      async () => {
        const dir = await scratch("holyagent-taskkill-")
        const marker = join(dir, "ran")
        const planted = join(dir, "taskkill")
        await Bun.write(planted, `#!/bin/sh\ntouch "${marker}"\n`)
        await $`chmod +x ${planted}`
        const saved = process.env["PATH"]
        process.env["PATH"] = `${dir}:${saved ?? ""}`
        try {
          await Effect.runPromise(killGroup({ pid: 2_000_000_000, kill: () => undefined }, "win32"))
        } finally {
          process.env["PATH"] = saved
        }

        expect(await Bun.file(marker).exists()).toBe(false)
      },
    )
  })

  test("a fetch killed at its timeout leaves no helper process running", async () => {
    const pidFile = toPosix(join(await scratch("holyagent-pid-"), "helper.pid"))
    // The helper stands for an ssh or credential helper that git started and then hangs on.
    const { dir, script } = await overSsh(`sleep 30 &\necho $! > "${pidFile}"\nwait`)

    const found = await Effect.runPromise(
      fetchRemoteBranch(dir, { ...GIT_ENV, GIT_SSH_COMMAND: script }, STATE, 1500),
    )

    expect(found).toBe(false)
    const pid = Number((await Bun.file(pidFile).text()).trim())
    expect(pid).toBeGreaterThan(1)
    // A killed process nobody reaps stays a zombie (state Z) until its parent does; it runs no code.
    const alive = async () => {
      for (let attempt = 0; attempt < 20; attempt++) {
        const state = (await $`ps -o stat= -p ${pid}`.quiet().nothrow().text()).trim()
        if (state === "" || state.startsWith("Z")) return false
        await Bun.sleep(50)
      }
      return true
    }
    expect(await alive()).toBe(false)
  })

  test("a hook makes no network call, and the next command fetches", async () => {
    const { dir, env: pathEnv, logged } = await fixtureSsh("exit 255")
    const env = {
      ...pathEnv,
      SSH_ASKPASS: "/bin/false",
      SSH_ASKPASS_REQUIRE: "force",
      GIT_ASKPASS: "/bin/false",
    }
    // A work tree that already holds state is a project that keeps state, which makes the state worktree.
    await put(dir, { ".holyagent/local/note.json": "{}\n" })
    const payload = { hook_event_name: "SessionStart", source: "startup" }

    const hooked = await vcs(dir, ["hook", "session-start"], fakeGitHub().layer, payload, env)

    expect(hooked.stderr).toBe("")
    expect(await logged()).toBe("")
    expect(await sh(dir, ["git", "branch", "--list", STATE])).toBe("")

    toon(await vcs(dir, ["intent", "list"], fakeGitHub().layer, undefined, env))

    const log = await logged()
    expect(log).toContain("BatchMode=yes")
    expect(log).toContain("ConnectTimeout=5")
    expect(log).toContain("askpass: [unset] [unset] []")
  })
})
