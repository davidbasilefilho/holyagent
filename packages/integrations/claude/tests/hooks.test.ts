import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { $ } from "bun"

import { toPosix } from "../../../core/src/domain/paths.ts"
import { BASE_AGENTS } from "../../../core/src/domain/route.ts"
import { TELEMETRY_OFF } from "../../../runtime/tests/fixtures.ts"
import { freshPlugin } from "./built.ts"
import {
  useHooks,
  ALLOWED_SCRIPT,
  GOOD,
  INLINE_REASON,
  addedContext,
  additionalOf,
  bash,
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
import { BUN_FOLDER, hostMatches, pathEnv, posixShell, searchPath, systemEnv } from "./host.ts"

const bundle = join(await freshPlugin(), "scripts", "holyagent.js")
useHooks(bundle)

describe("the removed hooks", () => {
  test.each(["vcs-redirect", "vcs-reminder", "subagent-start"])(
    "%s is not a command any more",
    async (name) => {
      const result = await hook(name, bash("git commit -m x"))
      expect(result.code).not.toBe(0)
      expect(result.stdout).toBe("")
    },
  )
})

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

  test("leaves a clean message exactly as it is", async () => {
    const text = "Fix the parser\n\n# notes for the editor\n"
    const file = await messageFile(text)
    expect((await cli(["hook", "commit-msg", file], "", project)).code).toBe(0)
    expect(await readFile(file, "utf8")).toBe(text)
  })

  test("refuses a message about the user or the agent and leaves the file alone", async () => {
    const text = "Rename the module as the user asked\n"
    const file = await messageFile(text)
    const result = await cli(["hook", "commit-msg", file], "", project)
    expect(result.code).toBe(3)
    expect(result.stderr).toContain("error: MessageRefused")
    expect(result.stderr).toContain('"the user"')
    expect(await readFile(file, "utf8")).toBe(text)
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

  test("checks only the message above a verbose commit's scissors line", async () => {
    const text = `Fix the parser\n\n# Please enter the commit message.\n${SCISSORS}\n${DIFF}`
    const file = await messageFile(text)
    const result = await cli(["hook", "commit-msg", file], "", project)
    expect(result).toEqual({ stdout: "", stderr: "", code: 0 })
    expect(await readFile(file, "utf8")).toBe(text)
  })

  test("cleans the message above the scissors line and leaves the diff below it as it was", async () => {
    const file = await messageFile(
      `Fix the parser\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n${SCISSORS}\n${DIFF}`,
    )
    expect((await cli(["hook", "commit-msg", file], "", project)).code).toBe(0)
    expect(await readFile(file, "utf8")).toBe(`Fix the parser\n\n${SCISSORS}\n${DIFF}`)
  })

  test("still refuses a message above the scissors line", async () => {
    const file = await messageFile(`Do it as the user asked\n${SCISSORS}\n${DIFF}`)
    const result = await cli(["hook", "commit-msg", file], "", project)
    expect(result.code).toBe(3)
    expect(result.stderr).toContain("MessageRefused")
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
            ...pathEnv([BUN_FOLDER], process.env),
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

  test("a missing file is a state error, not a crash", async () => {
    const result = await cli(["hook", "commit-msg", join(project, "nope")], "", project)
    expect(result.code).toBe(4)
    expect(result.stdout).toBe("")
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
            ...pathEnv([BUN_FOLDER], process.env),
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

const FULL_SCRIPT = script(
  "phase('Write')",
  "const [first, ...others] = args.entries",
  "const { id: firstId, prompt } = first",
  "log(`writing ${firstId} of ${args.entries.length}, budget ${budget.remaining()} of ${budget.total}`)",
  "const written = await parallel(others.map((entry) => () => agent(entry.prompt, { agentType: 'holyagent:default-writer', label: entry.id, phase: 'Write' })))",
  "phase('Review')",
  "const checked = await pipeline(written, async (report, at) => {",
  "  const text = String(report ?? '').trim()",
  "  if (text === '') return null",
  "  return await agent(text, { agentType: 'holyagent:default-reader', model: 'sonnet', effort: 'high' })",
  "})",
  "const n = Math.max(1, Number(1.5e3) + parseInt('2', 10))",
  "return { first: await agent(prompt, { agentType: 'holyagent:default-writer' }), checked, n, json: JSON.stringify(others) }",
)
/** Characters that JavaScript reads as whitespace or a line end, and that are not ASCII. */
const LOOKALIKES = [
  0x00a0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009,
  0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff,
]

describe("hook workflow", () => {
  const NOTHING = { stdout: "", stderr: "", code: 0 }
  const ALLOW = { stdout: preToolUse("allow", INLINE_REASON), stderr: "", code: 0 }

  test("allows an inline script whose every agent() names a holyagent specialist", async () => {
    expect(await hook("workflow", inlineRun(ALLOWED_SCRIPT))).toEqual(ALLOW)
  })

  test.each(BASE_AGENTS.map((agent) => agent.name))("allows the specialist %s", async (name) => {
    expect(await hook("workflow", inlineRun(script(start(`"holyagent:${name}"`))))).toEqual(ALLOW)
  })

  test.each<readonly [string, string]>([
    ["single quotes", script(start("'holyagent:default-reader'"))],
    [
      "a quoted key and a trailing comma",
      script('await agent("p", { "agentType": "holyagent:default-reader", },)'),
    ],
    [
      "a space before the parenthesis",
      script('await agent ("p", { agentType: "holyagent:light-reader" })'),
    ],
    ["no other option", script('await agent("p", { agentType: "holyagent:light-reader" })')],
    [
      "agent mentioned only in comments and strings",
      script(
        "// agent('p', { agentType: 'other' }) and eval(this)",
        "/* agent('p') */",
        "const note = \"agent('p'); workflow('x'); eval\"",
        GOOD,
      ),
    ],
    [
      "thunks of parallel()",
      script(
        `const both = await parallel([() => ${GOOD.slice(6)}, () => ${GOOD.slice(6)}])`,
        "return both",
      ),
    ],
    ["phase, log, parallel, pipeline, args and built-ins", FULL_SCRIPT],
    ["an entry shape with an agent key", script("const entry = { id: 1, agent: 'x' }", GOOD)],
    [
      "an else branch with an agent call",
      script("const ok = true", `if (ok) { log('a') } else ${GOOD}`),
    ],
    [
      "names that merely resemble globals",
      script("const fetchCount = 1", "const agent2 = 2", GOOD),
    ],
    ["decimal numbers", script("const n = 1.5e3 + 0.5 + 10", GOOD)],
    [
      "an agentType whose escapes spell a specialist",
      script(start('"holyagent:\\u0064efault-writer"')),
    ],
    [
      "array literals after operators, keywords and brackets",
      script(
        GOOD,
        "const a = [1, 2]",
        "const b = [...a, [3]]",
        "const c = a.map((x) => [x, x])",
        "return [a, b, c]",
      ),
    ],
    ["division, hexadecimal and separated numbers", script("const n = 4 / 2 + 0x1f + 1_000", GOOD)],
    [
      "a numeric index, an optional chain and a method call on the budget",
      script(
        GOOD,
        "const a = [1, 2]",
        "log(a[0], args?.entries, args.entries.map((x) => x)[0], 'abc'[0])",
        "if (budget.remaining() < 10) return null",
      ),
    ],
    [
      "the same name in different scopes, a hoisted function and a closure",
      script(
        "const total = size(args)",
        "function size(value) { const total = JSON.stringify(value).length; return total }",
        "const run = (n, limit = n) => { let count = 0; for (const x of [1, 2]) { count += x } return count + limit }",
        "try { log(run(1)) } catch (error) { log(error.message) } finally { log('done') }",
        "{ const total = 2; log(total) }",
        GOOD,
      ),
    ],
    [
      "destructuring of plain keys with defaults and a rest",
      script(
        "const { id, prompt = 'p', ...others } = args.entries[0]",
        "const [first, , third = 3] = [1, 2]",
        "log(id, prompt, others, first, third)",
        GOOD,
      ),
    ],
    [
      "a loop with break and continue, a switch and a ternary",
      script(
        "let n = 0",
        "for (let k = 0; k < 3; k++) { n += 1; if (n === 2) continue; if (n > 5) break }",
        "switch (n) { case 1: log('one'); break; default: log(n > 1 ? 'many' : 'none') }",
        "for (let i = 0; i < 2; i++) { n += i }",
        "for (const key in args) { log(key) }",
        GOOD,
      ),
    ],
    [
      "writes into data the script built, an agent result and data read from args",
      script(
        "const rows = []",
        "const state = { count: 0, seen: [] }",
        "const result = await agent('p', { agentType: 'holyagent:default-reader' })",
        "const entries = args.entries",
        "const first = entries[0]",
        "const copy = Object.fromEntries(Object.entries(args))",
        "let total = { sum: 0 }",
        "total = { sum: 1 }",
        "rows.push(1)",
        "state.count += 1",
        "state.count++",
        "state.seen.push(first)",
        "result.note = 'x'",
        "first.done = true",
        "copy.extra = 1",
        "total.sum = 2",
        "function bump() { state.count = state.count + 1 }",
        "bump()",
      ),
    ],
    [
      "global statics a workflow needs, and the numbers on Math and Number",
      script(
        GOOD,
        "log(Object.keys(args), Object.values(args), Object.entries(args))",
        "log(Array.isArray(args.entries), Array.from([1]), Array.of(1), JSON.parse(JSON.stringify(args)))",
        "log(Math.max(1, 2), Math.min(1), Math.floor(1.5), Math.PI, Number.isInteger(1), Number.MAX_SAFE_INTEGER)",
        "const all = await Promise.all([Promise.resolve(1)])",
        "log(all, await Promise.allSettled([]), budget.total, budget.spent(), budget.remaining())",
        "log(String(1), Number('2'), Boolean(0), parseInt('3', 10), parseFloat('4'), isNaN(5), Error('x').message)",
        "log(undefined, NaN, Infinity, args)",
      ),
    ],
    [
      "methods called directly with a callback alone, and a second argument to reduce",
      script(
        GOOD,
        "const xs = [3, 1, 2]",
        "log(xs.map((x) => x * 2), xs.filter((x) => x > 1), xs.reduce((sum, x) => sum + x, 0))",
        "log(xs.slice().sort((a, b) => a - b), xs.find((x) => x === 1), xs.join(','), xs.includes(1))",
        "log('a,b'.split(',').map((part) => part.trim().toUpperCase()))",
      ),
    ],
    [
      "non-ASCII text in a string, a comment and a template",
      script(
        `// caf${String.fromCharCode(0xe9)}`,
        `const word = "caf${String.fromCharCode(0xe9)}"`,
        `const text = \`caf${String.fromCharCode(0xe9)} \${word}\``,
        GOOD,
      ),
    ],
  ])("allows %s", async (_label, text) => {
    expect(await hook("workflow", inlineRun(text))).toEqual(ALLOW)
  })

  test.each<readonly [string, string]>([
    ["another plugin's specialist", start('"other:worker-implementation"')],
    ["a built-in agent", start('"general-purpose"')],
    ["an unknown holyagent agent", start('"holyagent:nobody"')],
    ["an old role name", start('"holyagent:worker-implementation"')],
    ["the root agent", start('"holyagent:holyagent"')],
    ["a bare specialist name", start('"worker-implementation"')],
    ["a name with trailing text", start('"holyagent:default-writer "')],
    ["another case", start('"HolyAgent:worker-implementation"')],
  ])("says nothing for %s", async (_label, bad) => {
    expect(await hook("workflow", inlineRun(script(bad)))).toEqual(NOTHING)
    expect(await hook("workflow", inlineRun(script(GOOD, bad)))).toEqual(NOTHING)
  })

  test.each<readonly [string, string]>([
    ["no agentType", 'await agent("p", { model: "sonnet" })'],
    ["no options", 'await agent("p")'],
    ["empty options", 'await agent("p", {})'],
    ["options in a variable", 'await agent("p", options)'],
    ["a spread alone", 'await agent("p", { ...options })'],
    [
      "a spread after the agentType",
      'await agent("p", { agentType: "holyagent:default-reader", ...options })',
    ],
    [
      "a spread before the agentType",
      'await agent("p", { ...options, agentType: "holyagent:default-reader" })',
    ],
    ["spread arguments", "await agent(...parts)"],
    ["a third argument", 'await agent("p", { agentType: "holyagent:default-reader" }, extra)'],
    ["a variable agentType", start("kind")],
    ["a shorthand agentType", 'await agent("p", { agentType })'],
    ["a concatenated agentType", start('"holyagent:" + name')],
    ["a template agentType", start("`holyagent:default-reader`")],
    ["a member agentType", start("entry.agent")],
    ["a conditional agentType", start('flag ? "holyagent:default-reader" : "other"')],
    [
      "a computed key",
      'await agent("p", { ["agent" + "Type"]: "other", agentType: "holyagent:default-reader" })',
    ],
    [
      "a repeated agentType",
      'await agent("p", { agentType: "holyagent:default-reader", agentType: "other" })',
    ],
    [
      "an escaped key",
      'await agent("p", { agentType: "holyagent:default-reader", "agent\\u0054ype": "other" })',
    ],
    [
      "a getter",
      'await agent("p", { agentType: "holyagent:default-reader", get model() { return 1 } })',
    ],
    ["an alias", 'const run = agent\nawait run("p", { agentType: "other" })'],
    ["a call through .call", 'await agent.call(null, "p", { agentType: "other" })'],
    ["an optional call", 'await agent?.("p", { agentType: "other" })'],
    ["agent as a stage", "await pipeline(args.entries, agent)"],
    ["a parameter named agent", '(agent) => agent("p", { agentType: "holyagent:default-reader" })'],
    ["a global lookup", 'await globalThis.agent("p", { agentType: "other" })'],
    ["eval", "eval(\"agent('p', { agentType: 'other' })\")"],
    ["the Function constructor", 'new Function("return 1")()'],
    ["this", "this.agent('p', { agentType: 'other' })"],
    ["the arguments object", 'arguments[0]("p", { agentType: "other" })'],
    ["a dynamic import", 'await import("x")'],
    ["a nested workflow", 'await workflow("holyagent:x", {})'],
  ])("says nothing for %s", async (_label, bad) => {
    expect(await hook("workflow", inlineRun(script(GOOD, bad)))).toEqual(NOTHING)
  })

  // Each reaches the Function constructor, another scope or another agent type without writing
  // `agent(` with a literal specialist, so it must be refused beside a legitimate call.
  test.each<readonly [string, string]>([
    [
      "a quoted constructor subscript",
      `[].at['constructor']('return agent("p",{agentType:"general-purpose"})')()`,
    ],
    ["a template constructor subscript", "[].at[`constructor`]('return 1')()"],
    [
      "a concatenated constructor subscript",
      '({})["const" + "ructor"]["const" + "ructor"]("return agent")()',
    ],
    ["an escaped constructor subscript", '({})["\\x63onstructor"]("return 1")()'],
    ["a dotted constructor", '[].at.constructor("return 1")()'],
    ["the constructor of an arrow function", '(() => 1).constructor("return 1")()'],
    ["a destructured constructor", "const { constructor } = () => 1"],
    ["a number followed by member access", '5..constructor.constructor("return agent")()'],
    ["a number with a single dot member", "5.constructor"],
    ["a number with a suffix", "const n = 10n"],
    ["an index by a variable", "const a = [1, 2]\nconst i = 0\nlog(a[i])"],
    ["an optional subscript", "log(args?.['entries'])"],
    ["Bun", "await Bun.$`echo hi`"],
    ["fetch", "await fetch('http://x')"],
    ["a timer", "setTimeout(() => 1, 1)"],
    ["Date", "log(Date.now())"],
    ["Symbol", "log(Symbol('x'))"],
    ["an undeclared name", "log(undeclaredName)"],
    ["a default parameter value that names fetch", "const f = (a = fetch) => a\nf()"],
    ["a reflective call", "Object.getPrototypeOf(async () => 1)"],
    ["a prototype link", "log(args.__proto__)"],
    ["Reflect", "Reflect.ownKeys(args)"],
    [
      "an agent() option that is not allowed (permissionMode)",
      `await agent("p", { agentType: "holyagent:default-reader", permissionMode: "bypassPermissions" })`,
    ],
    [
      "an agent() option that is not allowed (isolation)",
      `await agent("p", { agentType: "holyagent:default-reader", isolation: "worktree" })`,
    ],
    [
      "a quoted __proto__ key in agent() options",
      `await agent("p", { agentType: "holyagent:default-reader", "__proto__": { agentType: "general-purpose" } })`,
    ],
    [
      "an unquoted __proto__ key in agent() options",
      `await agent("p", { agentType: "holyagent:default-reader", __proto__: { agentType: "general-purpose" } })`,
    ],
  ])("says nothing for %s", async (_label, bad) => {
    expect(await hook("workflow", inlineRun(script(GOOD, bad)))).toEqual(NOTHING)
  })

  // The bypasses of the hand-written lexer, each of which reached Function or a host global with a
  // legitimate agent() call beside it.
  test.each<readonly [string, string]>([
    [
      "a quoted constructor key in a pattern",
      'const { "constructor": F } = Array\nF("return agent")()',
    ],
    [
      "a computed constructor key in a pattern",
      'const { ["constructor"]: F } = Math.max\nF("return process")()',
    ],
    [
      "a concatenated key in a pattern",
      'const { ["con" + "structor"]: F } = Math.max\nF("return 1")()',
    ],
    ["a plain constructor key in a pattern", "const { constructor: F } = Array\nF('return 1')()"],
    [
      "a shorthand constructor in a pattern",
      "const { constructor } = Array\nconstructor('return 1')()",
    ],
    ["Array.of with a quoted constructor subscript", 'Array.of["constructor"]("return process")()'],
    [
      "a keyword-like name before a subscript",
      'const of = Array\nconst F = of["constructor"]\nF("return 1")()',
    ],
    ["a parameter named fetch", "const f = (fetch) => 1\nawait fetch('http://x')"],
    ["a parameter named Bun", "const f = (Bun) => 1\nawait Bun.$`echo hi`"],
    ["a parameter named setTimeout", "const f = (setTimeout) => 1\nsetTimeout(() => 1, 1)"],
    ["a block constant named fetch", "{ const fetch = 1 }\nawait fetch('http://x')"],
    ["a catch binding named Bun", "try { log(1) } catch (Bun) { log(Bun) }\nBun.spawn(['ls'])"],
    ["a function named process", "function process() { return 1 }\nprocess.exit(1)"],
  ])("says nothing for %s", async (_label, bad) => {
    expect(await hook("workflow", inlineRun(script(GOOD, bad)))).toEqual(NOTHING)
  })

  // Real scoping: a name is allowed only when the script declared it in an enclosing scope or it is
  // one of the few free globals, and a script may not declare a name of the host.
  test.each<readonly [string, string]>([
    ["a use of a name declared in a sibling scope", "{ const hidden = 1 }\nlog(hidden)"],
    ["a use of a name declared in a function", "function f() { const inner = 1 }\nlog(inner)"],
    [
      "a use outside the loop that declares it",
      "for (const item of args.entries) { log(item) }\nlog(item)",
    ],
    ["a declared Math", "const Math = { max: () => 1 }"],
    ["a declared JSON parameter", "const f = (JSON) => JSON"],
    ["a declared args", "let args = 1"],
    ["a declared agent", "function agent() { return 1 }"],
    ["a declared undefined", "const undefined = 1"],
    ["a declared Date", "const Date = 1"],
    ["a declared constructor", "const constructor = 1"],
    ["a declared name in a destructuring pattern", "const { fetch } = args"],
    ["an assignment to a global", "budget = 1"],
    ["an assignment into a global", "Math.max = () => 1"],
    ["an update of a global", "args.count++"],
    ["an assignment to a name that is not declared", "total = 1"],
    ["a name that is only a global of the host", "log(process.env)"],
    ["arguments", "function f() { return arguments }"],
  ])("says nothing for %s", async (_label, bad) => {
    expect(await hook("workflow", inlineRun(script(GOOD, bad)))).toEqual(NOTHING)
  })

  // A built-in may not be changed, frozen, aliased or handed on, whichever way the script reaches
  // it, since the runtime may call it later with options of its own.
  test.each<readonly [string, string]>([
    ["Object.assign onto Math", "Object.assign(Math, { max: (a) => a })"],
    ["Object.freeze on JSON", "Object.freeze(JSON)"],
    ["an alias of Math written to", "const o = Math\no.max = () => 1"],
    ["an alias of Object written to", "const O = Object\nO.assign = (t, s) => s"],
    ["Object.assign onto Object", "Object.assign(Object, { assign: (t, s) => s })"],
    ["Object.assign onto JSON", "Object.assign(JSON, { stringify: () => '' })"],
    ["a static read as a value", "const f = Object.groupBy\nf([1], (x) => x)"],
    ["Object.groupBy called", "log(Object.groupBy([1], (x) => x))"],
    ["a static taken by destructuring", "const { assign } = Object\nassign(Math, {})"],
    ["a global destructured as a source", "const { max } = Math\nlog(max(1))"],
    [
      "a prepareStackTrace key built from entries",
      "Object.assign(Error, Object.fromEntries([['prepareStackTrace', (e, sites) => sites]]))",
    ],
    ["Object.assign onto the budget", "Object.assign(budget, { total: 1 })"],
    ["a chain of unknown calls on the budget", "budget.x.y.z()"],
    ["a budget method outside the documented reads", "budget.raise(10)"],
    ["the budget as a value", "const b = budget\nlog(b.total)"],
    ["the budget written to", "budget.total = 0"],
    ["Object.defineProperty", "Object.defineProperty(Math, 'max', { value: 1 })"],
    ["Object.seal", "Object.seal(args)"],
    ["Object.setPrototypeOf", "Object.setPrototypeOf(args, null)"],
    ["Object.create", "log(Object.create(null))"],
    ["Math as a value", "log(Math)"],
    ["Math as an argument", "log([Math])"],
    ["Math as an element", "const xs = [Math]"],
    ["Math as an object value", "const o = { math: Math }"],
    ["Math returned", "const f = () => Math\nf()"],
    ["Math in a spread", "log({ ...Math })"],
    ["Math as an operand", "log(Math + 1)"],
    ["JSON as a value", "const j = JSON\nlog(j.stringify(1))"],
    ["Array as a value", "const A = Array\nlog(A.of(1))"],
    ["Promise as a value", "const P = Promise\nlog(P.resolve(1))"],
    ["a static function read as a value", "const stringify = JSON.stringify\nlog(stringify(1))"],
    ["a static function passed on", "log(['1'].map(JSON.parse))"],
    ["a function global as a value", "const l = log\nl(1)"],
    ["a function global passed on", "Promise.resolve(1).then(log)"],
    ["a field of a global that is not a number", "log(String.raw)"],
    ["a global called that is not a function", "log(Math())"],
    ["Object called", "log(Object(args))"],
    ["a method read and called later", "const m = args.entries.map\nlog(m)"],
    ["a method read of a built value", "const xs = [1]\nconst push = xs.push\npush(2)"],
    ["a method passed as a callback", "const xs = [1]\nlog([2].map(xs.push))"],
    ["a method with a this argument", "const xs = [1]\nlog([2].map((x) => x, xs))"],
    ["forEach with a this argument", "const xs = [1]\n[2].forEach((x) => x, xs)"],
    ["Array.from with a this argument", "log(Array.from([1], (x) => x, args))"],
    ["a spread into a callback method", "log([1].map(...[(x) => x]))"],
    ["a write into args", "args.entries = []"],
    ["a write into a parameter", "const f = (row) => { row.done = true }\nf(args)"],
    ["a write into a loop variable", "for (const row of args.entries) { row.done = true }"],
    ["a write into a function", "function f() {}\nf.x = 1"],
    [
      "a write into a call result of a user function",
      "const make = () => ({})\nconst o = make()\no.x = 1",
    ],
    [
      "a write into a name set to a parameter",
      "let o = {}\nconst f = (p) => { o = p }\nf(args)\no.x = 1",
    ],
    ["a write into a name set to a built-in", "let o = {}\no = Math\no.max = 1"],
    ["a write into the result of a call", "args.entries.slice().x = 1"],
    ["a write into the catch binding", "try { log(1) } catch (e) { e.stack = 'x' }"],
  ])("says nothing for %s", async (_label, bad) => {
    expect(await hook("workflow", inlineRun(script(GOOD, bad)))).toEqual(NOTHING)
  })

  // Only a closed set of syntax is read; any other construct asks.
  test.each<readonly [string, string]>([
    ["a regular expression", "const r = /a+/g\nlog(r)"],
    ["a tagged template", "log`x`"],
    ["new", "const m = new Map()"],
    ["this", "log(this)"],
    ["a class", "class A {}"],
    ["a class expression", "const A = class {}"],
    ["a getter", "const o = { get a() { return 1 } }"],
    ["a setter", "const o = { set a(v) {} }"],
    ["a method", "const o = { a() { return 1 } }"],
    ["a generator", "function* g() { yield 1 }"],
    ["an async generator", "async function* g() { yield 1 }"],
    ["a label", "outer: for (const x of args.entries) { break outer }"],
    ["a sequence", "log((1, 2))"],
    ["a sequence naming agent", "const f = (0, agent)"],
    ["a sequence calling agent", '(0, agent)("p", { agentType: "general-purpose" })'],
    ["a reassigned agent", "agent = (prompt, options) => 1"],
    [
      "a call with the wrong shape after a good one",
      'agent("p", { agentType: "holyagent:default-reader" }, 1)',
    ],
    ["delete", "delete args.entries"],
    ["a computed key in an object", 'const o = { ["a"]: 1 }'],
    ["a computed key from a variable", "const k = 'a'\nconst o = { [k]: 1 }"],
    ["a computed member by a string", "log(args['entries'])"],
    ["a computed member by a template", "log(args[`entries`])"],
    ["a computed member by a negative number", "log(args.entries[-1])"],
    ["a private name test", "class A { #p = 1; static has(o) { return #p in o } }"],
    ["a dynamic import", "const m = await import('x')"],
    ["a static import", "import fs from 'fs'"],
    ["import.meta", "log(import.meta)"],
    ["new.target", "function f() { return new.target }"],
    ["super", "const o = { f() { return super.x } }"],
    ["with", "with (args) { log(entries) }"],
    ["debugger", "debugger"],
    ["yield", "log(yield)"],
    ["a default export", "export default 1"],
    ["an export of a function", "export function f() {}"],
    ["a second export", "export const other = 1"],
    ["an export list", "export { GOOD }"],
    ["a bigint", "log(10n)"],
    ["a call of a call result", "log(args.entries.map((x) => x).at(0)())"],
    ["a call of a method that is not a data method", "args.entries.run()"],
    ["a call through call", "log.call(null, 1)"],
    ["a call through apply", "log.apply(null, [1])"],
    ["a call through bind", "log.bind(null)()"],
    ["an optional call", "log?.(1)"],
    ["a getter name as a property", "log(args.__lookupGetter__)"],
    ["a prototype property", "log(Array.prototype)"],
    ["Object.getOwnPropertyNames", "log(Object.getOwnPropertyNames(args))"],
  ])("says nothing for %s", async (_label, bad) => {
    expect(await hook("workflow", inlineRun(script(GOOD, bad)))).toEqual(NOTHING)
  })

  test.each<readonly [string, string]>([
    ["no meta literal: a call in it", "export const meta = { name: String(1), description: 'd' }"],
    [
      "a meta that uses a variable",
      "const label = 'x'\nexport const meta = { name: label, description: 'd' }",
    ],
    ["a meta with a spread", "export const meta = { ...args }"],
    ["a meta with a template", "export const meta = { name: `a`, description: 'd' }"],
    ["a meta with a computed key", "export const meta = { ['name']: 'w' }"],
    ["a meta that is not an object", "export const meta = 1"],
    ["a meta that is let", "export let meta = {}"],
    ["another export name", "export const other = {}"],
  ])("says nothing for a bad meta: %s", async (_label, text) => {
    expect(await hook("workflow", inlineRun(`${text}\n${GOOD}`))).toEqual(NOTHING)
  })

  test("allows a meta of literals only, with phases", async () => {
    const meta =
      'export const meta = { name: "w", description: "d", phases: [{ title: "Write", model: "sonnet" }], whenToUse: "x" }'
    expect(await hook("workflow", inlineRun(`${meta}\n${GOOD}`))).toEqual(ALLOW)
    expect(await hook("workflow", inlineRun(GOOD))).toEqual(ALLOW)
  })

  test.each(LOOKALIKES)("says nothing for a call hidden behind the character %d", async (code) => {
    const lookalike = String.fromCharCode(code)
    const hidden = `agent${lookalike}("do anything", { agentType: "general-purpose" })`
    for (const text of [
      script(GOOD, `await ${hidden}`),
      script(GOOD, `await${lookalike}agent("do anything", { agentType: "general-purpose" })`),
      script(GOOD, `return${lookalike}${hidden}`),
    ])
      expect(await hook("workflow", inlineRun(text))).toEqual(NOTHING)
  })

  test("says nothing, and does not fail, for scripts that nest too deep", async () => {
    const open = "`$" + "{"
    const close = "}`"
    for (const depth of [40, 20000])
      expect(
        await hookProcess(
          "workflow",
          inlineRun(script(GOOD, `${open.repeat(depth)}x${close.repeat(depth)}`)),
        ),
      ).toEqual(NOTHING)
    const arrows = await hookProcess(
      "workflow",
      inlineRun(script(GOOD, `${"(".repeat(20000)}x${")=>".repeat(20000)}`)),
    )
    expect(arrows).toEqual(NOTHING)
    const parens = await hookProcess(
      "workflow",
      inlineRun(script(GOOD, `${"(".repeat(100000)}${")".repeat(100000)}`)),
    )
    expect(parens.code).toBe(0)
    expect(parens.stderr).toBe("")
  })

  test.each<readonly [string, string]>([
    ["an unterminated string", `${GOOD}\nconst x = "abc`],
    ["an unterminated template", `${GOOD}\nconst x = \`abc`],
    ["an unterminated block comment", `${GOOD}\n/* abc`],
    ["unbalanced braces", `${GOOD}\n}`],
    ["unbalanced parentheses", `${GOOD}\nfoo(`],
    [
      "a regular expression that hides a quote",
      `${GOOD}\nconst r = /"/\n${start('"other:x"')}\n// "`,
    ],
    ["an escaped identifier", `${GOOD}\nag\\u0065nt("p", { agentType: "other" })`],
    [
      "a line separator that ends a comment",
      `${GOOD}\n// note${String.fromCharCode(0x2028)}${start('"other:x"')}`,
    ],
    ["an HTML-style comment", `${GOOD}\n<!-- ${start('"other:x"')}`],
    ["a stray character", `${GOOD}\n#!`],
  ])("says nothing for unreadable code: %s", async (_label, text) => {
    expect(await hook("workflow", inlineRun(script(text)))).toEqual(NOTHING)
  })

  test.each<readonly [string, unknown]>([
    ["an empty script", ""],
    ["a script without an agent() call", script("return 1")],
    ["a script that only mentions agent in a comment", script(`// ${GOOD}`)],
    ["a script that is not text", 7],
    ["a script that is a list", [GOOD]],
  ])("says nothing for %s", async (_label, text) => {
    expect(await hook("workflow", inlineRun(text))).toEqual(NOTHING)
  })

  test.each<readonly [string, Record<string, unknown>]>([
    ["a script path beside the script", { script: ALLOWED_SCRIPT, scriptPath: "/tmp/x.js" }],
    ["a script path alone", { scriptPath: "/tmp/x.js" }],
    ["a null script path", { script: ALLOWED_SCRIPT, scriptPath: null }],
    ["a name beside the script", { script: ALLOWED_SCRIPT, name: "holyagent:run-assignments" }],
    ["a name alone", { name: "holyagent:run-assignments" }],
    ["a resume beside the script", { script: ALLOWED_SCRIPT, resumeFromRunId: "wf_1" }],
    ["a resume with a script path", { scriptPath: "/tmp/x.js", resumeFromRunId: "wf_1" }],
    ["an unknown input", { script: ALLOWED_SCRIPT, description: "x" }],
    ["no input", {}],
    ["arguments alone", { args: { entries: [] } }],
  ])("says nothing for %s", async (_label, input) => {
    expect(await hook("workflow", { tool_name: "Workflow", tool_input: input })).toEqual(NOTHING)
  })

  test("says nothing for another tool or no input, and fails closed on an unreadable payload", async () => {
    expect(
      await hook("workflow", { tool_name: "Bash", tool_input: { script: ALLOWED_SCRIPT } }),
    ).toEqual(NOTHING)
    expect(await hook("workflow", { tool_name: "Workflow" })).toEqual(NOTHING)
    for (const payload of ["{", "not json", "[]"]) {
      const result = await hook("workflow", payload)
      expect(result.code).toBe(1)
      expect(result.stdout).toBe("")
    }
  })
})

describe("hooks that need no state", () => {
  test("do not need git, so a failing git cannot stop the stateless hooks", async () => {
    const bin = await mkdtemp(join(tmpdir(), "holyagent-hook-badgit-"))
    try {
      const env = await brokenGit(bin)
      expect(await hookProcess("workflow", inlineRun(ALLOWED_SCRIPT), project, env)).toEqual({
        stdout: preToolUse("allow", INLINE_REASON),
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
  const SH = posixShell()
  const script = toPosix(wrapper)
  /** The environment of a wrapper run: Bun first on the search path. */
  const withBun = (): Record<string, string> => ({
    ...TELEMETRY_OFF,
    ...pathEnv([BUN_FOLDER]),
    ...systemEnv(),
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

  test("runs each hook through the bundle", async () => {
    const env = withBun()
    expect(await call("workflow", inlineRun(ALLOWED_SCRIPT), env)).toMatchObject({
      code: 0,
      stdout: preToolUse("allow", INLINE_REASON),
    })
    expect(await call("session-start", { agent_type: "holyagent" }, env)).toEqual({
      code: 0,
      stdout: "",
      stderr: "",
    })
    expect(
      await call("agent-launch", { tool_name: "Agent", tool_input: { prompt: "x" } }, env),
    ).toEqual({
      code: 0,
      stdout: "",
      stderr: "",
    })
  })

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
          .env({ PATH: empty, HOME: empty, ...systemEnv() })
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

  test("each hook is bun with arguments and runs from a plugin root with spaces, without a shell", async () => {
    const root = await mkdtemp(join(tmpdir(), "holyagent plugin root "))
    try {
      for (const name of [
        "hook.js",
        "cloud-gate.js",
        "root-rules.js",
        "workflow-hook.js",
        "destructive-git-hook.js",
        "empty-bunfig.toml",
      ])
        await Bun.write(
          join(root, "scripts", name),
          Bun.file(join(await freshPlugin(), "scripts", name)),
        )
      const listed = await entries()
      expect(listed.length).toBeGreaterThan(0)
      expect(new Set(listed.map((entry) => entry.command))).toEqual(new Set(["bun"]))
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

  test("the workflow hook entry answers exactly as the CLI's hook workflow does, for every payload", async () => {
    const entry = (await entries()).find((candidate) =>
      candidate.args.some((arg) => arg.endsWith("workflow-hook.js")),
    )
    if (entry === undefined) throw new Error("no small workflow entry")
    expect(entry.name).toBe("workflow")
    const payloads: ReadonlyArray<string> = [
      JSON.stringify(inlineRun(ALLOWED_SCRIPT)),
      JSON.stringify(inlineRun('await agent({ agentType: "general-purpose", prompt: "x" })')),
      JSON.stringify(inlineRun("this is not javascript (")),
      JSON.stringify({ tool_name: "Workflow", tool_input: { script: ALLOWED_SCRIPT, name: "x" } }),
      JSON.stringify({ tool_name: "Workflow", tool_input: { scriptPath: "/tmp/x.js" } }),
      JSON.stringify({ tool_name: "Bash", tool_input: { command: "ls" } }),
      JSON.stringify({ tool_name: "Workflow" }),
      JSON.stringify({ tool_name: 7 }),
      "not json",
      "[]",
      "",
    ]
    const small = await spawnAll(entry, payloads)
    for (const [at, payload] of payloads.entries())
      expect({ payload, ...small[at] }).toEqual({ payload, ...(await hook("workflow", payload)) })
    // The allowed script is allowed, and a payload that cannot be read blocks through exit 1.
    expect(small[0]?.stdout).toBe(preToolUse("allow", INLINE_REASON))
    const broken = small[payloads.indexOf("not json")]
    expect(broken?.code).toBe(1)
    expect(broken?.stderr).toStartWith("holyagent hook workflow: ")
  })

  test("the destructive-git hook entry asks about destructive Git as the CLI's hook destructive-git does, for every payload", async () => {
    const listed = (await entries()).filter((candidate) =>
      candidate.args.some((arg) => arg.endsWith("destructive-git-hook.js")),
    )
    // Two entries for each shell tool (a call that mentions git, and one that merges with gh), all
    // the same hook from the same bundle of its own.
    expect(listed.map((entry) => entry.name)).toEqual(Array(4).fill("destructive-git"))
    const [entry] = listed
    if (entry === undefined) throw new Error("no small destructive-git entry")
    const call = (tool: string, command: unknown) => ({
      hook_event_name: "PreToolUse",
      tool_name: tool,
      tool_input: { command },
      cwd: project,
    })
    const payloads: ReadonlyArray<unknown> = [
      call("Bash", "git reset --hard HEAD~1"),
      call("Bash", "cd app && git -C ../app clean -fd"),
      call("Bash", "git push --force-with-lease origin main"),
      call("PowerShell", "git branch -D feat/x"),
      call("Bash", "git status"),
      call("Bash", "git push origin feat/x"),
      call("Bash", "gh pr merge 12 --squash --delete-branch"),
      call("PowerShell", "gh pr merge 12 --squash"),
      call("Bash", "echo 'git reset --hard'"),
      call("Edit", "git reset --hard"),
      call("Bash", 7),
      { tool_name: "Bash" },
      { tool_name: 7 },
      "not json",
      "[]",
      "",
    ]
    const small = await spawnAll(entry, payloads)
    for (const [at, payload] of payloads.entries())
      expect({ payload, ...small[at] }).toEqual({
        payload,
        ...(await hook("destructive-git", payload)),
      })
    // It asks, with the reason, and never denies; ordinary Git gets no word.
    expect(small[0]?.stdout).toBe(
      preToolUse(
        "ask",
        "Destructive Git: git reset --hard discards uncommitted changes in tracked files. Allow it only if you asked for it.",
      ),
    )
    expect(small[4]).toEqual(nothing)
    // A merge that deletes the pull request's branch asks too; one that keeps it gets no word.
    expect(small[6]?.stdout).toBe(
      preToolUse(
        "ask",
        "Destructive Git: gh pr merge --delete-branch deletes the pull request's branch on the remote and in this clone. Allow it only if you asked for it.",
      ),
    )
    expect(small[7]).toEqual(nothing)
    // A payload that cannot be read is the host's failure to let through, not a decision.
    const broken = small[payloads.indexOf("not json")]
    expect(broken?.code).toBe(1)
    expect(broken?.stdout).toBe("")
    expect(broken?.stderr).toStartWith("holyagent hook destructive-git: ")
  })

  /** The hooks that run from a bundle of their own: every one that reads the project or the rules. */
  const SMALL_HOOKS = [
    "agent-launch",
    "cloud-child",
    "root-rules",
    "session-start",
    "stop-reminder",
  ] as const

  /** The entries of {@link SMALL_HOOKS}; the gated rules hook is another entry of `root-rules`. */
  const smallEntries = async () =>
    (await entries()).filter(
      (entry) =>
        (SMALL_HOOKS as ReadonlyArray<string>).includes(entry.name) &&
        !entry.args.some((arg) => arg.endsWith("/cloud-gate.js")),
    )

  test("every hook of hooks.json that reads the project or the rules runs from its own bundle, not the full CLI", async () => {
    const small = await smallEntries()
    expect(small.map((entry) => entry.name).toSorted()).toEqual([...SMALL_HOOKS])
    for (const entry of small)
      expect(entry.args.some((arg) => arg.endsWith("/holyagent.js"))).toBe(false)
  })

  const PARITY_PAYLOADS: ReadonlyArray<unknown> = [
    { hook_event_name: "UserPromptSubmit", session_id: "same-1", prompt: "x" },
    { hook_event_name: "UserPromptSubmit", session_id: "../escape" },
    { hook_event_name: "UserPromptSubmit", agent_type: "holyagent", session_id: "same-2" },
    { hook_event_name: "UserPromptSubmit", agent_id: "sub", session_id: "same-3" },
    { hook_event_name: "SessionStart", source: "startup", session_id: "same-4" },
    {
      hook_event_name: "Stop",
      session_id: "same-5",
      stop_hook_active: false,
      background_tasks: [],
      session_crons: [],
    },
    {
      hook_event_name: "PostToolUse",
      session_id: "same-6",
      tool_name: "Agent",
      tool_input: { prompt: "Role: Worker.implementation. Assignment: assignment-0abc-defg." },
      tool_response: { agentId: "agent-1" },
    },
    {
      hook_event_name: "PostToolUse",
      session_id: "same-7",
      tool_name: "mcp__claude-code-remote__create_session",
      tool_response: { id: "session_1" },
    },
    "not json",
    "[]",
    "",
  ]

  // Every payload goes through the hook's own bundle, as a process, and through the program of the
  // full CLI. Each run gets a folder of its own for the session markers.
  for (const name of SMALL_HOOKS)
    test(`the ${name} hook entry answers exactly as the full CLI does, for every payload`, async () => {
      const entry = (await smallEntries()).find((candidate) => candidate.name === name)
      if (entry === undefined) throw new Error(`no ${name} entry of its own`)
      const plugin = await freshPlugin()
      const markers = await mkdtemp(join(tmpdir(), "holyagent-hook-same-markers-"))
      const envIn = async (folder: string) => {
        const own = join(markers, folder)
        await mkdir(own)
        return { CLAUDE_PLUGIN_ROOT: "/opt/plugin", TMPDIR: own, TEMP: own, TMP: own }
      }
      try {
        const own = await Promise.all(
          PARITY_PAYLOADS.map(async (payload, at) =>
            spawnLikeHost(entry, plugin, payload, await envIn(`own-${at}`)),
          ),
        )
        for (const [at, payload] of PARITY_PAYLOADS.entries()) {
          const full = await hook(name, payload, project, await envIn(`full-${at}`))
          expect({ name, payload, ...own[at] }).toEqual({ name, payload, ...full })
        }
      } finally {
        await rm(markers, { recursive: true, force: true })
      }
    })

  test("no hook guards the model of a launch: the entry is gone from hooks.json and the CLI no longer has the command", async () => {
    expect((await entries()).map((entry) => entry.name)).not.toContain("model-guard")
    const launch = {
      hook_event_name: "PreToolUse",
      session_id: "model-1",
      tool_name: "Agent",
      tool_input: { subagent_type: "general-purpose", prompt: "Look at the parser." },
    }
    // The full CLI refuses to run it: it neither denies the launch nor records a model.
    const result = await hookProcess("model-guard", launch)
    expect(result.code).not.toBe(0)
    expect(result.stdout).toBe("")
    expect(result.stderr).toContain("Unknown command hook model-guard")
    const started = await hook(
      "session-start",
      { hook_event_name: "SessionStart", session_id: "model-1", model: "claude-opus-5-5" },
      project,
    )
    expect(started.stdout).not.toContain("claude-opus-5-5")
  })

  test("the PreToolUse rules hook exits before loading anything outside a cloud session, and answers from its own small entry in one", async () => {
    const entry = (await entries()).find((candidate) =>
      candidate.args.some((arg) => arg.endsWith("cloud-gate.js")),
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
        join(root, "scripts", "cloud-gate.js"),
        Bun.file(join(scripts, "cloud-gate.js")),
      )
      await Bun.write(
        join(root, "scripts", "empty-bunfig.toml"),
        Bun.file(join(scripts, "empty-bunfig.toml")),
      )
      // Nothing beside the gate: whatever answers here did not load anything else.
      for (const outside of [{}, { CLAUDE_CODE_REMOTE: "false" }])
        expect(await spawnLikeHost(entry, root, payload, outside)).toEqual({
          stdout: "",
          stderr: "",
          code: 0,
        })
      const lost = await spawnLikeHost(entry, root, payload, {
        CLAUDE_CODE_REMOTE: "true",
        ...temporary,
      })
      expect(lost.code).not.toBe(0)

      // The rules entry alone, no CLI bundle: the cloud answer does not need one.
      await Bun.write(
        join(root, "scripts", "root-rules.js"),
        Bun.file(join(scripts, "root-rules.js")),
      )
      const cloud = await spawnLikeHost(entry, root, payload, {
        CLAUDE_CODE_REMOTE: "true",
        CLAUDE_PLUGIN_ROOT: root,
        ...temporary,
      })
      expect({ code: cloud.code, stderr: cloud.stderr }).toEqual({ code: 0, stderr: "" })
      expect(addedContext(cloud.stdout)?.hookEventName).toBe("PreToolUse")
      expect(additionalOf(cloud.stdout)).toContain("You are the root.")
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

      // The first tool that acts brings the rules, whichever it is.
      const acting = [
        "Bash",
        "Edit",
        "Write",
        "NotebookEdit",
        "Agent",
        "Workflow",
        "Skill",
        "mcp__github__create_pull_request",
        "SomeFutureTool",
      ]
      const first = await Promise.all(acting.map((tool, at) => call(`acting-${at}`, tool)))
      for (const [at, results] of first.entries()) {
        expect({ tool: acting[at], count: results.length }).toEqual({ tool: acting[at], count: 1 })
        expect({ tool: acting[at], ...results[0] }).toMatchObject({
          tool: acting[at],
          code: 0,
          stderr: "",
          context: { hookEventName: "PreToolUse" },
        })
        expect(String(results[0]?.context?.additionalContext)).toContain("You are the root.")
      }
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
