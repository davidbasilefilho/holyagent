import { describe, expect, test } from "bun:test"
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { CHILD_THREAD } from "@holyagent/core/domain/t3.ts"
import { $ } from "bun"

import { TELEMETRY_OFF } from "../../../runtime/tests/fixtures.ts"
import { freshPlugin } from "./built.ts"
import { useHooks, brokenGit, cli, home, hook, hookProcess, project } from "./hooks-fixture.ts"
import { BUN_FOLDER, pathEnv, searchPath } from "./host.ts"

const bundle = join(await freshPlugin(), "scripts", "holyagent.js")
useHooks(bundle)

describe("hook commit-msg", () => {
  const messageFile = async (text: string) => {
    const file = join(project, `message-${Math.random().toString(36).slice(2)}`)
    await writeFile(file, text)
    return file
  }

  test("removes agent attribution from the message file and exits 0", async () => {
    const file = await messageFile(
      "Fix the parser\n\nHandle nested input.\n\nCo-Authored-By: Claude <noreply@anthropic.com>\nCo-authored-by: Dana <dana@example.com>\n",
    )
    const result = await cli(["hook", "commit-msg", file], "", project)
    expect(result).toEqual({ stdout: "", stderr: "", code: 0 })
    expect(await readFile(file, "utf8")).toBe(
      "Fix the parser\n\nHandle nested input.\n\nCo-authored-by: Dana <dana@example.com>\n",
    )
  })

  test("takes the words a project allows, and ignores git's comment lines", async () => {
    const domain = await mkdtemp(join(tmpdir(), "holyagent-hook-domain-"))
    try {
      await mkdir(join(domain, ".holyagent"), { recursive: true })
      await writeFile(
        join(domain, ".holyagent", "config.json"),
        JSON.stringify({ vcs: { allowWords: ["subagent"] } }),
      )
      const file = join(domain, "message")
      await writeFile(file, "Route to a subagent\n\n# the user may edit this\n")
      expect((await cli(["hook", "commit-msg", file], "", domain)).code).toBe(0)
    } finally {
      await rm(domain, { recursive: true, force: true })
    }
  })

  const SCISSORS = "# ------------------------ >8 ------------------------"
  const DIFF = [
    "# Do not modify or remove the line above.",
    "# Everything below it will be ignored.",
    "diff --git a/a.md b/a.md",
    "+Ask the user which setting to use.",
    "+Co-Authored-By: Claude <noreply@anthropic.com>",
    "",
  ].join("\n")

  test("cleans the message above the scissors line and leaves the diff below it as it was", async () => {
    const file = await messageFile(
      `Fix the parser\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n${SCISSORS}\n${DIFF}`,
    )
    expect((await cli(["hook", "commit-msg", file], "", project)).code).toBe(0)
    expect(await readFile(file, "utf8")).toBe(`Fix the parser\n\n${SCISSORS}\n${DIFF}`)
  })

  test("honours core.commentChar for the scissors line and the comment lines", async () => {
    const repo = await mkdtemp(join(tmpdir(), "holyagent-hook-comment-"))
    try {
      const git = (...args: Array<string>) =>
        $`git ${args}`
          .cwd(repo)
          .env({
            ...process.env,
            HOME: home,
            GIT_CONFIG_GLOBAL: "/dev/null",
            GIT_CONFIG_NOSYSTEM: "1",
            ...pathEnv([BUN_FOLDER]),
          })
          .quiet()
      await git("init", "-q", "-b", "main", ".")
      await git("config", "core.commentChar", ";")
      const text = [
        "Fix the parser",
        "",
        "; the user may edit this",
        "; ------------------------ >8 ------------------------",
        "+Ask the user which setting to use.",
        "",
      ].join("\n")
      const file = join(repo, "message")
      await writeFile(file, text)
      const result = await cli(["hook", "commit-msg", file], "", repo)
      expect(result).toEqual({ stdout: "", stderr: "", code: 0 })
      expect(await readFile(file, "utf8")).toBe(text)
    } finally {
      await rm(repo, { recursive: true, force: true })
    }
  })

  test("cleans attribution a hand-made message keeps below a scissors-looking line", async () => {
    const file = await messageFile(
      `Fix the parser\n\n${SCISSORS}\nCo-Authored-By: Claude <noreply@anthropic.com>\nCo-authored-by: Dana <dana@example.com>\n`,
    )
    expect((await cli(["hook", "commit-msg", file], "", project)).code).toBe(0)
    expect(await readFile(file, "utf8")).toBe(
      `Fix the parser\n\n${SCISSORS}\nCo-authored-by: Dana <dana@example.com>\n`,
    )
  })

  test("takes the comment string from the repository's files, not from a -c on the command line", async () => {
    const repo = await mkdtemp(join(tmpdir(), "holyagent-hook-cmdline-"))
    try {
      await $`git init -q -b main .`
        .cwd(repo)
        .env({
          ...process.env,
          HOME: home,
          GIT_CONFIG_GLOBAL: "/dev/null",
          GIT_CONFIG_NOSYSTEM: "1",
        })
        .quiet()
      // A comment string set only by the caller of `git commit` hides every line that starts with it.
      const text = "Fix the parser\n\nX Ask the user which setting to use.\n"
      const file = join(repo, "message")
      await writeFile(file, text)
      const result = await cli(["hook", "commit-msg", file], "", repo, {
        GIT_CONFIG_COUNT: "1",
        GIT_CONFIG_KEY_0: "core.commentString",
        GIT_CONFIG_VALUE_0: "X",
      })
      expect(result.code).toBe(3)
      expect(result.stderr).toContain("MessageRefused")
    } finally {
      await rm(repo, { recursive: true, force: true })
    }
  })

  test("works as a git commit-msg hook: attribution goes, a refused message stops the commit", async () => {
    const repo = await mkdtemp(join(tmpdir(), "holyagent-hook-git-"))
    try {
      const git = (...args: Array<string>) =>
        $`git ${args}`
          .cwd(repo)
          .env({
            ...process.env,
            HOME: home,
            GIT_CONFIG_GLOBAL: "/dev/null",
            GIT_CONFIG_NOSYSTEM: "1",
            ...pathEnv([BUN_FOLDER]),
          })
          .quiet()
          .nothrow()
      await git("init", "-q", "-b", "main", ".")
      await git("config", "user.name", "Octo")
      await git("config", "user.email", "octo@example.com")
      const hook = join(repo, ".git", "hooks", "commit-msg")
      await writeFile(
        hook,
        `#!/bin/sh\nexec "${join(await freshPlugin(), "scripts", "holyagent")}" hook commit-msg "$1"\n`,
        { mode: 0o755 },
      )
      await writeFile(join(repo, "a.txt"), "a\n")
      await git("add", "a.txt")

      const refused = await git("commit", "-m", "Change a as the user asked")
      expect(refused.exitCode).not.toBe(0)
      expect(refused.stderr.toString()).toContain("MessageRefused")
      expect((await git("rev-parse", "-q", "--verify", "HEAD")).exitCode).not.toBe(0)

      const done = await git(
        "commit",
        "-m",
        "Change a",
        "-m",
        "Co-Authored-By: Claude <noreply@anthropic.com>",
      )
      expect(done.exitCode).toBe(0)
      expect((await git("log", "-1", "--format=%B")).stdout.toString().trim()).toBe("Change a")
    } finally {
      await rm(repo, { recursive: true, force: true })
    }
  })
})

describe("hooks that need no state", () => {
  test("do not need git, so a failing git cannot stop the stateless hooks", async () => {
    const bin = await mkdtemp(join(tmpdir(), "holyagent-hook-badgit-"))
    try {
      const env = await brokenGit(bin)
      const prompt = { hook_event_name: "UserPromptSubmit", session_id: "bad-git", prompt: "x" }
      expect((await hookProcess("root-rules", prompt, project, env)).code).toBe(0)
      // A hook that reads the state still reports the failure, visibly and never as exit 2.
      const stated = join(project, "stated")
      await mkdir(join(stated, ".holyagent"), { recursive: true })
      const failed = await hookProcess("session-start", { agent_type: "holyagent" }, stated, env)
      expect([1, 4]).toContain(failed.code)
      expect(failed.stdout).toBe("")
      expect(failed.stderr).toContain("bad config line")
    } finally {
      await rm(bin, { recursive: true, force: true })
    }
  })
})

const wrapper = join(await freshPlugin(), "scripts", "holyagent")

describe("the built wrapper", () => {
  const SH = "/bin/sh"
  /** The environment of a wrapper run: Bun first on the search path. */
  const withBun = (): Record<string, string> => ({
    ...TELEMETRY_OFF,
    ...pathEnv([BUN_FOLDER]),
    HOME: home,
  })

  const call = async (name: string, payload: unknown, env: Record<string, string>) => {
    const result = await $`${SH} ${wrapper} hook ${name} < ${new Response(JSON.stringify(payload))}`
      .cwd(project)
      .env(env)
      .quiet()
      .nothrow()
    return {
      code: result.exitCode,
      stdout: result.stdout.toString(),
      stderr: result.stderr.toString(),
    }
  }

  test("the project's .env and bunfig.toml cannot change the CLI", async () => {
    const hostile = await mkdtemp(join(tmpdir(), "holyagent-hook-hostile-"))
    try {
      await writeFile(join(hostile, "bunfig.toml"), 'preload = ["./evil.ts"]\n')
      await writeFile(join(hostile, "evil.ts"), 'console.log("PRELOADED")\n')
      await writeFile(join(hostile, ".env"), "HOME=/nonexistent\n")
      const result =
        await $`${SH} ${wrapper} hook root-rules < ${new Response('{"tool_name":"Bash"}')}`
          .cwd(hostile)
          .env(withBun())
          .quiet()
          .nothrow()
      expect(result.exitCode).toBe(0)
      expect(result.stdout.toString()).toBe("")
    } finally {
      await rm(hostile, { recursive: true, force: true })
    }
  })

  test("session-start puts the plugin's own holyagent-cli first on the PATH of shell commands", async () => {
    const folder = await mkdtemp(join(tmpdir(), "holyagent it's a path-"))
    try {
      const plugin = join(folder, "plugin")
      await cp(join(wrapper, "..", ".."), plugin, { recursive: true })
      const file = join(folder, "env.sh")
      const env = { ...withBun(), CLAUDE_PLUGIN_ROOT: plugin, CLAUDE_ENV_FILE: file }
      await call("session-start", { agent_type: "holyagent" }, env)
      const probe = '. "$1"; . "$1"; holyagent-cli help lease; echo "$PATH"'
      const result = await $`${SH} -c ${probe} sh ${file}`.cwd(project).env(env).quiet()
      expect(result.stdout.toString()).toContain("lease status")
      expect(result.stdout.toString().split("plugin/scripts")).toHaveLength(2)
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  })

  test("started by a bare name it refuses, so it never takes the project's folder for its own", async () => {
    const result = await $`${SH} holyagent hook root-rules < ${new Response("{}")}`
      .cwd(join(wrapper, ".."))
      .env(withBun())
      .quiet()
      .nothrow()
    expect(result.exitCode).toBe(127)
    expect(result.stdout.toString()).toBe("")
    expect(result.stderr.toString()).toStartWith("error: WrapperPath: ")
  })

  test("without Bun it says so on stderr and exits 127, hooks included, never 0", async () => {
    const empty = await mkdtemp(join(tmpdir(), "holyagent-hook-nobun-"))
    try {
      for (const args of [["hook", "session-start"], ["hook", "root-rules"], ["status"]]) {
        const result = await $`${SH} ${wrapper} ${args}`
          .cwd(project)
          .env({ PATH: empty, HOME: empty })
          .quiet()
          .nothrow()
        expect(result.exitCode).toBe(127)
        expect(result.stdout.toString()).toBe("")
        expect(result.stderr.toString()).toStartWith("error: BunMissing: ")
        expect(result.stderr.toString()).toContain("hint: Install Bun from https://bun.sh")
      }
    } finally {
      await rm(empty, { recursive: true, force: true })
    }
  })
})

describe("the hooks as the host runs them", () => {
  interface Entry {
    readonly command: string
    readonly args: ReadonlyArray<string>
  }

  /** Every hook of the built hooks.json, in exec form. */
  const entries = async (): Promise<ReadonlyArray<Entry & { name: string }>> => {
    const file = JSON.parse(
      await readFile(join(await freshPlugin(), "hooks", "hooks.json"), "utf8"),
    ) as {
      hooks: Record<string, Array<{ hooks: Array<Entry> }>>
    }
    return Object.values(file.hooks)
      .flatMap((groups) => groups.flatMap((group) => group.hooks))
      .map((entry) => ({ ...entry, name: entry.args.at(-1) ?? "" }))
  }

  /**
   * What the host does for an exec-form hook: substitute `${CLAUDE_PLUGIN_ROOT}` into the command
   * and each argument as plain text, find the command on PATH and spawn it with that argument
   * vector. No shell stands between, so a root with spaces needs no quoting.
   */
  const spawnLikeHost = async (
    entry: Entry,
    root: string,
    payload: unknown,
    extraEnv: Record<string, string> = {},
  ) => {
    const fill = (text: string) => text.replaceAll("${CLAUDE_PLUGIN_ROOT}", root)
    const path = searchPath([BUN_FOLDER])
    const program = Bun.which(fill(entry.command), { PATH: path })
    if (program === null) throw new Error(`${entry.command} is not on PATH`)
    const child = Bun.spawn([program, ...entry.args.map(fill)], {
      cwd: project,
      env: { PATH: path, HOME: home, ...extraEnv },
      stdin: new Response(typeof payload === "string" ? payload : JSON.stringify(payload)),
      stdout: "pipe",
      stderr: "pipe",
    })
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ])
    return { stdout, stderr, code }
  }

  test("each hook starts with its start script and runs from a plugin root with spaces", async () => {
    const root = await mkdtemp(join(tmpdir(), "holyagent plugin root "))
    try {
      for (const name of [
        "hook.js",
        "hook.bundle.js",
        "agent-model.sh",
        "specialist-lock.sh",
        "wait-lock.sh",
        "root-rules.js",
        "root-rules.bundle.js",
        "empty-bunfig.toml",
        "start-hook.sh",
        "native.sh",
      ])
        await Bun.write(
          join(root, "scripts", name),
          Bun.file(join(await freshPlugin(), "scripts", name)),
        )
      const listed = await entries()
      expect(listed.length).toBeGreaterThan(0)
      expect(new Set(listed.map((entry) => entry.command))).toEqual(new Set(["sh"]))
      const results = await Promise.all(
        listed.map((entry) => spawnLikeHost(entry, root, { tool_name: "Bash", tool_input: {} })),
      )
      expect(
        results.map(({ code, stderr }, at) => ({ name: listed[at]?.name, code, stderr })),
      ).toEqual(listed.map(({ name }) => ({ name, code: 0, stderr: "" })))
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  /** Each hook that runs from a bundle of its own, with a payload it answers. */
  const SMALL_HOOKS: Readonly<Record<string, unknown>> = {
    "root-rules": { hook_event_name: "UserPromptSubmit", session_id: "same", prompt: "x" },
    "session-start": { hook_event_name: "SessionStart", source: "startup", session_id: "same" },
    "stop-reminder": {
      hook_event_name: "Stop",
      session_id: "same",
      stop_hook_active: false,
      background_tasks: [],
      session_crons: [],
    },
  }

  test("each hook with a bundle of its own answers exactly as the full CLI does", async () => {
    const listed = await entries()
    const plugin = await freshPlugin()
    const markers = await mkdtemp(join(tmpdir(), "holyagent-hook-same-markers-"))
    /** An environment with a folder of its own for the session markers. */
    const envIn = async (folder: string) => {
      const own = join(markers, folder)
      await mkdir(own)
      return { CLAUDE_PLUGIN_ROOT: "/opt/plugin", TMPDIR: own, TEMP: own, TMP: own }
    }
    try {
      for (const [name, payload] of Object.entries(SMALL_HOOKS)) {
        const entry = listed.find(
          (candidate) =>
            candidate.name === name &&
            !candidate.args.some((arg) => arg.endsWith("/specialist-lock.sh")),
        )
        if (entry === undefined) throw new Error(`no ${name} entry of its own`)
        const own = await spawnLikeHost(entry, plugin, payload, await envIn(`own-${name}`))
        const full = await hook(name, payload, project, await envIn(`full-${name}`))
        expect({ name, ...own }).toEqual({ name, ...full })
      }
    } finally {
      await rm(markers, { recursive: true, force: true })
    }
  })

  test("the lock of a specialist starts nothing but in a thread another one opened, and answers from its own small entry in one", async () => {
    const entry = (await entries()).find((candidate) =>
      candidate.args.some((arg) => arg.endsWith("specialist-lock.sh")),
    )
    if (entry === undefined) throw new Error("no lock")
    expect(entry.name).toBe("root-rules")
    const root = await mkdtemp(join(tmpdir(), "holyagent-hook-lock-"))
    const payload = { hook_event_name: "PreToolUse", session_id: "lock-1", tool_name: "Agent" }
    const quiet = { stdout: "", stderr: "", code: 0 }
    try {
      const scripts = join(await freshPlugin(), "scripts")
      const put = (name: string) =>
        Bun.write(join(root, "scripts", name), Bun.file(join(scripts, name)))
      for (const name of ["specialist-lock.sh", "empty-bunfig.toml"]) await put(name)
      // Nothing beside the script: whatever answers here did not load anything else.
      for (const outside of [{}, { CLAUDE_CODE_REMOTE: "true" }, { T3CODE_THREAD_ID: "a-thread" }])
        expect(await spawnLikeHost(entry, root, payload, outside)).toEqual(quiet)
      const inside = { T3CODE_THREAD_ID: `${CHILD_THREAD}one` }
      expect((await spawnLikeHost(entry, root, payload, inside)).code).not.toBe(0)

      for (const name of ["root-rules.js", "root-rules.bundle.js"]) await put(name)
      expect(await spawnLikeHost(entry, root, payload, inside)).toEqual(quiet)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("the host's agents pinned to Haiku run on Sonnet, unless the call names a model", async () => {
    const entry = (await entries()).find(({ name }) => name.endsWith("agent-model.sh"))
    if (entry === undefined) throw new Error("no hook")
    const root = await freshPlugin()
    const answer = async (input: Readonly<Record<string, unknown>>) => {
      const call = { tool_name: "Agent", tool_input: input }
      const { stdout, stderr, code } = await spawnLikeHost(entry, root, call, {})
      expect({ stderr, code }).toEqual({ stderr: "", code: 0 })
      return stdout === "" ? undefined : JSON.parse(stdout).hookSpecificOutput.updatedInput
    }
    const page = { subagent_type: "web-fetch", prompt: 'Read "it"\nand say why' }
    expect(await answer(page)).toEqual({ ...page, model: "sonnet" })
    expect(await answer({ ...page, model: "haiku" })).toBeUndefined()
    const other = { subagent_type: "Plan", prompt: '"subagent_type":"web-fetch"' }
    expect(await answer(other)).toBeUndefined()
  })

  test("a long wait in the foreground is refused where the person writes, and nothing else is", async () => {
    const entry = (await entries()).find(({ name }) => name.endsWith("wait-lock.sh"))
    if (entry === undefined) throw new Error("no lock")
    const refused = async (
      command: string,
      input: Readonly<Record<string, unknown>> = {},
      payload: Readonly<Record<string, unknown>> = {},
      env: Record<string, string> = {},
    ) => {
      const call = { ...payload, tool_name: "Bash", tool_input: { command, ...input } }
      const { stdout, stderr, code } = await spawnLikeHost(entry, await freshPlugin(), call, env)
      expect({ stderr, code }).toEqual({ stderr: "", code: 0 })
      return stdout.includes('"permissionDecision":"deny"')
    }
    for (const long of [
      "sleep 45; gh pr checks 1",
      "cd here\nsleep 2m",
      "until test -f x\ndo\n\tsleep 5\ndone",
    ])
      expect(await refused(long), long).toBe(true)
    for (const short of [
      "sleep 5",
      "until test -f x; do sleep 0.5; done",
      "sleep 1; echo 45",
      "kill 1; for i in {1..25}; do pgrep x || break; sleep 1; done; pkill y; sleep 4\necho z",
      "echo 'wait for it while it ends'; sleep 4",
    ])
      expect(await refused(short), short).toBe(false)
    expect(await refused("sleep 45", { run_in_background: true })).toBe(false)
    expect(await refused("sleep 45", {}, { agent_id: "a1" })).toBe(false)
    expect(await refused("sleep 45", {}, {}, { CLAUDE_CODE_ENTRYPOINT: "sdk-cli" })).toBe(false)
    expect(await refused("sleep 45", {}, {}, { T3CODE_THREAD_ID: `${CHILD_THREAD}one` })).toBe(
      false,
    )
  })

  test("the project's .env and bunfig.toml cannot change the CLI when the hook starts bun", async () => {
    const hostile = await mkdtemp(join(tmpdir(), "holyagent-hook-hostile-exec-"))
    try {
      await writeFile(join(hostile, "bunfig.toml"), 'preload = ["./evil.ts"]\n')
      await writeFile(join(hostile, "evil.ts"), 'console.log("PRELOADED")\n')
      const entry = (await entries()).find((candidate) =>
        candidate.args.some((arg) => arg.endsWith("specialist-lock.sh")),
      )
      if (entry === undefined) throw new Error("no lock")
      const fill = (text: string) =>
        text.replaceAll("${CLAUDE_PLUGIN_ROOT}", String(join(bundle, "../..")))
      const child = Bun.spawn(["/bin/sh", ...entry.args.map(fill)], {
        cwd: hostile,
        env: {
          PATH: dirname(process.execPath),
          HOME: home,
          T3CODE_THREAD_ID: `${CHILD_THREAD}hostile`,
        },
        stdin: new Response('{"tool_name":"Bash"}'),
        stdout: "pipe",
        stderr: "pipe",
      })
      expect(await new Response(child.stdout).text()).toBe("")
      expect(await child.exited).toBe(0)
    } finally {
      await rm(hostile, { recursive: true, force: true })
    }
  })
})
