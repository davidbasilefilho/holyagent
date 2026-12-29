import { describe, expect, test } from "bun:test"
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { CHILD_THREAD } from "@holyagent/core/domain/t3.ts"
import { $ } from "bun"

import { toPosix } from "../../../core/src/domain/paths.ts"
import { TELEMETRY_OFF } from "../../../runtime/tests/fixtures.ts"
import { freshPlugin } from "./built.ts"
import {
  useHooks,
  ALLOWED_SCRIPT,
  GOOD,
  addedContext,
  additionalOf,
  brokenGit,
  cli,
  home,
  hook,
  hookProcess,
  inlineRun,
  nothing,
  preToolUse,
  project,
  script,
  start,
} from "./hooks-fixture.ts"
import { BUN_FOLDER, hostMatches, pathEnv, searchPath } from "./host.ts"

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
        // Git runs the hook with its own sh, which takes the wrapper's path as `$0`: with `/` only.
        `#!/bin/sh\nexec "${toPosix(join(await freshPlugin(), "scripts", "holyagent"))}" hook commit-msg "$1"\n`,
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

/** Characters that JavaScript reads as whitespace or a line end, and that are not ASCII. */
const LOOKALIKES = [0x00a0, 0x1680, 0x2003, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff]

describe("hook workflow", () => {
  const ALLOW = { stdout: preToolUse("allow"), stderr: "", code: 0 }

  /** Fails with the scripts of the list the hook allows; it must say nothing for each. */
  const expectAsked = async (scripts: ReadonlyArray<string>) => {
    const allowed: Array<string> = []
    for (const text of scripts) {
      const result = await hook("workflow", inlineRun(text))
      if (result.stdout !== "" || result.stderr !== "" || result.code !== 0) allowed.push(text)
    }
    expect(allowed).toEqual([])
  }
  /** The same for lines that stand beside a call the hook would allow. */
  const expectAskedBeside = (lines: ReadonlyArray<string>) =>
    expectAsked(lines.map((line) => script(GOOD, line)))

  // Each is ordinary script a workflow is written with, so a refusal stops the person to ask.
  test("allows the scripts a workflow needs when every agent is a specialist", async () => {
    const scripts = [
      ALLOWED_SCRIPT,
      script(
        "phase('Write')",
        "const [first, ...others] = args.entries",
        "const { id: firstId, prompt = 'p', ...rest } = first",
        "log(`writing ${firstId} of ${args.entries.length}, budget ${budget.remaining()} of ${budget.total}`, rest)",
        "const written = await parallel(others.map((entry) => () => agent(entry.prompt, { agentType: 'holyagent:default-writer', label: entry.id, phase: 'Write' })))",
        "const checked = await pipeline(written, async (report, at) => {",
        "  const text = String(report ?? '').trim()",
        "  if (text === '') return null",
        "  return await agent(text, { \"agentType\": 'holyagent:default-reader', model: 'sonnet', effort: 'high', })",
        "})",
        "return { checked, n: Math.max(1, Number(1.5e3) + parseInt('2', 10)), json: JSON.stringify(others) }",
      ),
      script(
        "// agent('p', { agentType: 'other' }) and eval(this)",
        "const note = \"agent('p'); workflow('x'); eval café\"",
        "const fetchCount = 4 / 2 + 0x1f + 1_000",
        "const entry = { id: 1, agent: 'x' }",
        GOOD,
      ),
      script(
        "const total = size(args)",
        "function size(value) { const total = JSON.stringify(value).length; return total }",
        "try { log(size(1)) } catch (error) { log(error.message) } finally { log('done') }",
        "for (let k = 0; k < 3; k++) { if (k === 2) continue; if (k > 5) break }",
        "switch (total) { case 1: log('one'); break; default: log(total > 1 ? 'many' : 'none') }",
        "log(args?.entries, args.entries[0], [3, 1].sort((a, b) => a - b).reduce((sum, x) => sum + x, 0))",
        GOOD,
      ),
      script(
        "const state = { count: 0, seen: [] }",
        "const result = await agent('p', { agentType: 'holyagent:default-reader' })",
        "state.count += 1",
        "state.seen.push(args.entries[0])",
        "result.note = 'x'",
        "function bump() { state.count = state.count + 1 }",
        "bump()",
      ),
      `export const meta = { name: "w", description: "d", phases: [{ title: "Write", model: "sonnet" }], whenToUse: "x" }\n${GOOD}`,
    ]
    for (const text of scripts) expect(await hook("workflow", inlineRun(text))).toEqual(ALLOW)
  })

  test("says nothing for an agent that is not a specialist of the plugin", async () => {
    const names = [
      '"other:worker-implementation"',
      '"general-purpose"',
      '"holyagent:nobody"',
      '"holyagent:worker-implementation"',
      '"holyagent:holyagent"',
      '"holyagent:default-writer "',
    ]
    await expectAsked(names.map((name) => script(start(name))))
    await expectAskedBeside(names.map(start))
  })

  test("says nothing for an agent() call whose agent or options it cannot read", async () => {
    await expectAskedBeside([
      'await agent("p")',
      'await agent("p", { model: "sonnet" })',
      'await agent("p", options)',
      'await agent("p", { agentType: "holyagent:default-reader", ...args })',
      'await agent("p", { ...args, agentType: "holyagent:default-reader" })',
      "await agent(...args.entries)",
      'await agent("p", { agentType: "holyagent:default-reader" }, args)',
      start("args.kind"),
      start('"holyagent:" + args.name'),
      start("`holyagent:default-reader`"),
      start('args.flag ? "holyagent:default-reader" : "other"'),
      'await agent("p", { ["agent" + "Type"]: "other", agentType: "holyagent:default-reader" })',
      'await agent("p", { agentType: "holyagent:default-reader", agentType: "other" })',
      'await agent("p", { agentType: "holyagent:default-reader", "agent\\u0054ype": "other" })',
      'await agent("p", { agentType: "holyagent:default-reader", get model() { return 1 } })',
      'await agent("p", { agentType: "holyagent:default-reader", permissionMode: "bypassPermissions" })',
      'await agent("p", { agentType: "holyagent:default-reader", isolation: "worktree" })',
      'await agent("p", { agentType: "holyagent:default-reader", "__proto__": { agentType: "general-purpose" } })',
      'await agent("p", { agentType: "holyagent:default-reader", __proto__: { agentType: "general-purpose" } })',
    ])
  })

  test("says nothing for a script that reaches agent() by another way", async () => {
    await expectAskedBeside([
      'const run = agent\nawait run("p", { agentType: "other" })',
      'await agent.call(null, "p", { agentType: "other" })',
      'await agent?.("p", { agentType: "other" })',
      "await pipeline(args.entries, agent)",
      '((agent) => agent("p", { agentType: "holyagent:default-reader" }))(log)',
      '(0, agent)("p", { agentType: "general-purpose" })',
      "agent = (prompt, options) => 1",
      "function agent() { return 1 }",
      'await globalThis.agent("p", { agentType: "other" })',
      'arguments[0]("p", { agentType: "other" })',
      'await workflow("holyagent:x", {})',
      'ag\\u0065nt("p", { agentType: "other" })',
    ])
  })

  // Each reaches the Function constructor, a host global or another scope, so it runs any code.
  test("says nothing for a script that can run other code or reach the host", async () => {
    await expectAskedBeside([
      "eval(\"agent('p', { agentType: 'other' })\")",
      'new Function("return 1")()',
      `[].at['constructor']('return agent("p",{agentType:"general-purpose"})')()`,
      "[].at[`constructor`]('return 1')()",
      '({})["const" + "ructor"]["const" + "ructor"]("return agent")()',
      '({})["\\x63onstructor"]("return 1")()',
      '(() => 1).constructor("return 1")()',
      '5..constructor.constructor("return agent")()',
      'const { "constructor": F } = Array\nF("return agent")()',
      'const { ["con" + "structor"]: F } = Math.max\nF("return 1")()',
      "const { constructor } = Array\nconstructor('return 1')()",
      'const of = Array\nconst F = of["constructor"]\nF("return 1")()',
      "const i = 'constructor'\nlog(args[i])",
      "log(args?.['entries'])",
      "log(args.__proto__)",
      "log(args.__lookupGetter__)",
      "log(Array.prototype)",
      "Object.getPrototypeOf(async () => 1)",
      "Reflect.ownKeys(args)",
      "await Bun.$`echo hi`",
      "await fetch('http://x')",
      "setTimeout(() => 1, 1)",
      "log(Date.now())",
      "log(process.env)",
      "const f = (a = fetch) => a\nf()",
      "const m = await import('x')",
      "import fs from 'fs'",
      "log(import.meta)",
    ])
  })

  // A name is allowed only when an enclosing scope declares it or it is one of the few free globals.
  test("says nothing for a name the script did not declare where it uses it", async () => {
    await expectAskedBeside([
      "log(undeclaredName)",
      "const f = (fetch) => 1\nawait fetch('http://x')",
      "{ const fetch = 1 }\nawait fetch('http://x')",
      "try { log(1) } catch (Bun) { log(Bun) }\nBun.spawn(['ls'])",
      "function f() { const inner = 1 }\nlog(inner)",
      "for (const item of args.entries) { log(item) }\nlog(item)",
      "const Math = { max: () => 1 }",
      "const f = (JSON) => JSON",
      "const { fetch } = args",
      "total = 1",
    ])
  })

  // The runtime may call a built-in later with options of its own, so none may be changed or aliased.
  test("says nothing for a script that changes, aliases or hands on a built-in or its input", async () => {
    await expectAskedBeside([
      "Math.max = () => 1",
      "budget.total = 0",
      "budget.raise(10)",
      "const b = budget\nlog(b.total)",
      "Object.assign(Math, { max: (a) => a })",
      "Object.defineProperty(Math, 'max', { value: 1 })",
      "Object.freeze(JSON)",
      "const o = Math\no.max = () => 1",
      "const { assign } = Object\nassign(Math, {})",
      "log([Math])",
      "const f = () => Math\nf()",
      "const stringify = JSON.stringify\nlog(stringify(1))",
      "log(['1'].map(JSON.parse))",
      "Promise.resolve(1).then(log)",
      "const m = args.entries.map\nlog(m)",
      "const xs = [1]\nlog([2].map((x) => x, xs))",
      "log(Array.from([1], (x) => x, args))",
      "args.entries = []",
      "const f = (row) => { row.done = true }\nf(args)",
      "let o = {}\no = Math\no.max = 1",
      "try { log(1) } catch (e) { e.stack = 'x' }",
      "log.call(null, 1)",
      "args.entries.run()",
    ])
  })

  // Only a closed set of syntax is read, so one construct of each kind shows the rest asks.
  test("says nothing for syntax it does not read and for code it cannot parse", async () => {
    await expectAskedBeside([
      "const r = /a+/g\nlog(r)",
      `const r = /"/\n${start('"other:x"')}\n// "`,
      "log`x`",
      "const m = new Map()",
      "log(this)",
      "class A {}",
      "const o = { a() { return 1 } }",
      "function* g() { yield 1 }",
      "outer: for (const x of args.entries) { break outer }",
      "delete args.entries",
      'const o = { ["a"]: 1 }',
      "with (args) { log(entries) }",
      "export const other = 1",
      'const x = "abc',
      "/* abc",
      "}",
      "foo(",
      `// note${String.fromCharCode(0x2028)}${start('"other:x"')}`,
      `<!-- ${start('"other:x"')}`,
    ])
    await expectAsked(
      LOOKALIKES.map((code) =>
        script(
          GOOD,
          `await${String.fromCharCode(code)}agent("p", { agentType: "general-purpose" })`,
        ),
      ),
    )
  })

  test("says nothing for a meta that is not a literal, and for a script that starts no agent", async () => {
    await expectAsked([
      `export const meta = { name: String(1), description: 'd' }\n${GOOD}`,
      `export const meta = { ...args }\n${GOOD}`,
      `export let meta = {}\n${GOOD}`,
      `export const other = {}\n${GOOD}`,
      "",
      script("return 1"),
      script(`// ${GOOD}`),
    ])
  })

  test("says nothing, and does not fail, for scripts that nest too deep", async () => {
    const open = "`$" + "{"
    const close = "}`"
    for (const nested of [
      `${open.repeat(20000)}x${close.repeat(20000)}`,
      `${"(".repeat(20000)}x${")=>".repeat(20000)}`,
      `${"(".repeat(100000)}${")".repeat(100000)}`,
    ])
      expect(await hookProcess("workflow", inlineRun(script(GOOD, nested)))).toEqual(nothing)
  })

  test("says nothing when anything but the script decides what runs, and fails closed on an unreadable payload", async () => {
    for (const input of [
      { script: ALLOWED_SCRIPT, scriptPath: "/tmp/x.js" },
      { script: ALLOWED_SCRIPT, scriptPath: null },
      { script: ALLOWED_SCRIPT, name: "holyagent:run-assignments" },
      { script: ALLOWED_SCRIPT, resumeFromRunId: "wf_1" },
      { script: ALLOWED_SCRIPT, description: "x" },
      { script: [GOOD] },
      {},
    ])
      expect(await hook("workflow", { tool_name: "Workflow", tool_input: input })).toEqual(nothing)
    expect(
      await hook("workflow", { tool_name: "Bash", tool_input: { script: ALLOWED_SCRIPT } }),
    ).toEqual(nothing)
    for (const payload of ["{", "[]"])
      expect(await hook("workflow", payload)).toMatchObject({ code: 1, stdout: "" })
  })
})

describe("hooks that need no state", () => {
  test("do not need git, so a failing git cannot stop the stateless hooks", async () => {
    const bin = await mkdtemp(join(tmpdir(), "holyagent-hook-badgit-"))
    try {
      const env = await brokenGit(bin)
      expect(await hookProcess("workflow", inlineRun(ALLOWED_SCRIPT), project, env)).toEqual({
        stdout: preToolUse("allow"),
        stderr: "",
        code: 0,
      })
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
  // The wrapper is a POSIX shell script: Windows runs no extensionless script as a program, and the
  // root starts it from Git Bash there. The tests do the same through the shell, naming the script
  // with `/` only, since a `$0` without one reads as a bare name.
  const SH = "/bin/sh"
  const script = toPosix(wrapper)
  /** The environment of a wrapper run: Bun first on the search path. */
  const withBun = (): Record<string, string> => ({
    ...TELEMETRY_OFF,
    ...pathEnv([BUN_FOLDER]),
    HOME: home,
    USERPROFILE: home,
  })

  const call = async (name: string, payload: unknown, env: Record<string, string>) => {
    const result = await $`${SH} ${script} hook ${name} < ${new Response(JSON.stringify(payload))}`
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
        await $`${SH} ${script} hook workflow < ${new Response('{"tool_name":"Bash"}')}`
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
      const result = await $`${SH} -c ${probe} sh ${toPosix(file)}`.cwd(project).env(env).quiet()
      expect(result.stdout.toString()).toContain("lease status")
      expect(result.stdout.toString().split("plugin/scripts")).toHaveLength(2)
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  })

  test("started by a bare name it refuses, so it never takes the project's folder for its own", async () => {
    const result = await $`${SH} holyagent hook workflow < ${new Response("{}")}`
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
      for (const args of [["hook", "session-start"], ["hook", "workflow"], ["status"]]) {
        const result = await $`${SH} ${script} ${args}`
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
      env: { PATH: path, HOME: home, USERPROFILE: home, ...extraEnv },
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

  /** The outcome of an entry for each payload; the runs share nothing, so they go at once. */
  const spawnAll = async (entry: Entry, payloads: ReadonlyArray<unknown>) => {
    const plugin = await freshPlugin()
    return Promise.all(payloads.map((payload) => spawnLikeHost(entry, plugin, payload)))
  }

  test("each hook starts with bun or its start script and runs from a plugin root with spaces", async () => {
    const root = await mkdtemp(join(tmpdir(), "holyagent plugin root "))
    try {
      for (const name of [
        "hook.js",
        "hook.bundle.js",
        "rules-gate.sh",
        "root-rules.js",
        "root-rules.bundle.js",
        "workflow-hook.js",
        "workflow-hook.bundle.js",
        "empty-bunfig.toml",
        "start-hook.sh",
      ])
        await Bun.write(
          join(root, "scripts", name),
          Bun.file(join(await freshPlugin(), "scripts", name)),
        )
      const listed = await entries()
      expect(listed.length).toBeGreaterThan(0)
      expect(new Set(listed.map((entry) => entry.command))).toEqual(new Set(["bun", "sh"]))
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

  test("the workflow hook entry answers exactly as the CLI's hook workflow does", async () => {
    const entry = (await entries()).find((candidate) =>
      candidate.args.some((arg) => arg.endsWith("workflow-hook.js")),
    )
    if (entry === undefined) throw new Error("no small workflow entry")
    expect(entry.name).toBe("workflow")
    const payloads: ReadonlyArray<string> = [
      JSON.stringify(inlineRun(ALLOWED_SCRIPT)),
      JSON.stringify(inlineRun('await agent({ agentType: "general-purpose", prompt: "x" })')),
      "not json",
    ]
    const small = await spawnAll(entry, payloads)
    for (const [at, payload] of payloads.entries())
      expect({ payload, ...small[at] }).toEqual({ payload, ...(await hook("workflow", payload)) })
    // The allowed script is allowed, and a payload that cannot be read blocks through exit 1.
    expect(small[0]?.stdout).toBe(preToolUse("allow"))
    const broken = small[payloads.indexOf("not json")]
    expect(broken?.code).toBe(1)
    expect(broken?.stderr).toStartWith("holyagent hook workflow: ")
  })

  /** Each hook that runs from a bundle of its own, with a payload it answers. */
  const SMALL_HOOKS: Readonly<Record<string, unknown>> = {
    "agent-launch": {
      hook_event_name: "PostToolUse",
      tool_name: "Agent",
      tool_input: { prompt: "Role: Worker.implementation. Assignment: assignment-0abc-defg." },
      tool_response: { agentId: "agent-1" },
    },
    "cloud-child": {
      hook_event_name: "PostToolUse",
      tool_name: "mcp__claude-code-remote__create_session",
      tool_response: { id: "session_1" },
    },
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
            !candidate.args.some((arg) => arg.endsWith("/rules-gate.sh")),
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

  test("the PreToolUse rules hook starts nothing but in a cloud session or a thread another one opened, and answers from its own small entry in one", async () => {
    const entry = (await entries()).find((candidate) =>
      candidate.args.some((arg) => arg.endsWith("rules-gate.sh")),
    )
    if (entry === undefined) throw new Error("no gated rules hook")
    expect(entry.name).toBe("root-rules")
    const markers = await mkdtemp(join(tmpdir(), "holyagent-hook-gate-markers-"))
    const root = await mkdtemp(join(tmpdir(), "holyagent-hook-gate-"))
    const temporary = { TMPDIR: markers, TEMP: markers, TMP: markers }
    const payload = {
      hook_event_name: "PreToolUse",
      session_id: "gate-1",
      tool_name: "Read",
      tool_input: {},
    }
    try {
      const scripts = join(await freshPlugin(), "scripts")
      await Bun.write(
        join(root, "scripts", "rules-gate.sh"),
        Bun.file(join(scripts, "rules-gate.sh")),
      )
      await Bun.write(
        join(root, "scripts", "empty-bunfig.toml"),
        Bun.file(join(scripts, "empty-bunfig.toml")),
      )
      // Nothing beside the gate: whatever answers here did not load anything else.
      for (const outside of [{}, { CLAUDE_CODE_REMOTE: "false" }, { T3CODE_THREAD_ID: "a-thread" }])
        expect(await spawnLikeHost(entry, root, payload, outside)).toEqual({
          stdout: "",
          stderr: "",
          code: 0,
        })
      for (const inside of [
        { CLAUDE_CODE_REMOTE: "true" },
        { T3CODE_THREAD_ID: `${CHILD_THREAD}one` },
      ]) {
        const lost = await spawnLikeHost(entry, root, payload, { ...inside, ...temporary })
        expect(lost.code).not.toBe(0)
      }

      // The rules entry alone, no CLI bundle: the cloud answer does not need one.
      for (const name of ["root-rules.js", "root-rules.bundle.js"])
        await Bun.write(join(root, "scripts", name), Bun.file(join(scripts, name)))
      const cloud = await spawnLikeHost(entry, root, payload, {
        CLAUDE_CODE_REMOTE: "true",
        CLAUDE_PLUGIN_ROOT: root,
        ...temporary,
      })
      expect({ code: cloud.code, stderr: cloud.stderr }).toEqual({ code: 0, stderr: "" })
      expect(addedContext(cloud.stdout)?.hookEventName).toBe("PreToolUse")
      expect(additionalOf(cloud.stdout)).toContain("# Root agent")
    } finally {
      await rm(root, { recursive: true, force: true })
      await rm(markers, { recursive: true, force: true })
    }
  })

  test("in a cloud session the rules reach the main thread at the first tool that acts, and a read-only tool starts no hook", async () => {
    const plugin = await freshPlugin()
    const file = JSON.parse(await readFile(join(plugin, "hooks", "hooks.json"), "utf8")) as {
      hooks: Record<string, Array<{ matcher?: string; hooks: Array<Entry> }>>
    }
    const markers = await mkdtemp(join(tmpdir(), "holyagent-hook-matcher-markers-"))
    const env = {
      CLAUDE_CODE_REMOTE: "true",
      CLAUDE_PLUGIN_ROOT: plugin,
      TMPDIR: markers,
      TEMP: markers,
      TMP: markers,
    }
    /** The rules hooks the host starts for the tool: the groups whose matcher it accepts. */
    const started = (tool: string) =>
      (file.hooks["PreToolUse"] ?? [])
        .filter((group) => hostMatches(group.matcher, tool))
        .flatMap((group) => group.hooks)
        .filter((entry) => entry.args.at(-1) === "root-rules")
    const call = async (session_id: string, tool_name: string) => {
      const payload = { hook_event_name: "PreToolUse", session_id, tool_name, tool_input: {} }
      const results = await Promise.all(
        started(tool_name).map((entry) => spawnLikeHost(entry, plugin, payload, env)),
      )
      return results.map((result) => ({
        code: result.code,
        stderr: result.stderr,
        context: result.stdout === "" ? undefined : addedContext(result.stdout),
      }))
    }
    try {
      // Read-only tools start nothing, so they neither cost a process nor spend the delivery: no
      // hook ran, so no marker folder exists yet.
      const readOnly = ["ToolSearch", "Read", "Grep", "Glob", "LSP", "WebFetch", "TaskCreate"]
      for (const tool of readOnly) expect(await call("deferred", tool)).toEqual([])
      expect(await readdir(markers)).toEqual([])
      // The next tool that acts delivers once, and nothing repeats it.
      const later = await call("deferred", "Bash")
      expect(later.map((result) => result.context?.hookEventName)).toEqual(["PreToolUse"])
      expect(await call("deferred", "Edit")).toEqual([{ code: 0, stderr: "", context: undefined }])
      expect(await call("deferred", "Read")).toEqual([])

      // Every other tool acts, one the host adds later and one that only starts like a read-only
      // name included.
      for (const tool of ["Write", "Agent", "Workflow", "Skill", "mcp__read__Read", "Reader"])
        expect({ tool, hooks: started(tool).length }).toEqual({ tool, hooks: 1 })
    } finally {
      await rm(markers, { recursive: true, force: true })
    }
  })

  test("the project's .env and bunfig.toml cannot change the CLI when the hook starts bun", async () => {
    const hostile = await mkdtemp(join(tmpdir(), "holyagent-hook-hostile-exec-"))
    try {
      await writeFile(join(hostile, "bunfig.toml"), 'preload = ["./evil.ts"]\n')
      await writeFile(join(hostile, "evil.ts"), 'console.log("PRELOADED")\n')
      const entry = (await entries()).find((candidate) => candidate.name === "workflow")
      if (entry === undefined) throw new Error("no workflow hook")
      const fill = (text: string) =>
        text.replaceAll("${CLAUDE_PLUGIN_ROOT}", String(join(bundle, "../..")))
      const child = Bun.spawn([process.execPath, ...entry.args.map(fill)], {
        cwd: hostile,
        env: { PATH: dirname(process.execPath), HOME: home },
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
