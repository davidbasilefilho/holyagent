import { mkdir, realpath } from "node:fs/promises"
import { join } from "node:path"

import { $ } from "bun"

const AT = "2026-01-02T03:04:05.000Z"

/** Where a project keeps its state. */
export type Mode = "local" | "work" | "branch"

/**
 * Where the state folder of `root`'s project is in a mode, as the state work tree's name is
 * `holyagent/state`'s.
 */
export const stateFolder = (root: string, mode: Mode = "local") =>
  join(
    root,
    mode === "branch"
      ? "project/.git/holyagent/holyagent-state-c9bdc9d6fc/.holyagent"
      : "project/.holyagent",
  )

const git = (cwd: string, ...args: ReadonlyArray<string>) =>
  $`git -c user.name=x -c user.email=x@example.com -c commit.gpgsign=false -c core.hooksPath=/dev/null -c init.defaultBranch=main -C ${cwd} ${args}`.quiet()

const write = (path: string, value: unknown) =>
  Bun.write(path, typeof value === "string" ? value : `${JSON.stringify(value, undefined, 2)}\n`)

/** The snooze of an Assignment for two idle stops. */
export const SNOOZE = { stops: 2, userAnswer: "yes", at: AT }

/** The records and the small files a case starts with. */
export interface State {
  readonly mode?: Mode
  /** More fields of the open Intent `intent-a1`; `false` leaves its file damaged. */
  readonly intent?: Record<string, unknown> | false
  /** More fields of each Running Assignment, by its short id. */
  readonly assignments?: Record<string, Record<string, unknown>>
  /** Names the files as before names lost the record's kind. */
  readonly old?: boolean
  /** The remote has the state branch as it is. */
  readonly sent?: boolean
  /** Files below `local/` of the state folder. */
  readonly local?: Record<string, unknown>
  /** What the session `s1` made or used; all of it when absent. */
  readonly touched?: { intents: ReadonlyArray<string>; assignments: ReadonlyArray<string> }
}

/** Makes the project of a place a repository with an open Intent and Running Assignments. */
export const withState =
  ({
    mode = "local",
    intent = {},
    assignments = { b1: {} },
    old,
    sent,
    local,
    touched,
  }: State = {}) =>
  async (root: string) => {
    const project = join(root, "project")
    await git(root, "init", "-q", project)
    await git(project, "commit", "-q", "--allow-empty", "-m", "x")
    await git(project, "config", "holyagent.stateMode", mode)
    const folder = stateFolder(root, mode)
    const tree = join(folder, "..")
    if (mode === "branch") {
      await git(project, "worktree", "add", "-q", "-b", "holyagent/state", tree)
      await Bun.write(`${await realpath(tree)}.ready`, "")
    }
    const place = join(folder, `intents/fix-it-${old ? "intent-" : ""}a1`)
    await write(
      join(place, "intent.json"),
      intent === false
        ? "{"
        : {
            id: "intent-a1",
            slug: "fix-it",
            objective: "Fix it",
            requirements: [],
            revision: 1,
            state: "Open",
            createdAt: AT,
            ...intent,
          },
    )
    for (const [id, extra] of Object.entries(assignments))
      await write(
        join(place, `assignments/worker-implementation-${old ? "assignment-" : ""}${id}.json`),
        {
          id: `assignment-${id}`,
          intentId: "intent-a1",
          intentRevision: 1,
          roleTask: "Worker.implementation",
          slug: "",
          objective: `Do ${id}`,
          state: "Running",
          scope: [],
          constraints: [],
          criteria: [{ text: "works", blocking: true, dimension: "behavior" }],
          evidence: [],
          ownershipPaths: ["src"],
          dependencies: [],
          independentFrom: [],
          specialist: { agentId: "a1", model: "opus", effort: "low", startedAt: AT },
          createdAt: AT,
          ...extra,
        },
      )
    if (mode === "branch") {
      await git(tree, "add", ".holyagent")
      await git(tree, "commit", "-q", "-m", "x")
      await mkdir(join(root, "remote"))
      await git(join(root, "remote"), "init", "-q", "--bare")
      await git(project, "remote", "add", "origin", join(root, "remote"))
      if (sent) await git(tree, "push", "-q", "origin", "holyagent/state")
    }
    const files = {
      "reminders/touched/s1.json": touched ?? {
        intents: ["intent-a1"],
        assignments: Object.keys(assignments).map((id) => `assignment-${id}`),
      },
      ...local,
    }
    for (const [name, value] of Object.entries(files))
      await write(join(folder, "local", name), value)
  }
