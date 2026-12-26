import { describe, expect, test } from "bun:test"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import {
  checkMessage,
  checkTitle,
  CommitTitleRefused,
  SCOPES,
  TITLE_PATTERN,
  titleOf,
} from "./commit-title.ts"

const repoRoot = join(import.meta.dir, "..")
const EXAMPLE = ":wrench: fix(setup): keep the recorded answers"

/** Titles in the grammar: every pair of the table, a scope, a breaking `!` and the generated ones. */
const accepted = [
  EXAMPLE,
  ":tada: feat(cli): show true and false for every on/off setting and flag",
  ":tada: perf(state): read each record once",
  ":tada: release: HolyAgent 0.6.0",
  ":wrench: fix: keep the recorded answers",
  ":blue_book: docs: document the title grammar",
  ":broom: chore(release): bump the version to 0.6.0",
  ":broom: chore: reconcile main into dev after the release squash (#12)",
  ":broom: refactor(core)!: drop the old aliases",
  ":broom: test(vcs): cover the squash title",
  ":broom: ci(ci): check titles",
  ...Object.keys(SCOPES).map((scope) => `:wrench: fix(${scope}): keep the recorded answers`),
  ":broom: build: bundle the plugin once",
  ":broom: style: sort the imports",
  ":broom: revert: undo the grammar change",
]

/** Titles outside it: the old form, a wrong pair, a typo, Unicode and malformed ones. */
const refused = [
  // The form before the emoji.
  "fix: keep the recorded answers",
  "chore(release): HolyAgent 0.5.0",
  "feat(settings): show true and false for every on/off setting and flag",
  "release: HolyAgent 0.5.0",
  "Update README",
  // An emoji that does not belong to the type.
  ":wrench: feat: keep the recorded answers",
  ":tada: fix: keep the recorded answers",
  ":tada: chore: keep the recorded answers",
  ":tada: docs: keep the recorded answers",
  ":broom: feat: keep the recorded answers",
  ":broom: release: HolyAgent 0.6.0",
  ":blue_book: fix: keep the recorded answers",
  ":wrench: release: HolyAgent 0.6.0",
  // A type outside the table, an unknown or mistyped shortcode, upper case and Unicode.
  ":blue_book: doc: keep the recorded answers",
  ":tada: exp: keep the recorded answers",
  ":sparkles: feat: keep the recorded answers",
  ":tata: feat: keep the recorded answers",
  ":TADA: feat: keep the recorded answers",
  "🎉 feat: keep the recorded answers",
  "🎉 :tada: feat: keep the recorded answers",
  // A malformed title.
  ":tada:feat: keep the recorded answers",
  ":tada:  feat: keep the recorded answers",
  " :tada: feat: keep the recorded answers",
  ":tada: feat:keep the recorded answers",
  ":tada: feat:  keep the recorded answers",
  ":tada: feat: ",
  ":tada: feat",
  ":tada: Feat: keep the recorded answers",
  ":tada: feat(CLI): keep the recorded answers",
  // A scope outside the list, a second name for one in it included.
  ":tada: feat(benchmark): keep the recorded answers",
  ":tada: feat(hook): keep the recorded answers",
  ":tada: feat(version-control): keep the recorded answers",
  ":tada: feat(cli/setup): keep the recorded answers",
  ":tada: feat(): keep the recorded answers",
  ":tada: release HolyAgent 0.6.0",
  ":tada:",
  "",
]

const workflow = Bun.YAML.parse(
  readFileSync(join(repoRoot, ".github/workflows/validation.yml"), "utf8"),
) as {
  jobs: Record<string, { steps?: Array<{ name?: string; run?: string }> }>
}
const step = workflow.jobs["branch-model"]?.steps?.find(
  (candidate) => candidate.name === "Require a Conventional Commits title",
)

/**
 * Runs the branch-model step on `title` the way the workflow does, with the title in the
 * environment.
 */
const runStep = (title: string) =>
  $`bash -e -c ${step?.run ?? "exit 2"}`
    .env({ ...process.env, PR_TITLE: title })
    .quiet()
    .nothrow()

describe("the TypeScript check", () => {
  const accepts = (title: string) =>
    Effect.runSync(Effect.exit(checkTitle(title)))._tag === "Success"

  test.each(accepted)("accepts %j", (title) => {
    expect(accepts(title)).toBe(true)
  })
  test.each(refused)("refuses %j", (title) => {
    expect(accepts(title)).toBe(false)
  })
})

describe("the branch-model step", () => {
  test("holds the pattern of the TypeScript check", () => {
    const held = /^\s*pattern='(.+)'$/m.exec(step?.run ?? "")?.[1]
    expect(held).toBe(TITLE_PATTERN)
  })

  test("passes a title in the grammar and fails one outside it", async () => {
    expect((await runStep(EXAMPLE)).exitCode).toBe(0)
    expect((await runStep("fix: keep the recorded answers")).exitCode).toBe(1)
  })
})

describe("a commit message", () => {
  const verdict = (message: string) =>
    Effect.runSync(
      Effect.match(checkMessage(message), {
        onFailure: (error) => error,
        onSuccess: () => "ok" as const,
      }),
    )

  test("passes when its first line is a title, whatever follows", () => {
    expect(verdict(`${EXAMPLE}\n\nThe detail, in the body.\nnot a title\n`)).toBe("ok")
  })

  test("is refused on a bad first line even when a later line is a title", () => {
    const refusal = verdict(`fix(setup): keep the recorded answers\n\n${EXAMPLE}\n`)
    expect(refusal).toBeInstanceOf(CommitTitleRefused)
    expect(refusal).toMatchObject({ title: "fix(setup): keep the recorded answers" })
    expect(String((refusal as CommitTitleRefused).message)).toContain(EXAMPLE)
  })

  test.each([
    "Merge branch 'dev' into feature",
    "Merge pull request #12 from owner/feature",
    'Revert ":wrench: fix: keep the recorded answers"',
    "fixup! :wrench: fix: keep the recorded answers",
    "squash! :wrench: fix: keep the recorded answers",
    "amend! :wrench: fix: keep the recorded answers",
  ])("skips the subject git writes, %j", (message) => {
    expect(verdict(`${message}\n\nbody\n`)).toBe("ok")
  })

  test("does not skip a title that only resembles one git writes", () => {
    for (const message of ["Merged the branch", "Reverted the change", "fixup: x", "amend!x"])
      expect(verdict(message), message).toBeInstanceOf(CommitTitleRefused)
  })

  test("takes the first line git keeps, after blank and comment lines", () => {
    expect(titleOf(`\n\n# Please enter the message\n${EXAMPLE}\n# more\n`)).toBe(EXAMPLE)
    expect(verdict(`\n# Please enter the message\n${EXAMPLE}\n`)).toBe("ok")
    expect(verdict(`\r\n${EXAMPLE}\r\n`)).toBe("ok")
  })

  test("is refused when it has no subject", () => {
    for (const message of ["", "\n\n", "# only a comment\n"])
      expect(verdict(message), message).toBeInstanceOf(CommitTitleRefused)
  })
})

describe("the commit-msg command", () => {
  const script = join(import.meta.dir, "commit-title.ts")
  const run = (...args: string[]) => $`${process.execPath} ${script} ${args}`.quiet().nothrow()
  const withMessage = async (message: string, use: (file: string) => Promise<void>) => {
    const dir = mkdtempSync(join(tmpdir(), "commit-title-"))
    try {
      const file = join(dir, "COMMIT_EDITMSG")
      writeFileSync(file, message)
      await use(file)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }

  test("exits 0 for a title and for a subject git writes", async () => {
    for (const message of [`${EXAMPLE}\n`, "Merge branch 'dev'\n"])
      await withMessage(message, async (file) =>
        expect((await run("check", file)).exitCode, message).toBe(0),
      )
  })

  test("exits 1 and names the grammar on a bad first line", async () => {
    await withMessage("fix: keep the recorded answers\n", async (file) => {
      const result = await run("check", file)
      expect(result.exitCode).toBe(1)
      expect(result.stderr.toString()).toContain("CommitTitleRefused")
      expect(result.stderr.toString()).toContain(EXAMPLE)
    })
  })

  test("exits 1 on a missing file and 2 on arguments it does not know", async () => {
    const missing = join(tmpdir(), "commit-title-missing-message")
    expect((await run("check", missing)).exitCode).toBe(1)
    expect((await run("check")).exitCode).toBe(2)
    expect((await run("lint", "file")).exitCode).toBe(2)
  })
})
