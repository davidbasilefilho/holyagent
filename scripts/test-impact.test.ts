import { afterEach, describe, expect, test } from "bun:test"
import { existsSync, readFileSync } from "node:fs"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { pathToFileURL } from "node:url"

import { $ } from "bun"
import { Effect } from "effect"

import { botIdentity, gitEnv } from "./reconcile-git.ts"
import { RESULTS } from "./test-cache.ts"
import {
  bunTestArguments,
  describeSelection,
  main,
  plan,
  planOptions,
  printable,
  scansRepository,
  select,
  TEST_INFRASTRUCTURE,
  testFiles,
  type Selection,
  type Shard,
} from "./test-impact.ts"
import { entriesToRun } from "./test-os.ts"

interface MiseFile {
  readonly tasks: Record<string, { readonly run?: string }>
}

const repoRoot = join(import.meta.dir, "..")
const env = { ...process.env, ...gitEnv(botIdentity) }

const roots: string[] = []

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
  process.exitCode = 0
})

const git = (root: string, ...args: string[]) => $`git -C ${root} ${args}`.env(env).quiet().text()

const write = async (root: string, files: Record<string, string>) => {
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true })
    await writeFile(join(root, path), text)
  }
}

const commit = async (root: string, message: string) => {
  await git(root, "add", "-A")
  await git(root, "commit", "--quiet", "--allow-empty", "-m", message)
}

/**
 * Two modules and two tests: `b.test.ts` reaches `a.ts` through `b.ts`; `other.test.ts` reaches
 * nothing.
 */
const BASE: Record<string, string> = {
  "package.json": JSON.stringify({ private: true, workspaces: ["packages/*"] }),
  "src/a.ts": "export const a = 1\n",
  "src/b.ts": 'import { a } from "./a.ts"\n\nexport const b = a + 1\n',
  "src/unused.ts": "export const unused = 1\n",
  "tests/b.test.ts":
    'import { expect, test } from "bun:test"\n\nimport { b } from "../src/b.ts"\n\ntest("b", () => expect(b).toBe(2))\n',
  "tests/other.test.ts": 'import { test } from "bun:test"\n\ntest("other", () => {})\n',
}

/** A repository with `BASE` and `files` committed on `main`. */
const repository = async (files: Record<string, string> = {}) => {
  const root = await mkdtemp(join(tmpdir(), "test-impact-"))
  roots.push(root)
  await git(root, "init", "--quiet", "--initial-branch=main")
  await write(root, { ...BASE, ...files })
  await commit(root, "base")
  return root
}

/**
 * What GitHub checks out for a pull request: the merge of a branch that writes `files` and removes
 * `removed` into a `main` that has moved on since, so the merge is a real two-parent commit.
 */
const pullRequest = async (
  root: string,
  files: Record<string, string>,
  removed: ReadonlyArray<string> = [],
) => {
  await git(root, "switch", "--quiet", "--create", "topic")
  await write(root, files)
  for (const path of removed) await rm(join(root, path))
  await commit(root, "change")
  await git(root, "switch", "--quiet", "main")
  await write(root, { "moved-on.txt": "main moved\n" })
  await commit(root, "main moved on")
  await git(root, "merge", "--quiet", "--no-ff", "-m", "merge", "topic")
}

const run = (root: string, options: Parameters<typeof plan>[1]) =>
  Effect.runPromise(plan(root, options))

/** The test files an impact selection runs; a full selection fails the test with its reason. */
const chosen = (selection: Selection) => {
  if (selection.mode !== "impact")
    throw new Error(`expected an impact selection, got the full suite: ${selection.reason}`)
  return selection.tests
}

describe("the tests a pull request reaches", () => {
  test("includes a test that reaches the changed module through a chain of imports", async () => {
    const root = await repository()
    await pullRequest(root, { "src/a.ts": "export const a = 2\n" })
    const selection = await run(root, { event: "pull_request" })
    expect(chosen(selection)).toEqual(["tests/b.test.ts"])
    expect(selection).toMatchObject({ total: 2 })
  })

  test.each([
    ["a pattern of its exports", "packages/lib/src/util/x.ts", "tests/util.test.ts"],
    ["its main entry", "packages/lib/src/index.ts", "tests/lib.test.ts"],
  ])(
    "includes a test that imports a workspace package through %s",
    async (_name, changed, test) => {
      const root = await repository({
        "packages/lib/package.json": JSON.stringify({
          name: "@fixture/lib",
          exports: { ".": "./src/index.ts", "./util/*": "./src/util/*" },
        }),
        "packages/lib/src/index.ts": "export const lib = 1\n",
        "packages/lib/src/util/x.ts": "export const x = 1\n",
        "tests/lib.test.ts": 'import { lib } from "@fixture/lib"\n\nvoid lib\n',
        "tests/util.test.ts": 'import { x } from "@fixture/lib/util/x.ts"\n\nvoid x\n',
      })
      await pullRequest(root, { [changed]: "export const changed = 2\n" })
      expect(chosen(await run(root, { event: "pull_request" }))).toEqual([test])
    },
  )

  test("includes a changed test file and nothing else", async () => {
    const root = await repository()
    await pullRequest(root, { "tests/other.test.ts": "// edited\n" })
    expect(chosen(await run(root, { event: "pull_request" }))).toEqual(["tests/other.test.ts"])
  })

  test("includes a test that scans the repository for any module change", async () => {
    const root = await repository({
      "tests/scan.test.ts":
        'import { readdirSync } from "node:fs"\nimport { join } from "node:path"\n\nreaddirSync(join(import.meta.dir, ".."))\n',
    })
    await pullRequest(root, { "src/unused.ts": "export const unused = 2\n" })
    expect(chosen(await run(root, { event: "pull_request" }))).toEqual(["tests/scan.test.ts"])
  })

  test("follows the path of a module a test spawns, though it does not import it", async () => {
    const root = await repository({
      "src/cli.ts": 'import { a } from "./a.ts"\n\nconsole.log(a)\n',
      "tests/cli.test.ts":
        'const main = new URL("../src/cli.ts", import.meta.url).pathname\n\nBun.spawnSync(["bun", main])\n',
    })
    await pullRequest(root, { "src/a.ts": "export const a = 2\n" })
    expect(chosen(await run(root, { event: "pull_request" }))).toEqual([
      "tests/b.test.ts",
      "tests/cli.test.ts",
    ])
  })

  const LOADER: Record<string, string> = {
    "src/types/a/capture.ts": "export const capture = 'a'\n",
    "src/types/b/capture.ts": "export const capture = 'b'\n",
    "src/types/a/other.ts": "export const other = 1\n",
    "src/types/loader.ts": "export const load = (type: string) => import(`./${type}/capture.ts`)\n",
    "tests/loader.test.ts": 'import { load } from "../src/types/loader.ts"\n\nvoid load\n',
  }

  test.each([
    ["a module the end of the template names", "src/types/a/capture.ts", ["tests/loader.test.ts"]],
    ["another module the template names", "src/types/b/capture.ts", ["tests/loader.test.ts"]],
    ["a module of the folder the template does not name", "src/types/a/other.ts", []],
  ])("follows a dynamic import whose path is a template: %s", async (_name, changed, tests) => {
    const root = await repository(LOADER)
    await pullRequest(root, { [changed]: "export const changed = 2\n" })
    expect(chosen(await run(root, { event: "pull_request" }))).toEqual(tests)
  })

  test.each([
    [
      "a module that matches the name before the interpolation",
      "src/plugins/plugin-x.ts",
      ["tests/plugins.test.ts"],
    ],
    ["a module that does not", "src/plugins/helper.ts", []],
  ])(
    "follows a template with a relative folder and a name before the interpolation: %s",
    async (_name, changed, tests) => {
      const root = await repository({
        "src/plugins/plugin-x.ts": "export const x = 1\n",
        "src/plugins/helper.ts": "export const helper = 1\n",
        "tests/plugins.test.ts":
          "const load = (name: string) => import(`../src/plugins/plugin-${name}.ts`)\n\nvoid load\n",
      })
      await pullRequest(root, { [changed]: "export const changed = 2\n" })
      expect(chosen(await run(root, { event: "pull_request" }))).toEqual(tests)
    },
  )

  test("links nothing for a template that is neither imported nor ends in a module file", async () => {
    const root = await repository({
      "tests/command.test.ts":
        "const command = (file: string) => `./src/${file}`\n\nvoid command\n",
    })
    await pullRequest(root, { "src/unused.ts": "export const unused = 2\n" })
    expect(chosen(await run(root, { event: "pull_request" }))).toEqual([])
  })

  test("runs the tests that can read generated files when one changes, with those its source reaches", async () => {
    const root = await repository({
      "src/bundle.ts": 'export const bundle = "packages/lib/dist/index.js"\n',
      "tests/bundle.test.ts":
        'import { test } from "bun:test"\n\nimport { bundle } from "../src/bundle.ts"\n\ntest(bundle, () => {})\n',
    })
    await pullRequest(root, {
      "packages/lib/dist/index.js": "export {}\n",
      "packages/lib/dist/skill.md": "# Skill\n",
      "src/a.ts": "export const a = 2\n",
    })
    expect(chosen(await run(root, { event: "pull_request" }))).toEqual([
      "tests/b.test.ts",
      "tests/bundle.test.ts",
    ])
  })

  test("leaves out a test linked only by a path in a comment, or through another test's path", async () => {
    const root = await repository({
      "src/cited.ts": "// See src/a.ts.\n/** Like `src/a.ts`. */\nexport const cited = 1\n",
      "tests/cited.test.ts":
        'import { test } from "bun:test"\n\nimport { cited } from "../src/cited.ts"\n\ntest(`${cited}`, () => {})\n',
      "tests/reader.test.ts":
        'import { test } from "bun:test"\n\ntest("reads ./b.test.ts", () => void "./b.test.ts")\n',
    })
    await pullRequest(root, { "src/a.ts": "export const a = 2\n" })
    expect(chosen(await run(root, { event: "pull_request" }))).toEqual(["tests/b.test.ts"])
  })

  test("leaves out a test whose only link to the module is a type that Bun erases", async () => {
    const root = await repository({
      "src/types.ts": "export type Shape = { readonly size: number }\n",
      "tests/shape.test.ts":
        'import type { Shape } from "../src/types.ts"\n\nvoid (1 as unknown as Shape)\n',
    })
    await pullRequest(root, { "src/types.ts": "export type Shape = { readonly size: string }\n" })
    expect(chosen(await run(root, { event: "pull_request" }))).toEqual([])
  })
})

describe("a test that scans the repository", () => {
  test.each([
    [
      "a root anchor that lists files",
      'const root = join(import.meta.dir, "..")\nreaddirSync(root)',
    ],
    [
      "a root anchor that runs a process",
      'const root = join(import.meta.dir, "..")\nBun.spawnSync(["bun"], { cwd: root })',
    ],
    [
      "the working directory that globs",
      'new Bun.Glob("**/*.ts").scanSync({ cwd: process.cwd() })',
    ],
  ])("is recognized by %s", (_name, text) => {
    expect(scansRepository(text)).toBe(true)
  })

  test.each([
    [
      "a temporary folder that is listed",
      'const dir = await mkdtemp(join(tmpdir(), "x"))\nreaddirSync(dir)',
    ],
    [
      "an anchor on the line that names the module it spawns",
      'const main = new URL("../src/cli.ts", import.meta.url).pathname\nBun.spawnSync(["bun", main])',
    ],
    [
      "an anchor with nothing listed or spawned",
      'const root = join(import.meta.dir, "..")\nBun.file(join(root, "package.json"))',
    ],
  ])("is not recognized by %s", (_name, text) => {
    expect(scansRepository(text)).toBe(false)
  })
})

describe("the full suite", () => {
  test.each([
    [
      "Markdown",
      { "docs/guide.md": "# Guide\n" },
      /"docs\/guide\.md" .*not a TypeScript or JavaScript module/,
    ],
    ["JSON", { "data/table.json": "{}\n" }, /table\.json/],
    ["a workflow", { ".github/workflows/x.yml": "name: x\n" }, /x\.yml/],
    ["mise.toml", { "mise.toml": "[tools]\n" }, /mise\.toml/],
    ["test infrastructure", { "scripts/test-os.ts": "export {}\n" }, /test infrastructure/],
    [
      "the list of OS-sensitive tests",
      { "scripts/os-sensitive-tests.txt": "x\n" },
      /os-sensitive-tests\.txt/,
    ],
  ] as const)("runs when a pull request changes %s", async (_name, files, reason) => {
    const root = await repository()
    await pullRequest(root, files)
    const selection = await run(root, { event: "pull_request" })
    expect(selection.mode).toBe("full")
    expect(selection.reason).toMatch(reason)
  })

  test("runs when a module together with a Markdown file changes", async () => {
    const root = await repository()
    await pullRequest(root, { "src/a.ts": "export const a = 2\n", "README.md": "# x\n" })
    expect((await run(root, { event: "pull_request" })).mode).toBe("full")
  })

  test.each([
    ["a module a runner script imports", "scripts/lib/helper.ts"],
    ["a module that module imports", "scripts/lib/deeper.ts"],
  ])("runs when a pull request changes %s", async (_name, changed) => {
    const root = await repository({
      "scripts/test-os.ts": 'import { helper } from "./lib/helper.ts"\n\nvoid helper\n',
      "scripts/lib/helper.ts":
        'import { deeper } from "./deeper.ts"\n\nexport const helper = deeper\n',
      "scripts/lib/deeper.ts": "export const deeper = 1\n",
    })
    await pullRequest(root, { [changed]: "// edited\n" })
    const selection = await run(root, { event: "pull_request" })
    expect(selection.mode).toBe("full")
    expect(selection.reason).toContain("runner scripts")
  })

  test("leaves a module the runner scripts do not import to the import graph", async () => {
    const root = await repository({
      "scripts/test-os.ts": 'import { helper } from "./lib/helper.ts"\n\nvoid helper\n',
      "scripts/lib/helper.ts": "export const helper = 1\n",
    })
    await pullRequest(root, { "src/a.ts": "export const a = 2\n" })
    expect(chosen(await run(root, { event: "pull_request" }))).toEqual(["tests/b.test.ts"])
  })

  test.each([
    ["the file", "setup/preload.ts"],
    ["a module it imports", "setup/shared.ts"],
  ])(
    "runs when a pull request changes a file bunfig.toml preloads, or %s imports",
    async (_name, changed) => {
      const root = await repository({
        "bunfig.toml": '[test]\npreload = ["./setup/preload.ts"]\n',
        "setup/preload.ts": 'import "./shared.ts"\n',
        "setup/shared.ts": "export {}\n",
      })
      await pullRequest(root, { [changed]: "// edited\n" })
      const selection = await run(root, { event: "pull_request" })
      expect(selection.mode).toBe("full")
      expect(selection.reason).toContain("preloaded")
    },
  )

  test("runs when a pull request deletes a module", async () => {
    const root = await repository()
    await pullRequest(root, {}, ["src/unused.ts"])
    const selection = await run(root, { event: "pull_request" })
    expect(selection.mode).toBe("full")
    expect(selection.reason).toContain("deleted")
  })

  test("runs for a pull request into main, the release branch, whatever it changed", async () => {
    const root = await repository()
    await pullRequest(root, { "src/a.ts": "export const a = 2\n" })
    const selection = await run(root, { event: "pull_request", into: "main" })
    expect(selection.mode).toBe("full")
    expect(selection.reason).toContain("targets main")
  })

  test("selects by impact for a pull request into dev, which is not the release branch", async () => {
    const root = await repository()
    await pullRequest(root, { "src/a.ts": "export const a = 2\n" })
    expect(chosen(await run(root, { event: "pull_request", into: "dev" }))).toEqual([
      "tests/b.test.ts",
    ])
  })

  test("runs for a pull request into main even when the base cannot be read", async () => {
    const root = await repository()
    expect(await run(root, { event: "pull_request", into: "main" })).toMatchObject({
      mode: "full",
    })
  })

  test("reads the event and the target branch from the Actions environment", () => {
    expect(
      planOptions({ GITHUB_EVENT_NAME: "pull_request", GITHUB_BASE_REF: "main" }, undefined),
    ).toEqual({ event: "pull_request", into: "main", base: undefined })
    expect(planOptions({}, "dev")).toEqual({ event: undefined, into: undefined, base: "dev" })
  })

  test("covers every OS-sensitive entry for a pull request into main", async () => {
    const root = await repository()
    await pullRequest(root, { "src/a.ts": "export const a = 2\n" })
    const listed = [{ file: "tests/b.test.ts" }, { file: "tests/other.test.ts" }]
    const entries = async (into: string) =>
      entriesToRun(
        listed,
        await Effect.runPromise(
          plan(
            root,
            planOptions({ GITHUB_EVENT_NAME: "pull_request", GITHUB_BASE_REF: into }, undefined),
          ),
        ),
      )
    expect(await entries("main")).toEqual(listed)
    expect(await entries("dev")).toEqual([{ file: "tests/b.test.ts" }])
  })

  test.each([
    ["a push", "push"],
    ["a scheduled run", "schedule"],
    ["no event", undefined],
    ["an empty event", ""],
  ] as const)("runs for %s, whatever it changed", async (_name, event) => {
    const root = await repository()
    await pullRequest(root, { "src/a.ts": "export const a = 2\n" })
    const selection = await run(root, { event })
    expect(selection.mode).toBe("full")
    expect(selection.reason).toMatch(/not a pull request/)
  })
})

describe("a failure to choose", () => {
  test("runs the whole suite as a fallback when a module cannot be parsed", async () => {
    const root = await repository()
    await pullRequest(root, { "src/broken.ts": "export const = \n" })
    const selection = await run(root, { event: "pull_request" })
    expect(selection.mode).toBe("fallback")
    expect(selection.reason).toContain("src/broken.ts")
  })

  test("runs the whole suite as a fallback when a workspace manifest cannot be decoded", async () => {
    const root = await repository({ "packages/bad/package.json": "{ not json" })
    await pullRequest(root, { "src/a.ts": "export const a = 2\n" })
    const selection = await run(root, { event: "pull_request" })
    expect(selection.mode).toBe("fallback")
    expect(selection.reason).toContain("packages/bad/package.json")
  })

  test("runs the whole suite as a fallback when the root manifest is missing", async () => {
    const root = await repository()
    await rm(join(root, "package.json"))
    expect((await Effect.runPromise(select(root, ["src/a.ts"]))).mode).toBe("fallback")
  })

  test("runs the whole suite as a fallback when the pull request changes nothing", async () => {
    const root = await repository()
    await pullRequest(root, {})
    const selection = await run(root, { event: "pull_request" })
    expect(selection).toEqual({ mode: "fallback", reason: "no changed file was found" })
  })

  test("runs the whole suite as a fallback for a checkout with a single commit", async () => {
    const root = await repository()
    const selection = await run(root, { event: "pull_request" })
    expect(selection.mode).toBe("fallback")
    expect(selection.reason).toContain("cannot be read")
  })

  test("runs the whole suite as a fallback when HEAD is an ordinary commit, which would hide the rest of the branch", async () => {
    const root = await repository()
    await write(root, { "src/a.ts": "export const a = 2\n" })
    await commit(root, "second")
    const selection = await run(root, { event: "pull_request" })
    expect(selection.mode).toBe("fallback")
    expect(selection.reason).toContain("HEAD^2")
  })

  test("runs the whole suite as a fallback for a depth 1 checkout of the merge commit", async () => {
    const root = await repository()
    await pullRequest(root, { "src/a.ts": "export const a = 2\n" })
    const shallow = await mkdtemp(join(tmpdir(), "test-impact-shallow-"))
    roots.push(shallow)
    await $`git clone --quiet --depth 1 ${pathToFileURL(root).href} ${join(shallow, "clone")}`
      .env(env)
      .quiet()
    const selection = await run(join(shallow, "clone"), { event: "pull_request" })
    expect(selection.mode).toBe("fallback")
    expect(selection.reason).toContain("fetch-depth 2")
  })

  test("runs the whole suite as a fallback for a named base that does not exist, or looks like an option", async () => {
    const root = await repository()
    for (const base of ["no-such-branch", "--output=x"]) {
      const selection = await run(root, { base })
      expect(selection.mode, base).toBe("fallback")
      expect(selection.reason, base).toContain("cannot be read")
    }
  })
})

describe("a named base", () => {
  test("selects from the committed, uncommitted and new files since the base forked", async () => {
    const root = await repository()
    await git(root, "switch", "--quiet", "--create", "topic")
    await write(root, { "src/a.ts": "export const a = 2\n" })
    await commit(root, "change a")
    await write(root, { "tests/other.test.ts": "// edited, not committed\n" })
    await write(root, { "tests/new.test.ts": 'import "../src/unused.ts"\n' })
    expect(chosen(await run(root, { base: "main" }))).toEqual([
      "tests/b.test.ts",
      "tests/new.test.ts",
      "tests/other.test.ts",
    ])
  })

  test("takes the base over the event", async () => {
    const root = await repository()
    await write(root, { "src/a.ts": "export const a = 2\n" })
    expect(chosen(await run(root, { base: "main", event: "push" }))).toEqual(["tests/b.test.ts"])
  })
})

describe("the command", () => {
  /** A stand-in for `bun test` that records what it was asked to run and answers with `code`. */
  const runner = (code: number) => {
    const calls: Array<{ args: ReadonlyArray<string>; parallel: boolean; shard?: Shard }> = []
    return {
      calls,
      run: (args: ReadonlyArray<string>, parallel: boolean, _root?: string, shard?: Shard) => {
        calls.push({ args, parallel, ...(shard === undefined ? {} : { shard }) })
        return Promise.resolve(code)
      },
    }
  }

  /** The step output file a run writes to, and what it holds afterwards (nothing if never written). */
  const stepOutput = async () => {
    const folder = await mkdtemp(join(tmpdir(), "test-impact-output-"))
    roots.push(folder)
    const file = join(folder, "output.txt")
    return { file, text: () => (existsSync(file) ? readFile(file, "utf8") : Promise.resolve("")) }
  }

  test("plan prints the choice and runs and writes nothing", async () => {
    const root = await repository()
    await pullRequest(root, { "src/a.ts": "export const a = 2\n" })
    const output = await stepOutput()
    const tests = runner(0)
    await Effect.runPromise(
      main(
        ["plan"],
        { GITHUB_EVENT_NAME: "pull_request", GITHUB_OUTPUT: output.file },
        root,
        tests.run,
      ),
    )
    expect(tests.calls).toEqual([])
    expect(await output.text()).toBe("")
  })

  test("plan and run refuse unknown arguments", async () => {
    const root = await repository()
    const output = await stepOutput()
    for (const args of [
      [],
      ["other"],
      ["plan", "--base"],
      ["plan", "--head", "x"],
      ["run", "a", "b", "c"],
      ["run", "--shard"],
      ["run", "--shard", "0/2"],
      ["run", "--shard", "3/2"],
      ["run", "--shard", "1/2", "--shard", "2/2"],
    ]) {
      process.exitCode = 0
      await Effect.runPromise(main(args, { GITHUB_OUTPUT: output.file }, root))
      expect(process.exitCode, args.join(" ")).toBe(2)
    }
    expect(await output.text()).toBe("")
  })

  test("run runs the chosen files in parallel and exits with the code of the run", async () => {
    const root = await repository()
    await pullRequest(root, { "src/a.ts": "export const a = 1 // edited\n" })
    const tests = runner(3)
    await Effect.runPromise(main(["run"], { GITHUB_EVENT_NAME: "pull_request" }, root, tests.run))
    expect(tests.calls).toEqual([{ args: ["./tests/b.test.ts"], parallel: true }])
    expect(process.exitCode).toBe(3)
  })

  test("run starts every test file, with no filter, for the full suite", async () => {
    const root = await repository()
    const tests = runner(0)
    await Effect.runPromise(main(["run"], { GITHUB_EVENT_NAME: "push" }, root, tests.run))
    expect(tests.calls).toEqual([{ args: [], parallel: true }])
  })

  test("run starts every test file for a pull request into main", async () => {
    const root = await repository()
    await pullRequest(root, { "src/a.ts": "export const a = 2\n" })
    const tests = runner(0)
    await Effect.runPromise(
      main(
        ["run"],
        { GITHUB_EVENT_NAME: "pull_request", GITHUB_BASE_REF: "main" },
        root,
        tests.run,
      ),
    )
    expect(tests.calls).toEqual([{ args: [], parallel: true }])
  })

  test("run starts no test when the change reaches none, rather than every test", async () => {
    const root = await repository()
    await pullRequest(root, { "src/unused.ts": "export const unused = 2\n" })
    const tests = runner(1)
    await Effect.runPromise(main(["run"], { GITHUB_EVENT_NAME: "pull_request" }, root, tests.run))
    expect(tests.calls).toEqual([])
    expect(process.exitCode ?? 0).toBe(0)
  })

  describe("the mode it writes for the step that records the tested tree", () => {
    /** Runs `run` for `env` in a repository whose pull request changes `a.ts`, and reads the output. */
    const written = async (
      env: Record<string, string | undefined>,
      code: number,
      shape: "pull request" | "single commit" = "pull request",
    ) => {
      const root = await repository()
      if (shape === "pull request") await pullRequest(root, { "src/a.ts": "export const a = 2\n" })
      const output = await stepOutput()
      const tests = runner(code)
      await Effect.runPromise(
        main(["run"], { ...env, GITHUB_OUTPUT: output.file }, root, tests.run),
      )
      return { text: await output.text(), calls: tests.calls }
    }

    test.each([
      ["a push", { GITHUB_EVENT_NAME: "push" }, "mode=full\n"],
      [
        "a pull request into main",
        { GITHUB_EVENT_NAME: "pull_request", GITHUB_BASE_REF: "main" },
        "mode=full\n",
      ],
      [
        "a pull request into dev",
        { GITHUB_EVENT_NAME: "pull_request", GITHUB_BASE_REF: "dev" },
        "mode=impact\n",
      ],
    ])("is the choice after the tests passed, for %s", async (_name, env, text) => {
      expect((await written(env, 0)).text).toBe(text)
    })

    test("is fallback, with every test run, when the choice failed", async () => {
      const { text, calls } = await written(
        { GITHUB_EVENT_NAME: "pull_request" },
        0,
        "single commit",
      )
      expect(calls).toEqual([{ args: [], parallel: true }])
      expect(text).toBe("mode=fallback\n")
    })

    test.each([
      ["a push", { GITHUB_EVENT_NAME: "push" }],
      ["a pull request into dev", { GITHUB_EVENT_NAME: "pull_request", GITHUB_BASE_REF: "dev" }],
    ])("is not written when the tests failed, for %s", async (_name, env) => {
      expect((await written(env, 1)).text).toBe("")
    })

    test("is written once, and only by run", async () => {
      const root = await repository()
      const output = await stepOutput()
      await Effect.runPromise(
        main(
          ["plan"],
          { GITHUB_EVENT_NAME: "push", GITHUB_OUTPUT: output.file },
          root,
          runner(0).run,
        ),
      )
      expect(await output.text()).toBe("")
      await Effect.runPromise(
        main(
          ["run"],
          { GITHUB_EVENT_NAME: "push", GITHUB_OUTPUT: output.file },
          root,
          runner(0).run,
        ),
      )
      expect(await output.text()).toBe("mode=full\n")
    })

    test("is named after the shard, so the jobs of a matrix keep theirs apart", async () => {
      const root = await repository()
      const output = await stepOutput()
      const tests = runner(0)
      await Effect.runPromise(
        main(
          ["run", "--shard", "2/3"],
          { GITHUB_EVENT_NAME: "push", GITHUB_OUTPUT: output.file },
          root,
          tests.run,
        ),
      )
      expect(tests.calls).toEqual([{ args: [], parallel: true, shard: { index: 2, count: 3 } }])
      expect(await output.text()).toBe("mode-2=full\n")
    })

    test("fails the run, and records nothing, when the output cannot be written", async () => {
      const root = await repository()
      const output = join(await mkdtemp(join(tmpdir(), "test-impact-missing-")), "no", "output.txt")
      roots.push(dirname(dirname(output)))
      await Effect.runPromise(
        main(["run"], { GITHUB_EVENT_NAME: "push", GITHUB_OUTPUT: output }, root, runner(0).run),
      )
      expect(process.exitCode).toBe(1)
      expect(existsSync(output)).toBe(false)
    })
  })

  describe("with --reuse", () => {
    const saved = () => {
      const calls: Array<ReadonlyArray<string> | "all"> = []
      return {
        calls,
        run: (files: ReadonlyArray<string> | "all") => (calls.push(files), Promise.resolve(0)),
      }
    }

    test("a pull request into dev repeats saved results, and a whole suite is not recorded as fresh", async () => {
      const root = await repository()
      await pullRequest(root, { "package.json": "{}\n" })
      const [output, tests, reused] = [await stepOutput(), runner(0), saved()]
      const env = {
        GITHUB_EVENT_NAME: "pull_request",
        GITHUB_BASE_REF: "dev",
        GITHUB_OUTPUT: output.file,
      }
      await Effect.runPromise(main(["run", "--reuse"], env, root, tests.run, reused.run))
      await mkdir(join(root, RESULTS), { recursive: true })
      await Effect.runPromise(main(["run", "--reuse"], env, root, tests.run, reused.run))
      expect(tests.calls).toEqual([])
      expect(reused.calls).toEqual(["all", "all"])
      expect(await output.text()).toBe("mode=full\nmode=reused\n")
    })

    test("a push and a pull request into main run their tests", async () => {
      const root = await repository()
      const [tests, reused] = [runner(0), saved()]
      for (const env of [
        { GITHUB_EVENT_NAME: "push" },
        { GITHUB_EVENT_NAME: "pull_request", GITHUB_BASE_REF: "main" },
      ])
        await Effect.runPromise(main(["run", "--reuse"], env, root, tests.run, reused.run))
      expect(tests.calls).toHaveLength(2)
      expect(reused.calls).toEqual([])
    })
  })

  test("run passes the options of the test:run task, then the files", () => {
    const task = (Bun.TOML.parse(readFileSync(join(repoRoot, "mise.toml"), "utf8")) as MiseFile)
      .tasks["test:run"]
    expect(["bun", ...bunTestArguments([], true, undefined, "linux")].join(" ")).toEqual(
      task?.run ?? "",
    )
    expect(bunTestArguments([], true, undefined, "win32")).toContain(
      "--timings=scripts/test-timings-windows.json",
    )
    expect(bunTestArguments(["./a.test.ts", "-t", "x y"], false)).toEqual([
      "test",
      "--timeout",
      "30000",
      "./a.test.ts",
      "-t",
      "x y",
    ])
  })

  test("runs every file for the full suite and none for an empty impact", () => {
    expect(testFiles({ mode: "full", reason: "x" })).toBe("all")
    expect(testFiles({ mode: "impact", reason: "x", tests: [], total: 3 })).toBe("none")
    expect(testFiles({ mode: "impact", reason: "x", tests: ["a.test.ts"], total: 3 })).toEqual([
      "a.test.ts",
    ])
  })
})

describe("a file name printed in the log", () => {
  // A line that starts with `::` is a workflow command, and a pull request can name a file with a
  // line break in it. Windows cannot hold such a name.
  const NAME = "\n::error::injected"
  const lines = (text: string) => text.split("\n")
  const startsCommand = (text: string) => lines(text).some((line) => line.startsWith("::"))

  test.skipIf(process.platform === "win32")(
    "shows a file the full suite is blamed on as one quoted line",
    async () => {
      const root = await repository()
      await pullRequest(root, { [`docs/${NAME}.md`]: "# x\n" })
      const text = describeSelection(await run(root, { event: "pull_request" }))
      expect(startsCommand(text)).toBe(false)
      expect(lines(text)).toHaveLength(1)
      expect(text).toContain(JSON.stringify(`docs/${NAME}.md`))
    },
  )

  test.skipIf(process.platform === "win32")(
    "shows a module that cannot be parsed as one quoted line",
    async () => {
      const root = await repository()
      await pullRequest(root, { [`src/${NAME}.ts`]: "export const = \n" })
      const selection = await run(root, { event: "pull_request" })
      expect(selection.mode).toBe("fallback")
      const text = describeSelection(selection)
      expect(startsCommand(text)).toBe(false)
      expect(lines(text)).toHaveLength(1)
    },
  )

  test("shows each selected test file as one quoted line", () => {
    const text = describeSelection({
      mode: "impact",
      reason: "1 changed module reaches 1 of 2 test files",
      tests: [`tests/x${NAME}.test.ts`],
      total: 2,
    })
    expect(startsCommand(text)).toBe(false)
    expect(lines(text)).toHaveLength(2)
    expect(lines(text)[1]).toStartWith('  "tests/x')
  })

  test("escapes the control characters of any text, and leaves the rest as it is", () => {
    expect(printable("a\nb\r\u001b[31m\u2028\u007f")).toBe(
      "a\\u000ab\\u000d\\u001b[31m\\u2028\\u007f",
    )
    expect(printable('plain "quoted" text, ünïcode ✓')).toBe('plain "quoted" text, ünïcode ✓')
  })
})

describe("this repository", () => {
  test("keeps every test infrastructure file the selection watches", () => {
    for (const file of TEST_INFRASTRUCTURE)
      expect(existsSync(join(repoRoot, file)), file).toBe(true)
  })

  test("builds a graph and selects fewer tests than the suite for a module few tests reach", async () => {
    const selection = await Effect.runPromise(select(repoRoot, ["scripts/commit-title.ts"]))
    const tests = chosen(selection)
    expect(tests).toContain("scripts/commit-title.test.ts")
    expect(tests.length).toBeLessThan((selection as { total: number }).total)
    for (const file of tests) expect(existsSync(join(repoRoot, file)), file).toBe(true)
  })

  test("runs everything for a module the runner scripts import, and for none of the product", async () => {
    const selection = await Effect.runPromise(select(repoRoot, ["scripts/reconcile-git.ts"]))
    expect(selection.mode).toBe("full")
    expect(selection.reason).toContain("runner scripts")
    // The runner scripts name no product module, so a change to one still selects by impact.
    const product = ["packages/core/src/state/store.ts", "packages/runtime/src/cli/main.ts"]
    expect((await Effect.runPromise(select(repoRoot, product))).mode).toBe("impact")
  })

  test("runs everything for the test preload and the lockfile", async () => {
    for (const file of ["scripts/test-setup.ts", "bun.lock"])
      expect((await Effect.runPromise(select(repoRoot, [file]))).mode, file).toBe("full")
  })
})
