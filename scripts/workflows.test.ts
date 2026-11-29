import { describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync as createTemp, readdirSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, relative } from "node:path"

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
  test("the repository has the workflows the release flow needs", () => {
    const present = files()
    for (const name of ["validation", "publish", "stable", "dev"])
      expect(present).toContain(`.github/workflows/${name}.yml`)
  })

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
      ".github/workflows/npm-preview.yml#reconcile:id-token",
      ".github/workflows/publish.yml#dev:contents",
      ".github/workflows/publish.yml#dev:id-token",
      ".github/workflows/publish.yml#stable:contents",
      ".github/workflows/publish.yml#stable:id-token",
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
      ".github/workflows/publish.yml#dev",
      ".github/workflows/publish.yml#stable",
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
      ".github/workflows/npm-preview.yml#reconcile",
      ".github/workflows/publish.yml#dev",
      ".github/workflows/publish.yml#stable",
      ".github/workflows/stable.yml#publish",
    ])
  })
})

test("npm preview authority is opt-in and runs protected code without PR event or artifact inputs", () => {
  const file = ".github/workflows/npm-preview.yml"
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
  expect(job.environment).toBe("npm-preview")
  expect(job.needs).toBe("source")
  expect(jobs.source?.if).toContain("vars.NPM_PREVIEW_ENABLED == 'true'")
  expect(jobs.source?.if).toContain("github.ref_protected")
  expect(jobs.source?.if).toContain("github.event_name == 'schedule'")
  expect(jobs.source?.permissions?.["id-token"]).toBeUndefined()
  expect(job.steps[0]?.run).toContain(".protected == true")
  expect(job.steps[0]?.run).toContain('test "$actual" = "$EXPECTED_SHA"')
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

describe("publication authority", () => {
  test.each(["stable", "dev"])(
    "%s npm job requires the npm environment and a protected ref",
    (name) => {
      const jobs = parse(`.github/workflows/${name}.yml`)["jobs"] as Record<
        string,
        { environment?: string; if?: string }
      >
      expect(jobs["publish"]?.environment).toBe("npm")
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
          needs?: string
          if?: string
          environment?: string
          permissions?: Record<string, unknown>
          steps?: Array<{ name?: string; if?: string; env?: Record<string, unknown>; run?: string }>
        }
      >
    }
    expect(Object.keys(dev.on)).toEqual(["workflow_call"])
    const release = dev.jobs["prerelease"]
    expect(release?.if).toContain("!cancelled()")
    expect(release?.if).toContain("github.event_name == 'push'")
    expect(release?.if).toContain("github.ref == 'refs/heads/dev' && github.ref_protected")
    expect(release?.needs).toBe("publish")
    expect(release?.environment).toBeUndefined()
    expect(release?.permissions).toEqual({ contents: "write", actions: "read" })
    const previous = release?.steps?.find(
      ({ name }) => name === "Reconcile the previous protected dev prerelease",
    )
    expect(previous?.env?.PREVIOUS_DEV).toBe("${{ github.event.before }}")
    expect(previous?.run).toBe('bun scripts/dev-prerelease-recovery.ts previous "$PREVIOUS_DEV"')
    const current = release?.steps?.find(
      ({ name }) => name === "Reconcile the current protected dev prerelease",
    )
    const download = release?.steps?.find(({ name }) => name === "Download published package")
    expect(download?.if).toBe("${{ !cancelled() && needs.publish.result == 'success' }}")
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
  test("validates on macOS as well as Linux and Windows", () => {
    const jobs = parse(".github/workflows/validation.yml")["jobs"] as Record<
      string,
      { "runs-on"?: string; steps?: Array<{ run?: string }> }
    >
    expect(jobs["macos"]?.["runs-on"]).toBe("macos-latest")
    expect(jobs["macos"]?.steps?.some((step) => step.run === "mise run verify")).toBe(true)
  })
})

describe("publish.yml", () => {
  const publish = parse(".github/workflows/publish.yml") as {
    on: { push: Record<string, unknown> }
    jobs: Record<
      string,
      { uses?: string; needs?: string; if?: string; permissions?: Record<string, string> }
    >
  }

  test("runs on main and dev pushes only, leaving work branches to pull-request validation", () => {
    expect(Object.keys(publish.on)).toEqual(["push"])
    expect(publish.on.push).toEqual({ branches: ["main", "dev"] })
  })

  test("calls stable on protected main and prerelease on protected dev, only after validation", () => {
    expect(publish.jobs["validation"]?.uses).toBe("./.github/workflows/validation.yml")
    expect(publish.jobs["stable"]).toMatchObject({
      needs: "validation",
      if: "github.ref == 'refs/heads/main' && github.ref_protected",
      uses: "./.github/workflows/stable.yml",
    })
    expect(publish.jobs["dev"]).toMatchObject({
      needs: "validation",
      if: "github.ref == 'refs/heads/dev' && github.ref_protected",
      uses: "./.github/workflows/dev.yml",
      permissions: { contents: "write", actions: "read", "id-token": "write" },
    })
  })

  test("the reusable validation caller grants the read-only permissions its branch model requests", () => {
    const called = parse(".github/workflows/validation.yml") as {
      jobs: Record<string, { permissions?: Record<string, string> }>
    }
    expect(publish.jobs["validation"]?.permissions).toEqual(
      called.jobs["branch-model"]?.permissions,
    )
    expect(publish.jobs["validation"]?.permissions).toEqual({ contents: "read", actions: "read" })
  })
})

describe("validation.yml", () => {
  const validation = parse(".github/workflows/validation.yml") as {
    on: Record<string, unknown>
    concurrency: { group: string; "cancel-in-progress": unknown }
    jobs: Record<
      string,
      {
        if?: string
        name?: string
        permissions?: Record<string, string>
        steps?: Array<{
          name?: string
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
    expect(Object.keys(validation.jobs).sort()).toEqual([
      "branch-model",
      "check",
      "installers",
      "macos",
      "preview-evidence",
      "version",
      "windows",
    ])
  })

  test("the exact preview event receipt uses only GitHub metadata and has no publication authority", () => {
    const job = validation.jobs["preview-evidence"]
    expect(job?.if).toBe(
      "github.event_name == 'pull_request' && " +
        "github.event.pull_request.head.repo.id == github.event.pull_request.base.repo.id && " +
        "(github.base_ref == 'dev' || github.base_ref == 'main')",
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

  test("branch-model and version fail a pull request from another repository before checkout", () => {
    for (const id of ["branch-model", "version"]) {
      const steps = validation.jobs[id]?.steps ?? []
      const guard = steps.findIndex((step) => step.name === "Require a head in this repository")
      const checkout = steps.findIndex((step) => step.uses?.startsWith("actions/checkout@"))
      expect(guard).toBe(0)
      expect(guard).toBeLessThan(checkout)
      expect(steps[guard]?.env).toEqual({
        HEAD_REPOSITORY: "${{ github.event.pull_request.head.repo.full_name }}",
      })
      expect(steps[guard]?.run).toContain('"${HEAD_REPOSITORY,,}" != "${GITHUB_REPOSITORY,,}"')
    }
  })

  test("version passes the event head ref as a quoted environment variable", () => {
    const step = validation.jobs["version"]?.steps?.find(
      (item) => item.name === "Check the version",
    )
    expect(step?.env).toEqual({ HEAD_REF: "${{ github.head_ref }}" })
    expect(step?.run).toBe('bun scripts/pr-checks.ts version main . "$HEAD_REF"')
  })

  test("exact promotions use the protected dev checker in the existing branch-model job", () => {
    const job = validation.jobs["branch-model"]
    const steps = job?.steps ?? []
    const original = steps.find((step) => step.name === "Check out")
    const resolve = steps.find(
      (step) => step.name === "Resolve the protected development policy SHA",
    )
    const policy = steps.find((step) => step.name === "Check out protected development policy")
    const verifier = steps.find((step) => step.name === "Check exact promotion evidence")
    expect(job?.permissions).toEqual({ contents: "read", actions: "read" })
    expect(original?.if).toContain("!startsWith(github.head_ref, 'release/0.4.0/promote/')")
    expect(resolve?.if).toBe(policy?.if)
    expect(resolve?.env).toMatchObject({ HEAD_REF: "${{ github.head_ref }}" })
    expect(resolve?.run).toContain('gh api "repos/$GITHUB_REPOSITORY/branches/dev"')
    expect(resolve?.run).toContain("select(.protected == true) | .commit.sha")
    expect(resolve?.run).toContain('[[ "$actual_sha" == "$expected_sha" ]]')
    expect(steps.indexOf(resolve!)).toBeLessThan(steps.indexOf(policy!))
    expect(policy?.if).toBe(verifier?.if)
    expect(policy?.with).toEqual({
      ref: "${{ steps.promotion-policy.outputs.sha }}",
      "persist-credentials": false,
    })
    expect(verifier?.env).toMatchObject({
      BASE_SHA: "${{ github.event.pull_request.base.sha }}",
      HEAD_SHA: "${{ github.event.pull_request.head.sha }}",
    })
    expect(verifier?.run).toBe(
      'bun scripts/exact-promotion.ts "$GITHUB_REPOSITORY" "$HEAD_REF" "$BASE_SHA" "$HEAD_SHA"',
    )
  })

  test.skipIf(process.platform === "win32")(
    "resolves policy only for the exact protected dev SHA",
    () => {
      const script = validation.jobs["branch-model"]?.steps?.find(
        (step) => step.name === "Resolve the protected development policy SHA",
      )?.run
      if (!script) throw new Error("missing workflow policy resolution")
      const temp = mkdtempSync(join(tmpdir(), "promotion-policy-"))
      const a = "a".repeat(40)
      const b = "b".repeat(40)
      const c = "c".repeat(40)
      const head = `release/0.4.0/promote/${a}/${b}/${c}`
      try {
        const cases = [
          [head, b, true],
          [head, c, false],
          [head, "", false],
          ["not-a-promotion", b, false],
        ] as const
        for (const [i, [headRef, selectedSha, matched]] of cases.entries()) {
          const output = join(temp, `output-${i}`)
          const run = Bun.spawnSync(
            ["/bin/bash", "-uec", `gh() { printf '%s\\n' "$FIXTURE_SHA"; }\n${script}`],
            {
              env: {
                HEAD_REF: headRef,
                FIXTURE_SHA: selectedSha,
                GITHUB_REPOSITORY: "owner/repo",
                GITHUB_OUTPUT: output,
              },
              stdout: "pipe",
              stderr: "pipe",
            },
          )
          if (matched) {
            expect(run.exitCode).toBe(0)
            expect(readFileSync(output, "utf8")).toBe(`sha=${b}\n`)
          } else {
            expect(run.exitCode).not.toBe(0)
            expect(() => readFileSync(output)).toThrow("ENOENT")
          }
        }
      } finally {
        rmSync(temp, { recursive: true, force: true })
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
    expect(invocations.map(({ job }) => job)).toEqual(["check"])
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
