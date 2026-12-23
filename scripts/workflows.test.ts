import { describe, expect, test } from "bun:test"
import {
  existsSync,
  mkdirSync,
  mkdtempSync as createTemp,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join, relative } from "node:path"

import { $ } from "bun"

import { publicationAttempts } from "./dev-prerelease-recovery.ts"
import { previewPackages } from "./npm-preview.ts"
import { entriesToRun, OS_SENSITIVE_LIST, parseOsSensitiveList } from "./test-os.ts"

// Refuse fixtures under an existing repository, even when the system temp directory is overridden.
const mkdtempSync = (prefix: string) => {
  const dir = createTemp(prefix)
  const probe = Bun.spawnSync(["git", "-C", dir, "rev-parse", "--show-toplevel"], {
    stdout: "pipe",
    stderr: "pipe",
  })
  if (probe.exitCode !== 128) {
    rmSync(dir, { recursive: true, force: true })
    throw new Error("Fixture temp directory is inside a Git repository or Git is unavailable")
  }
  return dir
}

const repoRoot = join(import.meta.dir, "..")
const githubDir = join(repoRoot, ".github")

/** Every workflow and every local composite action under `.github`, as paths relative to the root. */
const files = (): string[] =>
  [
    ...readdirSync(join(githubDir, "workflows")).map((name) => join(githubDir, "workflows", name)),
    ...readdirSync(join(githubDir, "actions"), { recursive: true })
      .map((entry) => join(githubDir, "actions", String(entry)))
      .filter((path) => path.endsWith("action.yml")),
  ]
    .filter((path) => /\.ya?ml$/.test(path))
    // Forward slashes on every platform: the assertions below name paths as GitHub does.
    .map((path) => relative(repoRoot, path).replaceAll("\\", "/"))
    .sort()

const read = (file: string) => readFileSync(join(repoRoot, file), "utf8")
const parse = (file: string) => Bun.YAML.parse(read(file)) as Record<string, unknown>

/** The `uses:` values of a parsed workflow or action: job-level calls and every step. */
const parsedUses = (document: Record<string, unknown>): string[] => {
  const found: string[] = []
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) value.forEach(visit)
    else if (value !== null && typeof value === "object")
      for (const [key, inner] of Object.entries(value)) {
        if (key === "uses" && typeof inner === "string") found.push(inner)
        else visit(inner)
      }
  }
  visit(document)
  return found
}

/** `uses:` lines of the raw text with their trailing comment, which the YAML parser drops. */
const usesLines = (text: string): Array<{ value: string; comment: string }> =>
  [...text.matchAll(/^\s*(?:-\s+)?uses:\s*(\S+)[ \t]*(#.*)?$/gm)].map(([, value, comment]) => ({
    value: value ?? "",
    comment: comment ?? "",
  }))

const isLocal = (uses: string) => uses.startsWith("./")

describe("the workflows", () => {
  test.each(files())(
    "%s pins every external action to a commit SHA with a version comment",
    (file) => {
      const lines = usesLines(read(file))
      // The raw scan and the parsed document must see the same `uses:` entries, so a form the scan
      // does not match cannot slip past unchecked.
      expect(lines.map(({ value }) => value).sort()).toEqual(parsedUses(parse(file)).sort())
      for (const { value, comment } of lines.filter(({ value }) => !isLocal(value))) {
        expect(value).toMatch(/^[\w.-]+\/[\w.-]+(\/[\w./-]+)?@[0-9a-f]{40}$/)
        expect(comment).toMatch(/^# v\d+\.\d+\.\d+$/)
      }
    },
  )

  test.each(files())("%s has read-only permissions at the top", (file) => {
    const document = parse(file)
    if (file.includes("/workflows/")) expect(document["permissions"]).toEqual({ contents: "read" })
    else expect(document["permissions"]).toBeUndefined()
  })

  test("only authorized job permissions grant write access", () => {
    const grants = files().flatMap((file) => {
      const jobs = (parse(file)["jobs"] ?? {}) as Record<
        string,
        { permissions?: Record<string, unknown> }
      >
      return Object.entries(jobs).flatMap(([id, job]) =>
        Object.entries(job.permissions ?? {})
          .filter(([, value]) => value === "write")
          .map(([permission]) => `${file}#${id}:${permission}`),
      )
    })
    expect(grants.sort()).toEqual([
      ".github/workflows/dev.yml#prerelease:contents",
      ".github/workflows/dev.yml#publish:id-token",
      ".github/workflows/pr.yml#reconcile:id-token",
      ".github/workflows/stable.yml#publish:id-token",
      ".github/workflows/stable.yml#release:contents",
    ])
  })

  test("only the tag and release jobs hold contents: write", () => {
    const writers = files().flatMap((file) => {
      const document = parse(file)
      const jobs = (document["jobs"] ?? {}) as Record<
        string,
        { permissions?: Record<string, unknown> }
      >
      return Object.entries(jobs)
        .filter(([, job]) => job.permissions?.contents === "write")
        .map(([id]) => `${file}#${id}`)
    })
    expect(writers.sort()).toEqual([
      ".github/workflows/dev.yml#prerelease",
      ".github/workflows/stable.yml#release",
    ])
  })

  test("only the protected publishing jobs hold id-token: write", () => {
    const writers = files().flatMap((file) => {
      const document = parse(file)
      const jobs = (document["jobs"] ?? {}) as Record<
        string,
        { permissions?: Record<string, unknown> }
      >
      return Object.entries(jobs)
        .filter(([, job]) => job.permissions?.["id-token"] === "write")
        .map(([id]) => `${file}#${id}`)
    })
    expect(writers.sort()).toEqual([
      ".github/workflows/dev.yml#publish",
      ".github/workflows/pr.yml#reconcile",
      ".github/workflows/stable.yml#publish",
    ])
  })
})

test("npm preview authority is opt-in and runs protected code without PR event or artifact inputs", () => {
  const file = ".github/workflows/pr.yml"
  const workflow = parse(file)
  const trigger = workflow["on"] as Record<string, unknown>
  expect(Object.keys(trigger).sort()).toEqual(["push", "schedule", "workflow_dispatch"])
  expect(trigger["push"]).toEqual({ branches: ["dev"] })
  const jobs = workflow["jobs"] as Record<
    string,
    {
      if: string
      environment: string
      needs?: string
      permissions?: Record<string, unknown>
      steps: Array<{ with?: Record<string, unknown>; run?: string }>
    }
  >
  const job = jobs["reconcile"]!
  expect(Object.keys(jobs)).toEqual(["source", "reconcile"])
  expect(job.environment).toBe("npm-pr")
  expect(job.needs).toBe("source")
  expect(jobs.source?.if).toContain("vars.NPM_PREVIEW_ENABLED == 'true'")
  expect(jobs.source?.if).toContain("github.ref_protected")
  expect(jobs.source?.if).toContain("github.event_name == 'schedule'")
  expect(jobs.source?.permissions?.["id-token"]).toBeUndefined()
  expect(job.steps[0]?.run).toContain(".protected == true")
  expect(job.steps[0]?.run).toContain('[[ "$actual" != "$EXPECTED_SHA" ]]')
  expect(job.steps[1]?.with).toEqual({
    ref: "${{ needs.source.outputs.sha }}",
    "persist-credentials": false,
  })
  const source = read(file)
  expect(source).toContain("--frozen-lockfile --ignore-scripts")
  expect(source).not.toMatch(
    /pull_request_target|workflow_run|download-artifact|NPM_TOKEN|PREVIEW_REVIEWERS|secrets\./,
  )
})

describe("pr.yml when protected dev moves", () => {
  const file = ".github/workflows/pr.yml"
  type Step = { id?: string; if?: string; run?: string }
  const jobs = parse(file)["jobs"] as Record<string, { if?: string; steps: Step[] }>
  const sha = "1".repeat(40)
  const newer = "2".repeat(40)
  const branch = (head: string, protectedBranch = true) =>
    JSON.stringify({ name: "dev", protected: protectedBranch, commit: { sha: head } })

  /** Runs the step's script with `gh` answering as the branch API does, or failing. */
  const runStep = (
    step: Step | undefined,
    env: Record<string, string>,
    answer: string | undefined,
  ) => {
    const dir = mkdtempSync(join(tmpdir(), "pr-moved-"))
    try {
      const output = join(dir, "github-output")
      const stub = answer === undefined ? "gh() { return 1; }" : `gh() { printf '%s' "$ANSWER"; }`
      const result = Bun.spawnSync(["bash", "-c", `${stub}\n${step?.run ?? "exit 2"}`], {
        cwd: dir,
        env: { ...process.env, GITHUB_OUTPUT: output, ANSWER: answer ?? "", ...env },
        stdout: "pipe",
        stderr: "pipe",
      })
      return {
        code: result.exitCode,
        stdout: result.stdout.toString(),
        output: existsSync(output) ? readFileSync(output, "utf8") : "",
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
  const notice = "::notice title=Protected dev moved::"

  describe("the source job", () => {
    const step = jobs["source"]?.steps[0]
    const push = { GITHUB_EVENT_NAME: "push", GITHUB_SHA: sha }

    test("hands on the pushed commit while dev still is it", () => {
      expect(runStep(step, push, branch(sha))).toMatchObject({ code: 0, output: `sha=${sha}\n` })
    })

    test("ends cleanly with a notice and no commit once dev has moved past the push", () => {
      const result = runStep(step, push, branch(newer))
      expect(result.code).toBe(0)
      expect(result.stdout).toContain(notice)
      expect(result.output).toBe("")
    })

    test("takes the current dev for a scheduled run, whichever commit the run belongs to", () => {
      const result = runStep(
        step,
        { GITHUB_EVENT_NAME: "schedule", GITHUB_SHA: sha },
        branch(newer),
      )
      expect(result).toMatchObject({ code: 0, output: `sha=${newer}\n` })
    })

    test("still fails when dev cannot be read, is not protected or is not a commit", () => {
      for (const answer of [undefined, branch(sha, false), branch("not-a-sha"), ""]) {
        const result = runStep(step, push, answer)
        expect(result.code, String(answer)).not.toBe(0)
        expect(result.stdout, String(answer)).not.toContain(notice)
        expect(result.output, String(answer)).toBe("")
      }
    })
  })

  describe("the reconcile job", () => {
    const reconcile = jobs["reconcile"]
    const recheck = reconcile?.steps[0]
    const given = { EXPECTED_SHA: sha }

    test("is skipped when the source job found dev moved", () => {
      expect(reconcile?.if).toBe("needs.source.outputs.sha != ''")
    })

    test("rechecks dev before anything else and runs on only while dev still is the given commit", () => {
      expect(recheck?.id).toBe("recheck")
      expect(runStep(recheck, given, branch(sha))).toEqual({ code: 0, stdout: "", output: "" })
      const moved = runStep(recheck, given, branch(newer))
      expect(moved.code).toBe(0)
      expect(moved.stdout).toContain(notice)
      expect(moved.output).toBe("moved=true\n")
      // No step after the recheck, the checkout of source code included, runs once dev has moved.
      const later = reconcile?.steps.slice(1) ?? []
      expect(later.length).toBeGreaterThan(0)
      for (const { if: condition } of later)
        expect(condition).toBe("steps.recheck.outputs.moved != 'true'")
    })

    test("still fails when dev cannot be read, is not protected or the given commit is not one", () => {
      for (const [env, answer] of [
        [given, undefined],
        [given, branch(sha, false)],
        [given, ""],
        [{ EXPECTED_SHA: "main" }, branch(sha)],
      ] as const) {
        const result = runStep(recheck, env, answer)
        expect(result.code, String(answer)).not.toBe(0)
        expect(result.stdout, String(answer)).not.toContain(notice)
        expect(result.output, String(answer)).toBe("")
      }
    })
  })
})

describe("publication authority", () => {
  test.each(["stable", "dev"])(
    "%s npm job requires its own environment and a protected ref",
    (name) => {
      const jobs = parse(`.github/workflows/${name}.yml`)["jobs"] as Record<
        string,
        { environment?: string; if?: string }
      >
      expect(jobs["publish"]?.environment).toBe(`npm-${name}`)
      expect(jobs["publish"]?.if).toContain("github.ref_protected")
      expect(jobs["publish"]?.if).toBe(
        name === "stable"
          ? "github.ref == 'refs/heads/main' && github.ref_protected"
          : "github.ref == 'refs/heads/dev' && github.ref_protected",
      )
    },
  )

  test("dev recovery can write only GitHub state from the protected push and never masks a failed publish", () => {
    const dev = parse(".github/workflows/dev.yml") as {
      on: Record<string, unknown>
      jobs: Record<
        string,
        {
          needs?: string | string[]
          if?: string
          environment?: string
          permissions?: Record<string, unknown>
          steps?: Array<{ name?: string; if?: string; env?: Record<string, unknown>; run?: string }>
        }
      >
    }
    expect(dev.on).toEqual({ push: { branches: ["dev"] } })
    const release = dev.jobs["prerelease"]
    expect(release?.if).toContain("!cancelled()")
    expect(release?.if).toContain("github.event_name == 'push'")
    expect(release?.if).toContain("github.ref == 'refs/heads/dev' && github.ref_protected")
    // The write token never reaches code that failed validation: `!cancelled()` alone would run
    // this job after a failed validation, when `publish` is skipped.
    expect(release?.needs).toEqual(["validation", "publish"])
    expect(release?.if).toContain("needs.validation.result == 'success'")
    expect(release?.environment).toBeUndefined()
    expect(release?.permissions).toEqual({ contents: "write", actions: "read" })
    const previous = release?.steps?.find(
      ({ name }) => name === "Reconcile the previous protected dev prerelease",
    )
    expect(previous?.env?.PREVIOUS_DEV).toBe("${{ github.event.before }}")
    expect(previous?.run).toBe('bun scripts/dev-prerelease-recovery.ts previous "$PREVIOUS_DEV"')
    // A superseded run published nothing, and the newer head's run reconciles its own predecessor.
    expect(previous?.if).toBe("${{ needs.publish.outputs.superseded != 'true' }}")
    const current = release?.steps?.find(
      ({ name }) => name === "Reconcile the current protected dev prerelease",
    )
    const download = release?.steps?.find(({ name }) => name === "Download published package")
    expect(download?.if).toBe(
      "${{ !cancelled() && needs.publish.result == 'success' && needs.publish.outputs.superseded != 'true' }}",
    )
    expect(current?.if).toBe(
      "${{ !cancelled() && needs.publish.result == 'success' && steps.current-package.outcome == 'success' }}",
    )
    expect(
      release?.steps?.some(
        ({ if: condition, run }) =>
          condition?.includes("needs.publish.result != 'success'") && run === "exit 1",
      ),
    ).toBe(true)
    expect(release?.steps?.map(({ run }) => run).join("\n")).not.toMatch(
      /npm (publish|dist-tag)|--clobber/,
    )
  })

  test("the dev publish step runs both packages beside one output file and claims no write", () => {
    const dev = parse(".github/workflows/dev.yml") as {
      jobs: Record<
        string,
        { outputs?: Record<string, string>; steps?: Array<{ id?: string; run?: string }> }
      >
    }
    const publish = dev.jobs["publish"]
    expect(publish?.outputs?.["superseded"]).toBe("${{ steps.publish.outputs.superseded }}")
    const lines = (publish?.steps?.find(({ id }) => id === "publish")?.run ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("bun ") || line.startsWith("if "))
    // The second command learns that this run wrote the first package from `written=true` in the
    // step's output file, which the first command records only when it ran npm publish itself. An
    // argument that claimed a write would let a rerun that wrote nothing move dev back.
    expect(lines).toEqual([
      'bun scripts/npm-publishing.ts "$RUNNER_TEMP/pi-holyagent-skills-$version.tgz" dev "$tag"',
      "if grep -qx 'superseded=true' \"$GITHUB_OUTPUT\"; then exit 0; fi",
      'bun scripts/npm-publishing.ts "$RUNNER_TEMP/holyagent-$version.tgz" dev "$tag"',
    ])
  })

  test("the prerelease job outlasts npm serving a fresh dev tarball late", () => {
    const dev = parse(".github/workflows/dev.yml") as {
      jobs: Record<string, { "timeout-minutes"?: number }>
    }
    // npm served one accepted tarball more than 3.4 minutes after listing it.
    const waitMinutes = ((publicationAttempts - 1) * 15) / 60
    expect(waitMinutes).toBeGreaterThanOrEqual(8)
    // Setup, the previous-commit reconciliation and the release writes need room beside the wait.
    expect(dev.jobs["prerelease"]?.["timeout-minutes"]).toBeGreaterThanOrEqual(waitMinutes + 8)
  })
})

describe("release lookup", () => {
  test.each(["404", "500"])(
    "handles HTTP %s without treating operational failures as absent",
    (status) => {
      const dir = mkdtempSync(join(tmpdir(), "release-lookup-"))
      try {
        mkdirSync(join(dir, "bin"))
        // Functions take precedence over Windows executables; an isolated PATH prevents a
        // future command from accidentally reaching the installed GitHub CLI.
        const stubs = `
grep_path="$(type -P grep)"
export PATH="$PWD/bin"
grep() { "$grep_path" "$@"; }
jq() { printf 'jq\\n' >> calls; printf '0.3.3\\n'; }
gh() {
printf '%s\\n' "$*" >> calls
case "$*" in
  "api repos/owner/repo/git/ref/tags/"*) echo "commit abc" ;;
  "api repos/owner/repo/releases/tags/"*) echo "HTTP ${status}" >&2; return 1 ;;
  "release create "*) : > created ;;
  *) echo "Unexpected gh call: $*" >&2; return 2 ;;
esac
}
`
        const action = parse(".github/actions/tag-release/action.yml") as {
          runs: { steps: Array<{ run: string }> }
        }
        const script = action.runs.steps[0]?.run ?? ""
        const result = Bun.spawnSync(["bash", "-c", `${stubs}\n${script}`], {
          cwd: dir,
          env: {
            ...process.env,
            GITHUB_REPOSITORY: "owner/repo",
            SHA: "abc",
            PRERELEASE: "false",
            NOTES: "notes",
          },
          stdout: "pipe",
          stderr: "pipe",
        })
        const diagnostic = `stdout: ${result.stdout.toString()}\nstderr: ${result.stderr.toString()}`
        expect(result.exitCode, diagnostic).toBe(status === "404" ? 0 : 1)
        expect(readdirSync(dir).includes("created")).toBe(status === "404")
        const calls = readFileSync(join(dir, "calls"), "utf8")
        expect(calls).toContain("jq\n")
        expect(calls).toContain("api repos/owner/repo/git/ref/tags/holyagent-0.3.3")
        expect(calls).toContain("api repos/owner/repo/releases/tags/holyagent-0.3.3")
        expect(calls.includes("release create holyagent-0.3.3")).toBe(status === "404")
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    },
  )
})

describe("release readiness", () => {
  const jobs = parse(".github/workflows/validation.yml")["jobs"] as Record<
    string,
    { "runs-on"?: string; steps?: Array<{ run?: string }> }
  >
  const runs = (job: string) => (jobs[job]?.steps ?? []).flatMap((step) => step.run ?? [])

  test("validates on macOS as well as Linux and Windows", () => {
    expect(jobs["tests"]?.["runs-on"]).toBe("ubuntu-latest")
    expect(jobs["macos"]?.["runs-on"]).toBe("macos-latest")
    expect(jobs["windows-tests"]?.["runs-on"]).toBe("windows-latest")
  })

  test("the gates run once, in static and tests, and macOS and Windows run only the OS-sensitive list", () => {
    expect(runs("static")).toContain("mise run verify:static")
    // `test:impact` chooses and runs in one process, so no earlier step chooses.
    expect(runs("tests").slice(1)).toEqual(['mise run test:impact -- --shard "$SHARD" --reuse'])
    expect(runs("macos")).toContain("mise run test:os")
    expect(runs("windows-tests")).toContain('mise run test:os -- --shard "$SHARD" --reuse')
    for (const job of ["macos", "windows-tests"]) {
      // Nothing that repeats the Linux jobs: the full suite, a gate or a build.
      expect(
        runs(job).filter((run) =>
          /mise run (verify|test|check|lint|fmt|build)(?![\w:-])/.test(run),
        ),
      ).toEqual([])
      expect(runs(job).filter((run) => /\bbun test\b/.test(run))).toEqual([])
    }
  })
})

describe("the pull request title check", () => {
  const steps = (
    parse(".github/workflows/validation.yml")["jobs"] as Record<
      string,
      { steps?: Array<{ name?: string; run?: string; env?: Record<string, string> }> }
    >
  )["branch-model"]?.steps
  const step = steps?.find((candidate) => candidate.name === "Require a Conventional Commits title")

  test("runs right after the head guard, for every base, with the title from the environment", () => {
    expect(steps?.[1]?.name).toBe("Require a Conventional Commits title")
    expect(step?.env?.["PR_TITLE"]).toBe("${{ github.event.pull_request.title }}")
    expect(step?.run).not.toContain("${{")
    expect(step && "if" in step).toBe(false)
  })
})

describe("the OS-sensitive test list", () => {
  const entries = parseOsSensitiveList(readFileSync(OS_SENSITIVE_LIST, "utf8"))
  const listed = entries.map(({ file }) => file)

  test("is not empty and names no file twice", () => {
    expect(listed.length).toBeGreaterThan(0)
    expect(new Set(listed).size).toBe(listed.length)
  })

  test.each(listed)("%s exists and is a test file", (file) => {
    expect(file).toMatch(/\.test\.ts$/)
    expect(file).not.toContain("\\")
    expect(existsSync(join(repoRoot, file))).toBe(true)
  })

  test("reads a path with or without a name pattern, and a missing file is reported", () => {
    const parsed = parseOsSensitiveList(
      "# a comment\n\nscripts/no-such-file.test.ts\r\nscripts/a.test.ts :: one|two\n",
    )
    expect(parsed).toEqual([
      { file: "scripts/no-such-file.test.ts" },
      { file: "scripts/a.test.ts", pattern: "one|two" },
    ])
    expect(
      parsed.filter(({ file }) => !existsSync(join(repoRoot, file))).map(({ file }) => file),
    ).toEqual(["scripts/no-such-file.test.ts", "scripts/a.test.ts"])
  })

  test("the test tasks share one committed timings file, and it and the one for Windows name real test files", () => {
    const mise = read("mise.toml")
    expect(mise).toContain(
      'run = "bun test --timeout 30000 --parallel --timings=scripts/test-timings.json"',
    )
    expect(mise).toContain("--timings=scripts/test-timings.json --update-timings")
    for (const name of ["scripts/test-timings.json", "scripts/test-timings-windows.json"]) {
      const timings = JSON.parse(read(name)) as {
        version: number
        files: Record<string, number>
      }
      expect(timings.version).toBe(1)
      for (const file of Object.keys(timings.files))
        expect(existsSync(join(repoRoot, file))).toBe(true)
    }
  })

  test("the mise task runs the script that reads it", () => {
    expect(read("mise.toml")).toMatch(
      /\[tasks\."test:os"\][\s\S]*?run = "bun scripts\/test-os\.ts"/,
    )
  })

  test("a pull request keeps only the entries the change can affect, and any other run, or a failure to choose, keeps all", () => {
    const listed = parseOsSensitiveList("a.test.ts\nb.test.ts :: one\nc.test.ts\n")
    expect(entriesToRun(listed, { mode: "full", reason: "x" })).toEqual(listed)
    expect(entriesToRun(listed, { mode: "fallback", reason: "x" })).toEqual(listed)
    expect(
      entriesToRun(listed, {
        mode: "impact",
        reason: "x",
        tests: ["b.test.ts", "z.test.ts"],
        total: 9,
      }),
    ).toEqual([{ file: "b.test.ts", pattern: "one" }])
    expect(entriesToRun(listed, { mode: "impact", reason: "x", tests: [], total: 9 })).toEqual([])
  })
})

describe("the impacted tests", () => {
  const tasks = (
    Bun.TOML.parse(read("mise.toml")) as {
      tasks: Record<string, { depends?: string[]; run?: string }>
    }
  ).tasks

  test("verify is the static gates and the full suite, the two halves CI runs side by side", () => {
    expect(tasks["verify"]?.depends).toEqual(["verify:static", "test"])
    expect(tasks["verify:static"]?.depends).toEqual([
      "check",
      "lint",
      "lint:workflows",
      "fmt:check",
      "test:node",
    ])
  })

  test("test:impact runs the script that chooses, under the lease, and passes its arguments on", () => {
    expect(tasks["test:impact"]?.run).toBe("{{vars.lease}} bun scripts/test-impact.ts run")
  })

  test("the jobs that choose tests fetch the parents of the merge commit", () => {
    const jobs = parse(".github/workflows/validation.yml")["jobs"] as Record<
      string,
      { steps?: Array<{ uses?: string; with?: Record<string, unknown> }> }
    >
    for (const id of ["tests", "windows-tests", "macos"]) {
      const checkout = jobs[id]?.steps?.find((step) => step.uses?.startsWith("actions/checkout@"))
      expect(checkout?.with, id).toEqual({ "fetch-depth": 2, "persist-credentials": false })
    }
  })
})

/** The `bun scripts/npm-publishing.ts <tarball> <dist-tag>` calls of a publishing workflow. */
const publications = (file: string) => {
  const jobs = parse(file)["jobs"] as Record<string, { steps?: Array<{ run?: string }> }>
  const runs = Object.values(jobs).flatMap((job) =>
    (job.steps ?? []).flatMap((step) => step.run ?? []),
  )
  return runs.flatMap((run) =>
    [
      ...run.matchAll(
        /bun scripts\/npm-publishing\.ts "\$RUNNER_TEMP\/([\w-]+)-\$version\.tgz" (\S+)/g,
      ),
    ].map(([, name = "", tag = ""]) => ({ name, tag })),
  )
}

/** A dist-tag named on its own, not as part of `ubuntu-latest` or `npm-dev`. */
const channel = (name: string) => new RegExp(`(?<![\\w-])${name}(?![\\w-])`)

/** The names of the packages the repository publishes, read from the generated manifests. */
const publicPackages = () =>
  ["dist", "dist-standalone"].map(
    (dir) =>
      (
        JSON.parse(read(`packages/integrations/pi/${dir}/package.json`)) as {
          name: string
        }
      ).name,
  )

describe("the publishing workflows", () => {
  const validated = parse(".github/workflows/validation.yml") as {
    jobs: Record<string, { permissions?: Record<string, string> }>
  }

  test("there are exactly three top-level publishing workflows, the reconcile workflow and the results site's, and only validation is reusable", () => {
    expect(existsSync(join(repoRoot, ".github/workflows/publish.yml"))).toBe(false)
    expect(existsSync(join(repoRoot, ".github/workflows/npm-preview.yml"))).toBe(false)
    expect(readdirSync(join(githubDir, "workflows")).sort()).toEqual([
      "designbench.yml",
      "dev.yml",
      "pr.yml",
      "reconcile.yml",
      "stable.yml",
      "validation.yml",
    ])
    for (const file of files().filter((path) => path.includes("/workflows/"))) {
      const trigger = (parse(file)["on"] ?? {}) as Record<string, unknown>
      expect("workflow_call" in trigger, file).toBe(file.endsWith("/validation.yml"))
    }
    // No workflow calls another publishing workflow: each channel is its own entry point.
    for (const file of files())
      for (const uses of parsedUses(parse(file)))
        expect(uses, file).not.toMatch(/\.github\/workflows\/(stable|dev|pr|publish)\.yml/)
  })

  test.each([
    ["stable", "main", "latest"],
    ["dev", "dev", "dev"],
  ])(
    "%s.yml runs on pushes to %s only, queues pushes and validates before it publishes",
    (name, branch) => {
      const workflow = parse(`.github/workflows/${name}.yml`) as {
        on: Record<string, unknown>
        concurrency: { group: string; "cancel-in-progress": boolean }
        jobs: Record<
          string,
          { uses?: string; needs?: string; permissions?: Record<string, string> }
        >
      }
      expect(workflow.on).toEqual({ push: { branches: [branch] } })
      expect(workflow.concurrency["cancel-in-progress"]).toBe(false)
      expect(workflow.concurrency.group).toContain("${{ github.ref }}")
      expect(workflow.jobs["validation"]?.uses).toBe("./.github/workflows/validation.yml")
      expect(workflow.jobs["publish"]?.needs).toBe("validation")
      // The reusable validation caller grants the read-only permissions its branch model requests.
      expect(validated.jobs["branch-model"]?.permissions).toEqual({ contents: "read" })
      expect(workflow.jobs["validation"]?.permissions).toEqual({
        contents: "read",
        actions: "read",
      })
    },
  )

  test.each([
    ["dev", ["publish", "prerelease"]],
    ["stable", ["publish"]],
  ])("%s.yml's publishing jobs set up mise without its cache", (name, ids) => {
    const workflow = parse(`.github/workflows/${name}.yml`) as {
      jobs: Record<string, { steps?: Array<{ uses?: string; with?: Record<string, unknown> }> }>
    }
    for (const id of ids) {
      const setups = (workflow.jobs[id]?.steps ?? []).filter((step) =>
        step.uses?.startsWith("jdx/mise-action@"),
      )
      expect(setups.length, `${name}.yml#${id}`).toBeGreaterThan(0)
      for (const step of setups) expect(step.with?.["cache"], `${name}.yml#${id}`).toBe(false)
    }
  })

  test("stable's release job follows only a successful publish", () => {
    const stable = parse(".github/workflows/stable.yml") as {
      jobs: Record<string, { needs?: string; if?: string; permissions?: Record<string, string> }>
    }
    expect(stable.jobs["release"]).toMatchObject({
      needs: "publish",
      permissions: { contents: "write" },
    })
    expect(stable.jobs["release"]?.if).toBeUndefined()
  })

  test.each([
    ["stable", "latest"],
    ["dev", "dev"],
  ])("%s.yml publishes every public package, and only under %s", (name, channel) => {
    const published = publications(`.github/workflows/${name}.yml`)
    expect(published.map(({ tag }) => tag)).toEqual(published.map(() => channel))
    expect(published.map(({ name: pkg }) => pkg).sort()).toEqual([...publicPackages()].sort())
    expect(published.map(({ name: pkg }) => pkg).sort()).toEqual([...previewPackages].sort())
    // The standalone package first: a rerun accepts it already published, while `holyagent`
    // refuses an existing version and must stay the last step that can fail.
    expect(published.map(({ name: pkg }) => pkg)).toEqual(["pi-holyagent-skills", "holyagent"])
  })

  test("only stable.yml writes latest and only dev.yml writes dev; no other workflow publishes", () => {
    for (const file of files().filter((path) => path.includes("/workflows/"))) {
      const text = JSON.stringify(parse(file)["jobs"] ?? {})
      const publishes = text.includes("scripts/npm-publishing.ts")
      expect(publishes, file).toBe(file.endsWith("/stable.yml") || file.endsWith("/dev.yml"))
      if (!file.endsWith("/stable.yml")) expect(text, file).not.toMatch(channel("latest"))
    }
  })

  test("pr.yml runs only the preview reconciler, which cannot publish or address latest", () => {
    const jobs = parse(".github/workflows/pr.yml")["jobs"] as Record<
      string,
      { steps?: Array<{ run?: string }> }
    >
    const scripts = Object.values(jobs).flatMap((job) =>
      (job.steps ?? []).flatMap((step) =>
        [...(step.run ?? "").matchAll(/\bbun (?:--[\w-]+ )*(scripts\/[\w.-]+)/g)].map(
          ([, script = ""]) => script,
        ),
      ),
    )
    expect(scripts).toEqual(["scripts/npm-preview-publisher.ts"])
    const text = JSON.stringify(jobs)
    expect(text).not.toMatch(/npm-publishing|npm publish/)
    expect(text).not.toMatch(channel("latest"))
  })
})

describe("reconcile.yml", () => {
  const file = ".github/workflows/reconcile.yml"
  const workflow = parse(file) as {
    on: Record<string, unknown>
    permissions: Record<string, string>
    concurrency: { group: string; "cancel-in-progress": boolean }
    jobs: Record<
      string,
      {
        if?: string
        environment?: string
        permissions?: Record<string, string>
        env?: Record<string, string>
        steps: Array<{
          if?: string
          id?: string
          name?: string
          uses?: string
          run?: string
          with?: Record<string, unknown>
          env?: Record<string, string>
        }>
      }
    >
  }
  const job = workflow.jobs["reconcile"]

  test("runs only on pushes to main and dev, queued per branch and never cancelled", () => {
    expect(workflow.on).toEqual({ push: { branches: ["main", "dev"] } })
    expect(Object.keys(workflow.jobs)).toEqual(["reconcile"])
    expect(workflow.concurrency["cancel-in-progress"]).toBe(false)
    // One group per ref: a pending dev run must never replace a pending main run.
    expect(workflow.concurrency.group).toBe("reconcile-${{ github.ref }}")
  })

  test("holds no write permission: the writes use a GitHub App token from the environment's secrets", () => {
    expect(workflow.permissions).toEqual({ contents: "read" })
    expect(job?.permissions).toBeUndefined()
    expect(job?.environment).toBe("reconcile")
    expect(job?.if).toBe(
      "github.repository == 'davidbasilefilho/holyagent' && github.ref_protected",
    )
  })

  test("before the App setup, a dev run warns and passes, a main run fails, and nothing else runs", () => {
    const steps = job?.steps ?? []
    // A boolean of the two secrets, never their values.
    expect(job?.env).toEqual({
      APP_CONFIGURED: "${{ secrets.APP_CLIENT_ID != '' && secrets.APP_PRIVATE_KEY != '' }}",
    })
    const [report, ...rest] = steps
    expect(report?.name).toBe("Report a missing App setup")
    expect(report?.if).toBe("env.APP_CONFIGURED != 'true'")
    expect(report?.env).toEqual({ BRANCH: "${{ github.ref_name }}" })
    expect(report?.run).toContain('if [ "$BRANCH" = main ]; then')
    expect(report?.run).toContain("::error title=Reconcile is not set up::")
    expect(report?.run).toContain("::warning title=Reconcile is not set up::")
    expect(report?.run).toContain("docs/maintain/development.md")
    // The error and its exit come before the warning, inside the main branch of the test.
    const run = report?.run ?? ""
    expect(run.indexOf("exit 1")).toBeGreaterThan(run.indexOf("::error"))
    expect(run.indexOf("exit 1")).toBeLessThan(run.indexOf("::warning"))
    expect(rest.length).toBeGreaterThan(0)
    for (const step of rest) expect(step.if).toBe("env.APP_CONFIGURED == 'true'")
  })

  test("mints the App token with a pinned action, scoped to this repository, and only for the script", () => {
    const steps = job?.steps ?? []
    const mint = steps.find(({ uses }) => uses?.startsWith("actions/create-github-app-token@"))
    // Pin and version comment are checked for every workflow above; this names the action itself.
    expect(mint?.uses).toMatch(/^actions\/create-github-app-token@[0-9a-f]{40}$/)
    expect(usesLines(read(file)).find(({ value }) => value === mint?.uses)?.comment).toMatch(
      /^# v\d+\.\d+\.\d+$/,
    )
    // The two secrets and the three permissions the script writes with, and no owner or repositories
    // input: the token covers this repository only, cut down from the App's grant to branches and
    // merges (contents), pull request comments (pull-requests) and workflow files (workflows, which
    // GitHub requires to push a commit that changes one). The action revokes it when the job ends.
    expect(mint?.with).toEqual({
      "client-id": "${{ secrets.APP_CLIENT_ID }}",
      "private-key": "${{ secrets.APP_PRIVATE_KEY }}",
      "permission-contents": "write",
      "permission-pull-requests": "write",
      "permission-workflows": "write",
    })
    expect(mint?.id).toBe("app-token")
    // Minted after the dependencies are installed, so it lives only for the script.
    const names = steps.map(({ name }) => name)
    expect(names.indexOf("Mint the GitHub App token")).toBe(names.length - 2)
    expect(read(file)).not.toMatch(/skip-token-revoke|RECONCILE_TOKEN: \$\{\{ secrets\./)
  })

  test("passes the branch and the token to the script through the environment only", () => {
    const steps = job?.steps ?? []
    const script = steps.find(({ run }) => run?.includes("scripts/reconcile-branches.ts"))
    expect(script?.run).toBe('bun scripts/reconcile-branches.ts "$BRANCH"')
    expect(script?.env).toEqual({
      RECONCILE_TOKEN: "${{ steps.app-token.outputs.token }}",
      BRANCH: "${{ github.ref_name }}",
    })
    // No expression inside a script, the secrets reach only the mint step and the token only the
    // script step.
    for (const step of steps) expect(step.run ?? "").not.toContain("${{")
    expect(
      steps.filter(({ with: inputs }) => JSON.stringify(inputs ?? {}).includes("secrets.")),
    ).toHaveLength(1)
    expect(steps.filter(({ env }) => JSON.stringify(env ?? {}).includes("secrets."))).toHaveLength(
      0,
    )
    expect(
      steps
        .filter((step) => JSON.stringify(step).includes("steps.app-token.outputs.token"))
        .map(({ name }) => name),
    ).toEqual([script?.name])
    expect(read(file)).not.toMatch(
      /pull_request_target|workflow_run|workflow_dispatch|npm-publishing|id-token|persist-credentials: true/,
    )
  })

  test("checks out full history without keeping credentials", () => {
    const checkout = job?.steps.find(({ uses }) => uses?.startsWith("actions/checkout@")) as
      | { with?: Record<string, unknown> }
      | undefined
    expect(checkout?.with).toEqual({ "fetch-depth": 0, "persist-credentials": false })
  })
})

/**
 * The condition of preview-evidence, which an edit that did not change the base skips: the receipt
 * names the event's base and head, and only a validated head has a use for a new one.
 */
const EDIT_OR_BASE_CHANGE =
  "(github.event.action != 'edited' || github.event.changes.base.ref.from != null)"

describe("validation.yml", () => {
  const validation = parse(".github/workflows/validation.yml") as {
    on: Record<string, unknown>
    concurrency: { group: string; "cancel-in-progress": unknown }
    jobs: Record<
      string,
      {
        if?: string
        name?: string
        needs?: string | string[]
        strategy?: { "fail-fast": boolean; matrix: { shard: number[] } }
        "continue-on-error"?: boolean
        outputs?: Record<string, string>
        permissions?: Record<string, string>
        steps?: Array<{
          name?: string
          id?: string
          if?: string
          uses?: string
          run?: string
          with?: Record<string, unknown>
          env?: Record<string, string>
        }>
      }
    >
  }

  test("runs on pull requests and when called, with the jobs the rulesets require", () => {
    expect(Object.keys(validation.on).sort()).toEqual(["pull_request", "workflow_call"])
    expect(validation.on["pull_request"]).toEqual({
      types: ["opened", "synchronize", "reopened", "edited"],
    })
    expect(Object.keys(validation.jobs).sort()).toEqual([
      "branch-model",
      "check",
      "installers",
      "macos",
      "preview-evidence",
      "reuse",
      "static",
      "tests",
      "version",
      "windows",
      "windows-tests",
    ])
  })

  test("has a job for each check the rulesets require, and version runs for pull requests into main", () => {
    for (const id of ["check", "windows", "installers", "branch-model"])
      expect(validation.jobs[id], id).toBeDefined()
    expect(validation.jobs["version"]?.if).toContain("github.base_ref == 'main'")
  })

  test("the exact preview event receipt uses only GitHub metadata and has no publication authority", () => {
    const job = validation.jobs["preview-evidence"]
    expect(job?.if).toBe(
      "github.event_name == 'pull_request' && " +
        "github.event.pull_request.head.repo.id == github.event.pull_request.base.repo.id && " +
        "(github.base_ref == 'dev' || github.base_ref == 'main') && " +
        EDIT_OR_BASE_CHANGE,
    )
    expect(job?.name).toBe(
      "preview-evidence repo=${{ github.repository_id }} " +
        "pr=${{ github.event.pull_request.number }} " +
        "base=${{ github.base_ref }}:${{ github.event.pull_request.base.sha }} " +
        "head=${{ github.event.pull_request.head.repo.id }}:${{ github.event.pull_request.head.sha }}",
    )
    expect(job?.permissions).toEqual({})
    expect(job?.steps).toEqual([
      { name: "Record the event snapshot without executing the candidate", run: "true" },
    ])
  })

  test("branch-model and version run for pull requests only, version only into main", () => {
    expect(validation.jobs["branch-model"]?.if).toBe("github.event_name == 'pull_request'")
    expect(validation.jobs["version"]?.if).toBe(
      "github.event_name == 'pull_request' && github.base_ref == 'main'",
    )
  })

  test("the validating jobs wait for the lookup and are skipped only on its word", () => {
    const condition = "${{ !cancelled() && needs.reuse.outputs.reuse != 'true' }}"
    for (const id of ["static", "tests", "windows-tests", "macos", "installers"]) {
      expect(validation.jobs[id]?.needs, id).toBe("reuse")
      expect(validation.jobs[id]?.if, id).toBe(condition)
    }
    for (const id of ["check", "windows"]) expect(validation.jobs[id]?.if, id).toBe(condition)
    // The required check names stay jobs of this workflow, skipped (which reports as passed) or run.
    for (const id of ["check", "windows", "installers", "branch-model", "version"])
      expect(validation.jobs[id]?.name, id).toBeUndefined()
  })

  test("installers installs the packed package with Bun and with npm and starts both bins", () => {
    const steps = (validation.jobs["installers"]?.steps ?? []) as { run?: string }[]
    const runs = steps.map((step) => step.run ?? "").join("\n")
    expect(runs).toContain("bun pm pack")
    expect(runs).toContain("bun add -g")
    expect(runs).toContain("npm install -g --prefix")
    for (const bin of ['holyagent" --version', 'holyagent-cli" --help'])
      expect(runs.split(bin).length - 1, bin).toBe(2)
  })

  test("the lookup holds only the read permissions the called workflow is granted, and never fails the run", () => {
    const lookup = validation.jobs["reuse"]
    expect(lookup?.permissions).toEqual({ contents: "read", actions: "read" })
    expect(lookup?.["continue-on-error"]).toBe(true)
    expect(lookup?.needs).toBeUndefined()
    expect(lookup?.outputs).toEqual({ reuse: "${{ steps.lookup.outputs.reuse }}" })
    // dev.yml and stable.yml grant exactly this to the called workflow (checked above).
    const [checkout, tools, install, step] = lookup?.steps ?? []
    expect(checkout?.uses).toStartWith("actions/checkout@")
    expect(checkout?.with).toEqual({ "persist-credentials": false })
    expect(tools?.uses).toStartWith("jdx/mise-action@")
    expect(install?.run).toBe("bun install --frozen-lockfile --ignore-scripts")
    expect(step?.id).toBe("lookup")
    expect(step?.run).toBe("bun scripts/validated-tree.ts reuse")
    expect(step?.env).toEqual({
      GH_TOKEN: "${{ github.token }}",
      REPOSITORY_ID: "${{ github.repository_id }}",
    })
    expect(lookup?.steps).toHaveLength(4)
  })

  /** Runs the first step of a job that waits for parts, with the results and modes given. */
  const requireParts = async (id: string, values: Record<string, string>) => {
    const step = validation.jobs[id]?.steps?.[0]
    const folder = mkdtempSync(join(tmpdir(), "parts-"))
    const output = join(folder, "output")
    writeFileSync(output, "")
    const result = await $`bash -e -c ${step?.run ?? "exit 9"}`
      .env({ PATH: process.env["PATH"] ?? "", GITHUB_OUTPUT: output, ...values })
      .quiet()
      .nothrow()
    const written = readFileSync(output, "utf8")
    rmSync(folder, { recursive: true, force: true })
    return { exitCode: result.exitCode, written }
  }

  test.skipIf(process.platform === "win32")(
    "check and windows pass only when every part passed, and only a full run of every shard records",
    async () => {
      expect(validation.jobs["check"]?.needs).toEqual(["reuse", "static", "tests"])
      expect(validation.jobs["windows"]?.needs).toEqual(["reuse", "windows-tests"])
      const full = "full full full full"
      expect(await requireParts("check", { RESULTS: "success success", MODES: full })).toEqual({
        exitCode: 0,
        written: "mode=full\n",
      })
      // A run that chose tests, fell back after a failure, or wrote no mode proves less.
      for (const MODES of [
        "impact impact impact impact",
        "full full fallback full",
        "full full  full",
      ])
        expect(await requireParts("check", { RESULTS: "success success", MODES })).toEqual({
          exitCode: 0,
          written: "",
        })
      for (const RESULTS of [
        "success failure",
        "failure success",
        "success cancelled",
        "success skipped",
      ])
        expect(await requireParts("check", { RESULTS, MODES: full }), RESULTS).toEqual({
          exitCode: 1,
          written: "",
        })
      expect((await requireParts("windows", { RESULT: "success" })).exitCode).toBe(0)
      expect((await requireParts("windows", { RESULT: "failure" })).exitCode).toBe(1)
    },
  )

  test("saved test results are restored only for a pull request that is not into main, from its own pushes", () => {
    for (const id of ["tests", "windows-tests"]) {
      const steps = validation.jobs[id]?.steps ?? []
      const [restore, ...others] = steps.filter((step) => step.uses?.includes("actions/cache"))
      expect(restore?.if, id).toBe(
        "github.event_name == 'pull_request' && github.base_ref != 'main'",
      )
      expect(restore?.with?.["restore-keys"], id).toBe(
        `${id}-\${{ matrix.shard }}-\${{ github.event.pull_request.number }}-`,
      )
      expect(
        others.map((step) => step.with?.["key"]),
        id,
      ).toEqual(["${{ steps.results.outputs.cache-primary-key }}"])
    }
  })

  test("the shards count from 1 without a gap, and check reads the mode of each", () => {
    for (const id of ["tests", "windows-tests"]) {
      const { matrix, "fail-fast": failFast } = validation.jobs[id]?.strategy ?? {}
      expect(matrix?.shard, id).toEqual((matrix?.shard ?? []).map((_, index) => index + 1))
      expect(failFast, id).toBe(false)
      const run = validation.jobs[id]?.steps?.find((step) => step.run?.includes("--reuse"))
      expect(run?.env, id).toEqual({ SHARD: "${{ matrix.shard }}/${{ strategy.job-total }}" })
    }
    const shards = validation.jobs["tests"]?.strategy?.matrix.shard ?? []
    expect(validation.jobs["tests"]?.outputs).toEqual(
      Object.fromEntries(
        shards.map((shard) => [`mode-${shard}`, `\${{ steps.tests.outputs.mode-${shard} }}`]),
      ),
    )
    expect(validation.jobs["check"]?.steps?.[0]?.env?.["MODES"]).toBe(
      shards.map((shard) => `\${{ needs.tests.outputs.mode-${shard} }}`).join(" "),
    )
  })

  test("check records the tree the parts tested, last, under a name the lookup derives from the same code", () => {
    const steps = validation.jobs["check"]?.steps ?? []
    for (const step of steps.slice(1)) expect(step.if).toBe("steps.parts.outputs.mode == 'full'")
    const [record, upload] = steps.slice(-2)
    expect(record?.id).toBe("tree")
    expect(record?.run).toBe('bun scripts/validated-tree.ts record "$RUNNER_TEMP/tested-tree.txt"')
    expect(upload?.uses).toStartWith("actions/upload-artifact@")
    expect(upload?.with).toEqual({
      name: "${{ steps.tree.outputs.name }}",
      path: "${{ runner.temp }}/tested-tree.txt",
      "if-no-files-found": "error",
      overwrite: true,
    })
    const writers = Object.entries(validation.jobs).filter(([, job]) =>
      job.steps?.some((step) => step.uses?.startsWith("actions/upload-artifact@")),
    )
    expect(writers.map(([id]) => id)).toEqual(["check"])
  })

  test("branch-model and version guard their source before checkout", () => {
    for (const [id, name] of [
      ["branch-model", "Require a head in this repository"],
      ["version", "Require a dev head in this repository"],
    ] as const) {
      const steps = validation.jobs[id]?.steps ?? []
      expect(steps[0]?.name).toBe(name)
      expect(steps[0]?.env?.["HEAD_REPOSITORY"]).toBe(
        "${{ github.event.pull_request.head.repo.full_name }}",
      )
      expect(steps[0]?.run).toContain('"${HEAD_REPOSITORY,,}" != "${GITHUB_REPOSITORY,,}"')
      expect(steps[0]?.uses).toBeUndefined()
    }
  })

  test("branch-model verifies main's protected source without checking out PR code", () => {
    const job = validation.jobs["branch-model"]
    const steps = job?.steps ?? []
    const liveIndex = steps.findIndex(
      (step) => step.name === "Require the current protected dev source for main",
    )
    const live = steps[liveIndex]
    expect(job?.permissions).toEqual({ contents: "read" })
    expect(live?.name).toBe("Require the current protected dev source for main")
    expect(live?.if).toBe("github.base_ref == 'main'")
    expect(live?.env).toEqual({
      GH_TOKEN: "${{ github.token }}",
      HEAD_REF: "${{ github.event.pull_request.head.ref }}",
      HEAD_SHA: "${{ github.event.pull_request.head.sha }}",
    })
    expect(live?.uses).toBeUndefined()
    for (const step of steps.slice(liveIndex + 1)) expect(step.if).toBe("github.base_ref != 'main'")
  })

  test("version compares the exact PR base and head independently of source discovery", () => {
    const steps = validation.jobs["version"]?.steps ?? []
    for (const [name, ref] of [
      ["Check out the head", "${{ github.event.pull_request.head.sha }}"],
      ["Check out main", "${{ github.event.pull_request.base.sha }}"],
    ]) {
      const step = steps.find((item) => item.name === name)
      expect(step?.with).toMatchObject({ ref, "persist-credentials": false })
    }
    expect(steps.find((step) => step.name === "Check the version")?.run).toBe(
      "bun scripts/pr-checks.ts version main .",
    )
  })

  test.skipIf(process.platform !== "linux")(
    "the main source script rejects same-SHA aliases, forks and unverified live dev",
    () => {
      const sourceChecks = [
        "Require a head in this repository",
        "Require the current protected dev source for main",
      ]
      const scripts = validation.jobs["branch-model"]?.steps
        ?.filter(({ name }) => sourceChecks.includes(name ?? ""))
        .map(({ run }) => run)
      if (scripts?.length !== 2 || scripts.some((script) => !script))
        throw new Error("missing main source checks")
      const repository = "owner/repo"
      const head = "a".repeat(40)
      const dev = { name: "dev", protected: true, commit: { sha: head } }
      const cases = [
        { name: "current protected dev", pass: true, lookup: true },
        { name: "same SHA work branch", ref: "feature/x" },
        { name: "same SHA fork named dev", repository: "fork/repo" },
        { name: "missing head repository", repository: "" },
        { name: "case-sensitive ref", ref: "DEV" },
        { name: "retired promotion route", ref: "release/0.4.0/promote/a/b/c" },
        { name: "retired publication repair", ref: "release/0.3.4/fix/publication-repair" },
        { name: "retired integration branch", ref: "release/0.3.4/integration" },
        { name: "missing SHA", sha: "" },
        { name: "malformed SHA", sha: "a" },
        { name: "moved dev", state: { ...dev, commit: { sha: "b".repeat(40) } }, lookup: true },
        { name: "unprotected dev", state: { ...dev, protected: false }, lookup: true },
        { name: "protection is not a boolean", state: { ...dev, protected: "true" }, lookup: true },
        { name: "missing dev", state: {}, lookup: true },
        { name: "wrong live ref", state: { ...dev, name: "other" }, lookup: true },
        { name: "API failure", unavailable: true, lookup: true },
      ] as const
      const gh = `gh() {
        printf '%s\\n' 'looked up dev' >&2
        [[ "$#" == 6 && "$1" == api && "$2" == --hostname && "$3" == github.com &&
          "$4" == "repos/$GITHUB_REPOSITORY/branches/dev" && "$5" == --jq ]] || return 2
        [[ "$FIXTURE_UNAVAILABLE" == 0 ]] || return 1
        printf '%s' "$FIXTURE_BRANCH" | jq -r "$6"
      }`
      for (const item of cases) {
        const result = Bun.spawnSync(
          ["/bin/bash", "-ue", "-o", "pipefail", "-c", [gh, ...scripts].join("\n")],
          {
            env: {
              PATH: process.env["PATH"],
              GITHUB_REPOSITORY: repository,
              HEAD_REPOSITORY: "repository" in item ? item.repository : repository,
              HEAD_REF: "ref" in item ? item.ref : "dev",
              HEAD_SHA: "sha" in item ? item.sha : head,
              FIXTURE_BRANCH: JSON.stringify("state" in item ? item.state : dev),
              FIXTURE_UNAVAILABLE: "unavailable" in item ? "1" : "0",
            },
            stdout: "pipe",
            stderr: "pipe",
          },
        )
        expect(result.exitCode, item.name).toBe("pass" in item ? 0 : 1)
        expect(result.stderr.toString().includes("looked up dev"), item.name).toBe("lookup" in item)
      }
    },
  )

  test("the vendor validator runs only in the isolated Linux CI step", () => {
    const steps = Object.entries(validation.jobs).flatMap(([job, value]) =>
      (value.steps ?? []).map(({ run }) => ({ job, run: run ?? "" })),
    )
    const invocations = steps.filter(({ run }) =>
      /validate-claude-plugin\.ts|plugin validate/.test(run),
    )
    expect(invocations.map(({ job }) => job)).toEqual(["static"])
    const command = invocations[0]?.run ?? ""
    expect(command).toContain("sudo -n /usr/bin/unshare --net -- /usr/bin/setpriv")
    expect(command).toContain("--clear-groups --no-new-privs")
    expect(command).toContain("/usr/bin/env -i")
    expect(command).toContain("HOLYAGENT_HOST_NETNS")
    expect(command).toContain("--no-env-file scripts/validate-claude-plugin.ts")
  })

  test("only a pull request run is cancelled by a newer run", () => {
    expect(validation.concurrency["cancel-in-progress"]).toBe(
      "${{ github.event_name == 'pull_request' }}",
    )
  })
})

describe("designbench.yml", () => {
  const file = ".github/workflows/designbench.yml"
  type Step = {
    name?: string
    uses?: string
    run?: string
    env?: Record<string, string>
    with?: Record<string, unknown>
  }
  type Job = {
    if?: string
    environment?: string
    permissions?: Record<string, string>
    env?: Record<string, string>
    steps: Array<Step>
  }
  const workflow = parse(file) as {
    on: {
      push: { branches: string[]; paths: string[] }
      pull_request: { paths: string[] }
      workflow_dispatch: unknown
    }
    jobs: Record<string, Job>
  }
  const text = read(file)

  test("builds for pull requests and deploys only from protected dev of this repository", () => {
    expect(workflow.on.push.branches).toEqual(["dev"])
    expect(workflow.on.pull_request.paths).toEqual(workflow.on.push.paths)
    expect(Object.keys(workflow.jobs).sort()).toEqual(["build", "deploy"])
    expect(workflow.jobs["build"]?.if).toBe("github.event_name == 'pull_request'")
    const condition = (workflow.jobs["deploy"]?.if ?? "").replaceAll(/\s+/g, " ")
    expect(condition).toContain("github.event_name != 'pull_request'")
    expect(condition).toContain("github.repository == 'davidbasilefilho/holyagent'")
    expect(condition).toContain("github.ref == 'refs/heads/dev'")
    expect(condition).toContain("github.ref_protected")
  })

  test("the pull request build holds no environment, no secret and no deploy", () => {
    const build = workflow.jobs["build"]
    expect(build?.environment).toBeUndefined()
    expect(build?.permissions).toEqual({ contents: "read" })
    const section = JSON.stringify(build)
    expect(section).not.toMatch(
      /secrets\.|vars\.|CLOUDFLARE|deploy\.ts deploy|:deploy deploy|wrangler deploy/,
    )
    expect(
      build?.steps.some((step) => step.run === "mise run designbench-app:deploy migrate-local"),
    ).toBe(true)
  })

  test("the deploy job uses the holyagent-designbench environment and reads only", () => {
    const deploy = workflow.jobs["deploy"]
    expect(deploy?.environment).toBe("holyagent-designbench")
    expect(deploy?.permissions).toEqual({ contents: "read" })
    for (const step of deploy?.steps.filter((entry) =>
      entry.uses?.startsWith("actions/checkout@"),
    ) ?? [])
      expect(step.with?.["persist-credentials"]).toBe(false)
  })

  test("only the deploy step sees the credentials, and the auth secret is not one of them", () => {
    const deploy = workflow.jobs["deploy"]
    expect(deploy?.env).toBeUndefined()
    const holders = (deploy?.steps ?? []).filter((step) => step.env !== undefined)
    expect(holders).toHaveLength(1)
    expect(holders[0]?.run).toBe("mise run designbench-app:deploy deploy")
    expect(holders[0]?.env).toEqual({
      CLOUDFLARE_API_TOKEN: "${{ secrets.CLOUDFLARE_API_TOKEN }}",
      CLOUDFLARE_ACCOUNT_ID: "c65d5b9670acafde5a297e144909ce82",
      DESIGNBENCH_GITHUB_CLIENT_ID: "${{ vars.DESIGNBENCH_GITHUB_CLIENT_ID }}",
      DESIGNBENCH_GITHUB_CLIENT_SECRET: "${{ secrets.DESIGNBENCH_GITHUB_CLIENT_SECRET }}",
    })
    expect(text).not.toMatch(/BETTER_AUTH_SECRET/)
    expect(
      [...text.matchAll(/\$\{\{\s*secrets\.([A-Z_]+)/g)].flatMap(([, name]) => name ?? []).sort(),
    ).toEqual(["CLOUDFLARE_API_TOKEN", "DESIGNBENCH_GITHUB_CLIENT_SECRET"])
  })

  test("a deploy queues behind a running one and never cancels it", () => {
    const concurrency = (
      workflow as unknown as { concurrency: { group: string; "cancel-in-progress": string } }
    ).concurrency
    expect(concurrency.group).toContain("${{ github.ref }}")
    expect(concurrency["cancel-in-progress"]).toBe("${{ github.event_name == 'pull_request' }}")
  })
})
