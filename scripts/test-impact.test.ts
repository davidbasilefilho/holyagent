import { afterEach, describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { pathToFileURL } from "node:url"

import { $ } from "bun"
import { Effect } from "effect"

import { isolatedGitEnv } from "./git.ts"
import { RESULTS } from "./test-cache.ts"
import { scannedFolders } from "./test-graph.ts"
import {
  describeSelection,
  main,
  plan,
  planOptions,
  printable,
  TEST_INFRASTRUCTURE,
  type Selection,
  type Shard,
} from "./test-impact.ts"
import { entriesToRun } from "./test-os.ts"

const repoRoot = join(import.meta.dir, "..")
const env = { ...process.env, ...isolatedGitEnv }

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
})

describe("a change in Blood", () => {
  const blood = (name: string, ...fields: ReadonlyArray<string>) =>
    `Package {\n    name: "${name}"\n${fields.map((field) => `    ${field}\n`).join("")}}\n`
  /** Two programs, one of which uses the library, and the tests that build each. */
  const PROGRAMS: Record<string, string> = {
    "native/lib/package.blood": blood("lib", 'src: "src"'),
    "native/lib/src/lib.blood": "package lib\n",
    "native/lib/src/lib_tests.blood": "package lib\n",
    "native/app/package.blood": blood(
      "app",
      'entry: "app.main"',
      'deps: [Dep { name: "lib" }, Dep { name: "far", source: .Git { url: "x", tag: "v1" } }]',
    ),
    "native/app/main.blood": "package app\n",
    "native/tool/package.blood": blood("tool", 'entry: "tool.main"'),
    "native/tool/main.blood": "package tool\n",
    "mise.toml": '[tasks."build:app"]\nrun = "blood build app.main"\n',
    "tests/app.test.ts": 'import { $ } from "bun"\n\nawait $`mise run build:app`\n',
    "tests/tool.test.ts": 'import { $ } from "bun"\n\nawait $`blood build tool.main`\n',
  }

  test.each([
    ["a package runs the tests of the programs that use it", "native/lib/src/lib.blood", ["app"]],
    ["a manifest runs those of its package", "native/lib/package.blood", ["app"]],
    ["one program leaves the tests of the others", "native/tool/main.blood", ["tool"]],
    ["a Blood test runs no Bun test", "native/lib/src/lib_tests.blood", []],
  ])("of %s", async (_name, changed, tests) => {
    const root = await repository(PROGRAMS)
    const text = PROGRAMS[changed] ?? ""
    await pullRequest(root, { [changed]: `${text}\n` })
    expect(chosen(await run(root, { event: "pull_request" }))).toEqual(
      tests.map((name) => `tests/${name}.test.ts`),
    )
  })
})

describe("a new version of the product", () => {
  const manifest = (version: string) => JSON.stringify({ private: true, version })
  const VERSIONED: Record<string, string> = {
    "package.json": manifest("0.1.0"),
    "bun.lock": '"app": "0.1.0"\n"other": "2.0.0"\n',
    "packages/lib/dist/plugin.json": manifest("0.1.0"),
    "tests/version.test.ts":
      'import manifest from "../package.json"\n\nif (manifest.version === "") throw new Error()\n',
  }
  const bump = {
    "package.json": manifest("0.2.0"),
    "bun.lock": '"app": "0.2.0"\n"other": "2.0.0"\n',
    "packages/lib/dist/plugin.json": manifest("0.2.0"),
  }

  test("runs only the tests that read it", async () => {
    const root = await repository(VERSIONED)
    await pullRequest(root, bump)
    expect(chosen(await run(root, { event: "pull_request" }))).toEqual(["tests/version.test.ts"])
  })

  test("runs every test when the lockfile changes a dependency too", async () => {
    const root = await repository(VERSIONED)
    await pullRequest(root, { ...bump, "bun.lock": '"app": "0.2.0"\n"other": "3.0.0"\n' })
    const selection = await run(root, { event: "pull_request" })
    expect(selection).toMatchObject({ mode: "full" })
    expect(selection.reason).toContain("bun.lock")
  })
})

describe("a change to mise.toml", () => {
  const mise = (tool: string, command: string, check = "bun test") =>
    `[tools]\nbun = "${tool}"\n\n[tasks.pack]\ndepends = "part"\nrun = "${command}"\n\n[tasks.test]\nrun = "${check}"\n`

  test.each([
    ["a task runs the tests that run it", mise("1", "bun src/b.ts"), ["tests/pack.test.ts"]],
    [
      "a task runs the tests of one that depends on it",
      `${mise("1", "bun src/a.ts")}\n[tasks.part]\nrun = "echo new"\n`,
      ["tests/pack.test.ts"],
    ],
    ["a tool runs every test", mise("2", "bun src/a.ts"), undefined],
    ["how the tests run does too", mise("1", "bun src/a.ts", "bun test --bail"), undefined],
  ])("in %s", async (_name, text, tests) => {
    const root = await repository({
      "mise.toml": mise("1", "bun src/a.ts"),
      "tests/pack.test.ts": 'import { $ } from "bun"\n\nawait $`mise run pack`\n',
    })
    await pullRequest(root, { "mise.toml": text })
    const selection = await run(root, { event: "pull_request" })
    if (tests === undefined) expect(selection.mode).toBe("full")
    else expect(chosen(selection)).toEqual(tests)
  })
})

describe("a change to a file that is no module", () => {
  test("runs the tests that name it, or reach it through the links of a document", async () => {
    const root = await repository({
      "docs/index.md": "[guide](guide.md)\n",
      "docs/guide.md": "# Guide\n",
      "docs/alone.md": "# Alone\n",
      "tests/docs.test.ts": 'await Bun.file("docs/index.md").text()\n',
    })
    await pullRequest(root, { "docs/guide.md": "# Better\n", "docs/alone.md": "# Better\n" })
    expect(chosen(await run(root, { event: "pull_request" }))).toEqual(["tests/docs.test.ts"])
  })

  test("runs a test that joins the list of OS-sensitive ones", async () => {
    const root = await repository({ "scripts/os-sensitive-tests.txt": "tests/b.test.ts\n" })
    await pullRequest(root, {
      "scripts/os-sensitive-tests.txt": "tests/b.test.ts\ntests/other.test.ts\n",
    })
    expect(chosen(await run(root, { event: "pull_request" }))).toEqual(["tests/other.test.ts"])
  })
})

test("a deleted module runs the tests that still reach it", async () => {
  const root = await repository()
  await pullRequest(root, {}, ["src/a.ts"])
  expect(chosen(await run(root, { event: "pull_request" }))).toEqual(["tests/b.test.ts"])
})

describe("the folder a test lists", () => {
  test.each([
    [
      "the repository, by a root anchor that lists files",
      'const root = join(import.meta.dir, "..")\nreaddirSync(root)',
    ],
    [
      "the repository, by a root anchor that runs a process",
      'const root = join(import.meta.dir, "..")\nBun.spawnSync(["bun"], { cwd: root })',
    ],
    [
      "the repository, by the working directory that globs",
      'new Bun.Glob("**/*.ts").scanSync({ cwd: process.cwd() })',
    ],
  ])("is %s", (_name, text) => {
    expect(scannedFolders("tests/scan.test.ts", text)).toContain(".")
  })
})

describe("the full suite", () => {
  test.each([
    ["test infrastructure", { "scripts/test-os.ts": "export {}\n" }, /test infrastructure/],
    ["a manifest", { "packages/x/package.json": "{}\n" }, /sets up the tools/],
    ["a file at the root", { "tsconfig.json": "{}\n" }, /sets up the tools/],
    ["a workflow", { ".github/workflows/x.yml": "on: push\n" }, /sets up the tools/],
  ] as const)("runs when a pull request changes %s", async (_name, files, reason) => {
    const root = await repository()
    await pullRequest(root, files)
    const selection = await run(root, { event: "pull_request" })
    expect(selection.mode).toBe("full")
    expect(selection.reason).toMatch(reason)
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

  test("runs for a pull request into main, the release branch, whatever it changed", async () => {
    const root = await repository()
    await pullRequest(root, { "src/a.ts": "export const a = 2\n" })
    const selection = await run(root, { event: "pull_request", into: "main" })
    expect(selection.mode).toBe("full")
    expect(selection.reason).toContain("targets main")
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
    ["no event", undefined],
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

  test("run runs the chosen files in parallel and exits with the code of the run", async () => {
    const root = await repository()
    await pullRequest(root, { "src/a.ts": "export const a = 1 // edited\n" })
    const tests = runner(3)
    await Effect.runPromise(main(["run"], { GITHUB_EVENT_NAME: "pull_request" }, root, tests.run))
    expect(tests.calls).toEqual([{ args: ["./tests/b.test.ts"], parallel: true }])
    expect(process.exitCode).toBe(3)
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
})

describe("a file name printed in the log", () => {
  // A line that starts with `::` is a workflow command, and a pull request can name a file with a
  // line break in it.
  const NAME = "\n::error::injected"
  const lines = (text: string) => text.split("\n")
  const startsCommand = (text: string) => lines(text).some((line) => line.startsWith("::"))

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
})
