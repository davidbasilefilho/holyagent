import { describe, expect, test } from "bun:test"
import { cp, mkdir, mkdtemp, rename, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { Effect } from "effect"

import { verifyClaudeDistribution } from "../../integrations/claude/src/distribution.ts"
import { DIST_DIRECTORY as CLAUDE_DIST } from "../../integrations/claude/src/files.ts"
import { verifyPiDistribution } from "../../integrations/pi/src/distribution.ts"
import { DIST_DIRECTORY as PI_DIST } from "../../integrations/pi/src/files.ts"
import {
  DistributionError,
  distributionProblems,
  expectedSkillFiles,
  verifyDistribution,
} from "../src/instructions/distribution.ts"
import { SKILL_CATEGORIES } from "../src/instructions/skills.ts"
import { codexSkillFiles } from "../src/setup/codex/assets.ts"

const REPOSITORY = join(import.meta.dir, "../../..")

const failure = <E>(effect: Effect.Effect<void, E>) => Effect.runPromise(Effect.flip(effect))

/** The problems a verification fails with; any other failure leaves the list empty and fails. */
const problemsOf = async <E>(effect: Effect.Effect<void, E>): Promise<ReadonlyArray<string>> => {
  const error = await failure(effect)
  expect(error).toBeInstanceOf(DistributionError)
  return error instanceof DistributionError ? error.problems : []
}

describe("distributionProblems", () => {
  const expected = [
    { path: "skills/a/SKILL.md", skill: "a/SKILL.md" },
    { path: "skills/a/notes.md", skill: "a/notes.md" },
    { path: "skills/setup/SKILL.md" },
  ]
  const output = ["skills/a/SKILL.md", "skills/a/notes.md", "skills/setup/SKILL.md", "hooks.json"]

  test("finds nothing when the output holds exactly the expected files", () => {
    expect(distributionProblems(expected, output, ["skills"])).toEqual([])
  })

  test("reports a file the output lacks", () => {
    expect(
      distributionProblems(
        expected,
        output.filter((path) => path !== "skills/a/notes.md"),
        ["skills"],
      ),
    ).toEqual(["missing: skills/a/notes.md"])
  })

  test("reports a copy in another place as misplaced, with the file it should be", () => {
    const moved = [
      ...output.filter((path) => path !== "skills/a/SKILL.md"),
      "guidance/x/a/SKILL.md",
    ]
    expect(distributionProblems(expected, moved, ["skills"])).toEqual([
      "misplaced: guidance/x/a/SKILL.md (a copy of a/SKILL.md)",
      "missing: skills/a/SKILL.md",
    ])
  })

  test("reports a file no source gives the harness, in a skill folder or as a SKILL.md anywhere", () => {
    expect(
      distributionProblems(
        expected,
        [...output, "skills/old/SKILL.md", "skills/a/stale.md", "elsewhere/SKILL.md"],
        ["skills"],
      ),
    ).toEqual([
      "left over: elsewhere/SKILL.md",
      "left over: skills/a/stale.md",
      "left over: skills/old/SKILL.md",
    ])
  })

  test("leaves files that are not skills and lie outside the skill folders alone", () => {
    expect(distributionProblems(expected, [...output, "agents/root.md"], ["skills"])).toEqual([])
  })

  test("fails the verification with every problem named", async () => {
    const error = await failure(verifyDistribution("Harness", expected, [], ["skills"]))
    expect(error._tag).toBe("DistributionError")
    expect(error.message).toContain("Harness distributes its skills wrongly")
    expect(error.problems).toHaveLength(3)
    await Effect.runPromise(verifyDistribution("Harness", expected, output, ["skills"]))
  })
})

describe("the committed outputs hold exactly the skill files of their sources", () => {
  test("Claude Code: skills/<name>/SKILL.md, setup and the standalone plugins", async () => {
    await Effect.runPromise(verifyClaudeDistribution(REPOSITORY))
  })

  test("Pi and T3: skills/<family>/<name>/SKILL.md for each family", async () => {
    await Effect.runPromise(verifyPiDistribution(REPOSITORY))
  })

  test("Codex: the plugin payload's skills/<name>/SKILL.md", async () => {
    const expected = await Effect.runPromise(expectedSkillFiles("gpt-6.2", "skills"))
    expect(expected.length).toBeGreaterThan(0)
    await Effect.runPromise(
      verifyDistribution(
        "Codex",
        expected,
        codexSkillFiles.map(({ path }) => path),
        ["skills"],
      ),
    )
  })

  test("Codex fails on a payload with a file missing, misplaced or left over", async () => {
    const expected = await Effect.runPromise(expectedSkillFiles("gpt-6.2", "skills"))
    const paths = codexSkillFiles.map(({ path }) => path)
    const broken = [
      ...paths.filter((path) => path !== "skills/hillclimb/SKILL.md"),
      "plugins/hillclimb/SKILL.md",
      "skills/retired/SKILL.md",
    ]
    expect(await problemsOf(verifyDistribution("Codex", expected, broken, ["skills"]))).toEqual([
      "left over: skills/retired/SKILL.md",
      "misplaced: plugins/hillclimb/SKILL.md (a copy of hillclimb/SKILL.md)",
      "missing: skills/hillclimb/SKILL.md",
    ])
  })
})

/** A temporary repository root holding a copy of the skill folders of a committed output. */
const copyOf = async (dist: string, folders: ReadonlyArray<string>): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), "holyagent-distribution-"))
  for (const folder of folders)
    await cp(join(REPOSITORY, dist, folder), join(root, dist, folder), { recursive: true })
  return root
}

describe("a built output that drifts from its sources fails the check", () => {
  test("Claude Code: a missing, misplaced and left-over skill file", async () => {
    const root = await copyOf(CLAUDE_DIST, [
      "holyagent/skills",
      ...SKILL_CATEGORIES.map(({ name }) => name),
    ])
    try {
      await Effect.runPromise(verifyClaudeDistribution(root))
      const dist = join(root, CLAUDE_DIST, "holyagent")
      await rm(join(dist, "skills/state-mode/SKILL.md"))
      await mkdir(join(dist, "guidance/claude-5.5/web-design"), { recursive: true })
      await rename(
        join(dist, "skills/web-design/SKILL.md"),
        join(dist, "guidance/claude-5.5/web-design/SKILL.md"),
      )
      await Bun.write(join(dist, "skills/retired-skill/SKILL.md"), "old")
      expect(await problemsOf(verifyClaudeDistribution(root))).toEqual([
        "left over: holyagent/skills/retired-skill/SKILL.md",
        "misplaced: holyagent/guidance/claude-5.5/web-design/SKILL.md (a copy of web-design/SKILL.md)",
        "missing: holyagent/skills/state-mode/SKILL.md",
        "missing: holyagent/skills/web-design/SKILL.md",
      ])
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("Pi and T3: a family folder missing a skill, a skill in the wrong family and a stray file", async () => {
    const root = await copyOf(PI_DIST, ["skills"])
    try {
      await Effect.runPromise(verifyPiDistribution(root))
      const skills = join(root, PI_DIST, "skills")
      await rm(join(skills, "gpt-6/hillclimb/SKILL.md"))
      await mkdir(dirname(join(root, PI_DIST, "guidance/kimi-k3.1/user-busy/SKILL.md")), {
        recursive: true,
      })
      await rename(
        join(skills, "kimi-k3.1/user-busy/SKILL.md"),
        join(root, PI_DIST, "guidance/kimi-k3.1/user-busy/SKILL.md"),
      )
      await Bun.write(join(skills, "gpt-6.2/dev-server/stale.md"), "old")
      expect(await problemsOf(verifyPiDistribution(root))).toEqual([
        "left over: skills/gpt-6.2/dev-server/stale.md",
        "misplaced: guidance/kimi-k3.1/user-busy/SKILL.md (a copy of user-busy/SKILL.md)",
        "missing: skills/gpt-6/hillclimb/SKILL.md",
        "missing: skills/kimi-k3.1/user-busy/SKILL.md",
      ])
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
