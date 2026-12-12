import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import type { Context } from "../src/api/context.ts"
import { homeAsTilde, homeSwapper } from "../src/domain/portable-text.ts"
import { assignment, intent } from "../src/index.ts"

describe("the home directory is written as ~ in the free text of a record", () => {
  const swap = homeSwapper({ HOME: "/home/ada" })

  test("replaces the whole directory and nothing that merely resembles it", () => {
    expect(swap("diff at /home/ada/x.diff and /home/ada.")).toBe("diff at ~/x.diff and ~.")
    for (const text of ["/home/ada2/x", "/mnt/home/ada/x", "/home/ada.bak/x", "../home/ada/x"])
      expect(swap(text)).toBe(text)
  })

  test("takes USERPROFILE of a Windows home in either separator and any case of the drive", () => {
    const win = homeSwapper({ USERPROFILE: String.raw`C:\Users\ada` })
    expect(win(String.raw`C:\Users\ada\x`)).toBe(String.raw`~\x`)
    expect(win("c:/users/ada/x")).toBe("~/x")
  })

  test("leaves a value alone when there is no usable home, and maps nested strings otherwise", () => {
    expect(homeAsTilde("see /home/ada/x", { HOME: "/" })).toBe("see /home/ada/x")
    expect(homeAsTilde({ a: ["/home/ada/x", 1], b: undefined }, { HOME: "/home/ada" })).toEqual({
      a: ["~/x", 1],
      b: undefined,
    })
  })
})

describe("a criterion or evidence label that names the home directory is still accepted", () => {
  let home: string

  beforeEach(async () => {
    home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-core-portable-")))
  })
  afterEach(() => rm(home, { recursive: true, force: true, maxRetries: 5 }))

  const context = (): Context => ({
    cwd: home,
    env: { HOME: home },
    host: "claude",
    execution: { host: "claude", ttlMinutes: 55, workflowsAvailable: false },
    authorize: () => true,
  })

  const out = () => join(home, "out.txt")
  const log = () => join(home, "run.log")

  /** A Running Assignment whose criterion and evidence label name the home directory. */
  const running = async (ctx: Context) => {
    await Effect.runPromise(intent.create(ctx, { objective: "Write the output" }))
    const started = await Effect.runPromise(
      assignment.dispatch(ctx, {
        roleTask: "Worker.implementation",
        objective: "Write the output",
        criteria: [
          { text: `The output exists at ${out()}`, blocking: true, dimension: "behavior" },
        ],
        evidence: [`log at ${log()}`],
        ownershipPaths: ["src/out.ts"],
      }),
    )
    const id = started.assignment.id
    await Effect.runPromise(assignment.record(ctx, { id, agent: "agent-1" }))
    return id
  }

  const prose = () =>
    [
      "Written.",
      "",
      "evidence:",
      `- The output exists at ${out()}: ok, ${out()} holds the text`,
      `- log at ${log()}: no errors in ${log()}`,
    ].join("\n")

  const json = () => ({
    status: "done" as const,
    changed_paths: ["src/out.ts"],
    checks: [{ command: `cat ${out()}`, exit: 0 }],
    blockers: [],
    notes: [`log kept at ${log()}`],
    evidence: [
      { key: `The output exists at ${out()}`, support: `ok, ${out()} holds the text` },
      { key: `log at ${log()}`, support: `no errors in ${log()}` },
    ],
  })

  /** The stored Assignment, as text. */
  const stored = async (ctx: Context, id: string) =>
    JSON.stringify(await Effect.runPromise(assignment.show(ctx, { id })))

  /**
   * What the stored record keeps: the home directory as `~` in the free text, the declared keys as
   * declared.
   */
  const expectPortable = async (ctx: Context, id: string) => {
    const shown = JSON.parse(await stored(ctx, id)) as {
      readonly result: string
      readonly acceptance: {
        readonly rationale: string
        readonly criteria: ReadonlyArray<{ criterion: string; support: string }>
        readonly evidence: ReadonlyArray<{ label: string; support: string }>
      }
    }
    expect(shown.result).toContain("~")
    expect(shown.result).not.toContain(home)
    expect(shown.acceptance.rationale).toBe("checked ~/out.txt")
    expect(shown.acceptance.criteria).toEqual([
      { criterion: `The output exists at ${out()}`, support: "ok, ~/out.txt holds the text" },
    ])
    expect(shown.acceptance.evidence).toEqual([
      { label: `log at ${log()}`, support: "no errors in ~/run.log" },
    ])
  }

  test("close accepts a prose report", async () => {
    const ctx = context()
    const id = await running(ctx)
    await Effect.runPromise(
      assignment.close(ctx, {
        id,
        outcome: "success",
        report: prose(),
        accept: `checked ${out()}`,
      }),
    )
    await expectPortable(ctx, id)
  })

  test("close accepts a JSON report", async () => {
    const ctx = context()
    const id = await running(ctx)
    await Effect.runPromise(
      assignment.close(ctx, {
        id,
        outcome: "success",
        reportJson: json(),
        accept: `checked ${out()}`,
      }),
    )
    await expectPortable(ctx, id)
  })

  test("accept takes the stored result of a prose report, which already has the form of ~", async () => {
    const ctx = context()
    const id = await running(ctx)
    await Effect.runPromise(assignment.close(ctx, { id, outcome: "success", report: prose() }))
    await Effect.runPromise(assignment.accept(ctx, { id, rationale: `checked ${out()}` }))
    await expectPortable(ctx, id)
  })

  test("accept takes the stored result of a JSON report", async () => {
    const ctx = context()
    const id = await running(ctx)
    await Effect.runPromise(assignment.close(ctx, { id, outcome: "success", reportJson: json() }))
    await Effect.runPromise(assignment.accept(ctx, { id, rationale: `checked ${out()}` }))
    await expectPortable(ctx, id)
  })

  test("accept takes a corrected report written with the home directory", async () => {
    const ctx = context()
    const id = await running(ctx)
    await Effect.runPromise(
      assignment.close(ctx, { id, outcome: "success", report: "Written, no evidence yet." }),
    )
    await Effect.runPromise(
      assignment.accept(ctx, { id, rationale: `checked ${out()}`, report: prose() }),
    )
    await expectPortable(ctx, id)
  })

  test("accept with the home known takes a result stored while it was not, which kept the raw path", async () => {
    const ctx = context()
    const id = await running(ctx)
    await Effect.runPromise(
      assignment.close({ ...ctx, env: {} }, { id, outcome: "success", report: prose() }),
    )
    await Effect.runPromise(assignment.accept(ctx, { id, rationale: `checked ${out()}` }))
    const shown = JSON.parse(await stored(ctx, id)) as {
      readonly acceptance: { readonly criteria: ReadonlyArray<{ criterion: string }> }
    }
    expect(shown.acceptance.criteria.map(({ criterion }) => criterion)).toEqual([
      `The output exists at ${out()}`,
    ])
  })

  test("a line for another path under the home directory supports nothing", async () => {
    const ctx = context()
    const id = await running(ctx)
    const other = prose().replace(
      `- The output exists at ${out()}`,
      `- The output exists at ${join(home, "other.txt")}`,
    )
    const failure = await Effect.runPromise(
      assignment
        .close(ctx, { id, outcome: "success", report: other, accept: "checked" })
        .pipe(Effect.flip),
    )
    expect(failure._tag).toBe("InsufficientAcceptance")
  })

  test("a report that names neither key still fails the acceptance with the declared texts", async () => {
    const ctx = context()
    const id = await running(ctx)
    const failure = await Effect.runPromise(
      assignment
        .close(ctx, {
          id,
          outcome: "success",
          report: "Written.\n\nevidence:\n- something else: ok",
          accept: "checked",
        })
        .pipe(Effect.flip),
    )
    expect(failure._tag).toBe("InsufficientAcceptance")
    expect(JSON.stringify(failure)).toContain(out())
  })
})
