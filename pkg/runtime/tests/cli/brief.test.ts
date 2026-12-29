import { afterEach, beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test"
import { mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { renderPrompt } from "@holyagent/core/api/report.ts"
import { ROUTES } from "@holyagent/core/domain/route.ts"
import { decode } from "@toon-format/toon"
import { $ } from "bun"
import { Effect } from "effect"

import { briefText } from "../../src/cli/brief.ts"
import { StdinMissing } from "../../src/cli/errors.ts"
import { run } from "../../src/cli/program.ts"
import { firstPassPrompt } from "../../src/prompts/index.ts"
import { assignment } from "../fixtures.ts"

setDefaultTimeout(30_000)

const AGENT = "reviewer-code"

describe("briefText", () => {
  test("starts a Pi Reviewer.code or Reviewer.security brief with its first-pass prompt, then the Assignment", () => {
    for (const roleTask of ["Reviewer.code", "Reviewer.security"] as const) {
      const review = assignment({ roleTask, objective: "Review <base>...<head>" })
      const text = briefText(review, AGENT, "pi")
      expect(text).toBe(
        `${firstPassPrompt(roleTask)}\n\n## Assignment\n\n${renderPrompt(review, AGENT)}`,
      )
      // The range comes from the Assignment below the prompt, and no Pi placeholder is left.
      expect(text).toContain("the refs the Assignment below names")
      expect(text).not.toContain("${")
      expect(text.indexOf("First pass:")).toBeLessThan(text.indexOf("Role: "))
    }
  })

  test("leaves the brief of every other role on Pi, and of every role on Claude, as the Assignment alone", () => {
    for (const route of ROUTES) {
      const task = assignment({ roleTask: route.roleTask })
      expect(briefText(task, route.agent, "claude")).toBe(renderPrompt(task, route.agent))
      if (route.roleTask !== "Reviewer.code" && route.roleTask !== "Reviewer.security")
        expect(briefText(task, route.agent, "pi")).toBe(renderPrompt(task, route.agent))
    }
  })

  test("carries the user's standing limits, a review's too, under Constraints in the brief of every role", () => {
    const limit = "Nothing gets built or tested on my machine."
    const other = "Keep every change inside src/handlers."
    for (const route of ROUTES) {
      const task = assignment({ roleTask: route.roleTask, constraints: [limit, other] })
      const text = briefText(task, route.agent, "claude")
      expect(text).toContain(`Constraints:\n- ${limit}\n- ${other}`)
      // The constraints come before the criteria, so a reader has them before its first check.
      expect(text.indexOf("Constraints:")).toBeLessThan(text.indexOf("Acceptance criteria:"))
    }
  })

  test("adds no Constraints section when the user stated no limit, so a limit AGENTS.md already holds is not repeated", () => {
    const text = briefText(assignment({ constraints: [] }), "worker-implementation", "claude")
    expect(text).not.toContain("Constraints:")
  })

  test("omits the standing checks paragraph and closing evidence paragraph, and includes Intent after the role line", () => {
    for (const route of ROUTES) {
      for (const host of ["claude", "pi"] as const) {
        const task = assignment({ roleTask: route.roleTask })
        const text = briefText(task, route.agent, host)
        expect(text).toContain(`\nIntent: ${task.intentId}\nObjective: `)
        expect(text).not.toContain("Standing rule:")
        expect(text).not.toContain("End your report with an `evidence:` line")
      }
    }
  })

  test("lists the goal criteria the Assignment serves, under the goal's definition of better, on every host", () => {
    const goal = [
      { id: "c1", text: "p95 drops", source: "user", kind: "metric", target: "p95 -10%" },
    ] as const
    const task = assignment({ roleTask: "Worker.implementation", serves: ["c1"] })
    for (const host of ["claude", "pi"] as const) {
      const text = briefText(task, "worker-implementation", host, goal)
      expect(text).toBe(renderPrompt(task, "worker-implementation", goal))
      expect(text).toContain("(the goal's definition of better)")
      expect(text).toContain("c1 [metric, p95 -10%] p95 drops")
      // The brief asks for the evidence line itself, so the specialist text does not repeat it.
      expect(text).toContain(
        "Also give one `<criterion id>: <support>` line in the `evidence:` block for each goal criterion above.",
      )
    }
    expect(briefText(assignment({}), "worker-implementation", "claude")).not.toContain(
      "each goal criterion above",
    )
  })
})

let project: string
let home: string
beforeEach(async () => {
  project = await realpath(await mkdtemp(join(tmpdir(), "holyagent-brief-")))
  home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-briefh-")))
  await $`git init -q -b main`.cwd(project).quiet()
  await $`git -c user.name=t -c user.email=t@t commit -q --allow-empty -m init`.cwd(project).quiet()
})
afterEach(() =>
  Promise.all([
    rm(project, { recursive: true, force: true }),
    rm(home, { recursive: true, force: true }),
  ]),
)

const cli = (
  argv: ReadonlyArray<string>,
  stdin: unknown,
  host: string,
  env: Readonly<Record<string, string>> = {},
) =>
  Effect.runPromise(
    run(argv, {
      cwd: project,
      env: { HOME: home, HOLYAGENT_HOST: host, ...env },
      stdin:
        stdin === undefined
          ? Effect.fail(new StdinMissing({ reason: "none" }))
          : Effect.succeed(JSON.stringify(stdin)),
    }),
  )

/**
 * Dispatches an Assignment of the role under a host; returns the prompt the root sends and the
 * brief file's text.
 */
const dispatched = async (
  roleTask: string,
  host: string,
  env: Readonly<Record<string, string>> = {},
) => {
  await cli(
    ["intent", "create"],
    { objective: "Review the parser", requirements: ["Keep it under 1 MB."] },
    host,
  )
  const out = await cli(
    ["assignment", "dispatch"],
    {
      roleTask,
      ...(roleTask === "Worker.implementation" ? { decides: "how to structure the change" } : {}),
      objective: "Review the range abc...def",
      criteria: [{ text: "sound", blocking: true, dimension: "behavior" }],
      ...(roleTask.startsWith("Worker") ? { ownershipPaths: ["src/a.ts"] } : {}),
    },
    host,
    env,
  )
  expect(out.stderr).toBe("")
  const [head = "", prompt = ""] = out.stdout.split("\nprompt:\n")
  const id = String((decode(`${head}\n`) as Record<string, unknown>)["id"])
  const path = /at (\S+\.md) with/.exec(prompt)?.[1] ?? ""
  return { id, prompt: prompt.replace(/\n$/, ""), brief: await Bun.file(path).text() }
}

test("a reviewer, and no writer, gets what the user asked for in its brief", async () => {
  expect((await dispatched("Reviewer.code", "claude")).brief).toContain("- Keep it under 1 MB.")
  expect((await dispatched("Worker.implementation", "claude")).brief).not.toContain("1 MB")
})

describe("the method line", () => {
  const plugin = join(import.meta.dir, "../../../integrations/claude/dist/holyagent")
  const method = (file: string) => join(plugin, "skills", "methods", "references", `${file}.md`)

  test("under Claude Code names the method files of the role by path, below the objective", async () => {
    const { brief } = await dispatched("Reviewer.code", "claude", { CLAUDE_PLUGIN_ROOT: plugin })
    expect(brief).toContain(
      `\nMethod: read ${method("code-review")} and ${method("reviewing")} together with your first calls.`,
    )
    expect(brief.indexOf("Objective:")).toBeLessThan(brief.indexOf("Method:"))
  })

  test("is absent for a role that needs none, outside Claude Code and when no plugin folder is found", async () => {
    const env = { CLAUDE_PLUGIN_ROOT: plugin }
    for (const { brief } of [
      await dispatched("Worker.mechanical", "claude", env),
      await dispatched("Reviewer.testing", "pi", env),
      await dispatched("Reviewer.testing", "claude", { CLAUDE_PLUGIN_ROOT: home }),
    ])
      expect(brief).not.toContain("Method:")
  })
})

describe("assignment dispatch", () => {
  test("under Pi writes the first-pass prompt at the start of a code or security reviewer's brief", async () => {
    const code = await dispatched("Reviewer.code", "pi")
    expect(code.brief).toStartWith(firstPassPrompt("Reviewer.code") ?? "no prompt")
    expect(code.brief).toContain(
      `## Assignment\n\nRole: Reviewer.code (default-reader). Assignment: ${code.id}.`,
    )
    expect(code.brief).toContain("Objective: Review the range abc...def")
  })

  test("keeps the printed prompt, and the briefs of other roles and of Claude, as before", async () => {
    const reviewer = await dispatched("Reviewer.code", "pi")
    // The prompt is the journal key's input, so it names the brief and carries no review text.
    expect(reviewer.prompt.split("\n")).toHaveLength(2)
    expect(reviewer.prompt).toStartWith(
      `Role: Reviewer.code (default-reader). Assignment: ${reviewer.id}.`,
    )
    expect(reviewer.prompt).not.toContain("First pass")
    const testing = await dispatched("Reviewer.testing", "pi")
    expect(testing.brief).toStartWith(
      `Role: Reviewer.testing (default-reader). Assignment: ${testing.id}.`,
    )
    const worker = await dispatched("Worker.implementation", "pi")
    expect(worker.brief).toStartWith("Role: Worker.implementation (default-writer).")
    const claude = await dispatched("Reviewer.code", "claude")
    expect(claude.brief).toStartWith(
      `Role: Reviewer.code (holyagent:default-reader). Assignment: ${claude.id}.`,
    )
    expect(claude.brief).not.toContain("First pass")
  })
})
