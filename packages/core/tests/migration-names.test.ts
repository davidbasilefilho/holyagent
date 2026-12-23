import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { spawnSync } from "node:child_process"
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { Effect } from "effect"

import { Assignment, type AssignmentDraft, createAssignment } from "../src/domain/assignment.ts"
import { createIntent, Intent } from "../src/domain/intent.ts"
import { BranchRecord, PullRecord } from "../src/domain/links.ts"
import { encodeJson } from "../src/state/files.ts"
import { renameLegacyNames } from "../src/state/migration-names.ts"
import { readOpenState, readState, updateState } from "../src/state/store.ts"
import { resolveState } from "../src/state/tree.ts"

const NOW = "2026-01-02T12:00:00.000Z"

const draft: AssignmentDraft = {
  intentId: "intent-0mg8k2x1a-7f3q",
  intentRevision: 1,
  roleTask: "Worker.implementation",
  objective: "Build the parser",
  scope: ["parser"],
  constraints: [],
  criteria: [{ text: "parses", blocking: true, dimension: "behavior" }],
  evidence: ["tests"],
  ownershipPaths: ["src/parser.ts"],
  dependencies: [],
  independentFrom: [],
}

const branch = {
  id: "branch-0mg8k2x2b-aaaa",
  intentId: "intent-0mg8k2x1a-7f3q",
  branch: "feature/parser",
  commit: "0123456789abcdef",
  committedAt: NOW,
}
const pull = {
  id: "pull-0mg8k2x3c-bbbb",
  intentId: "intent-0mg8k2x1a-7f3q",
  number: 7,
  url: "https://github.com/octo/project/pull/7",
  branch: "feature/parser",
  created: true,
  recordedAt: NOW,
}

/** The old names of the fixture records, relative to the state folder, and their new names. */
const OLD = {
  intent: "intents/parse-everything-intent-0mg8k2x1a-7f3q/intent.json",
  assignment:
    "intents/parse-everything-intent-0mg8k2x1a-7f3q/assignments/worker-implementation-build-the-parser-assignment-0mg8k2x1b-9zzz.json",
  second:
    "intents/parse-everything-intent-0mg8k2x1a-7f3q/assignments/explorer-lookup-find-the-entry-assignment-0mg8k2x1c-8yyy.json",
  branch: "intents/parse-everything-intent-0mg8k2x1a-7f3q/branches/branch-0mg8k2x2b-aaaa.json",
  pull: "intents/parse-everything-intent-0mg8k2x1a-7f3q/pulls/pull-0mg8k2x3c-bbbb.json",
}
const NEW = {
  intent: "intents/parse-everything-0mg8k2x1a-7f3q/intent.json",
  assignment:
    "intents/parse-everything-0mg8k2x1a-7f3q/assignments/worker-implementation-build-the-parser-0mg8k2x1b-9zzz.json",
  second:
    "intents/parse-everything-0mg8k2x1a-7f3q/assignments/explorer-lookup-find-the-entry-0mg8k2x1c-8yyy.json",
  branch: "intents/parse-everything-0mg8k2x1a-7f3q/branches/0mg8k2x2b-aaaa.json",
  pull: "intents/parse-everything-0mg8k2x1a-7f3q/pulls/0mg8k2x3c-bbbb.json",
}

/** The text of each fixture record, by key. */
const records = () =>
  Effect.gen(function* () {
    const created = yield* createIntent(
      { intents: [], assignments: [] },
      { id: "intent-0mg8k2x1a-7f3q", objective: "Parse everything", now: NOW },
    )
    const first = yield* createAssignment({ intents: created.intents, assignments: [] }, draft, {
      id: "assignment-0mg8k2x1b-9zzz",
      now: NOW,
    })
    const second = yield* createAssignment(
      { intents: created.intents, assignments: first.assignments },
      { ...draft, roleTask: "Explorer.lookup", objective: "Find the entry", ownershipPaths: [] },
      { id: "assignment-0mg8k2x1c-8yyy", now: NOW },
    )
    return {
      intent: yield* encodeJson(Intent, created.intent),
      assignment: yield* encodeJson(Assignment, first.assignments[0]!),
      second: yield* encodeJson(Assignment, second.assignments[0]!),
      branch: yield* encodeJson(BranchRecord, branch),
      pull: yield* encodeJson(PullRecord, pull),
    }
  })

const put = async (directory: string, path: string, text: string) => {
  await mkdir(dirname(join(directory, path)), { recursive: true })
  await writeFile(join(directory, path), text)
}

/** Every file below the state folder except per-clone ones, with its text, in a stable order. */
const files = async (directory: string): Promise<Record<string, string>> => {
  const names = (await readdir(directory, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(directory.length + 1))
    .filter((name) => !name.startsWith("local"))
    .map((name) => name.replaceAll("\\", "/"))
    .toSorted()
  return Object.fromEntries(
    await Promise.all(
      names.map(async (name) => [name, await readFile(join(directory, name), "utf8")] as const),
    ),
  )
}

let root: string
let directory: string

beforeEach(async () => {
  root = await mkdtemp(join(await realpath(tmpdir()), "holyagent-names-"))
  directory = join(root, ".holyagent")
})
afterEach(() => rm(root, { recursive: true, force: true }))

/** Writes the fixture under the names records had before they dropped their kind. */
const seedOld = async (target: string = directory) => {
  const text = await Effect.runPromise(records())
  for (const key of Object.keys(OLD) as Array<keyof typeof OLD>)
    await put(target, OLD[key], text[key])
  return text
}

describe("renaming state to names without the record kind", () => {
  test("renames every folder and file in place, keeps the contents, and a second run changes nothing", async () => {
    const text = await seedOld()

    const renamed = await Effect.runPromise(renameLegacyNames(directory))

    expect(await files(directory)).toEqual({
      [NEW.intent]: text.intent,
      [NEW.assignment]: text.assignment,
      [NEW.second]: text.second,
      [NEW.branch]: text.branch,
      [NEW.pull]: text.pull,
    })
    expect(renamed.length).toBe(5)
    // The ids inside the records are whole.
    expect(text.assignment).toContain('"id": "assignment-0mg8k2x1b-9zzz"')
    expect(JSON.parse(text.branch).id).toBe("branch-0mg8k2x2b-aaaa")

    const after = await files(directory)
    expect(await Effect.runPromise(renameLegacyNames(directory))).toEqual([])
    expect(await files(directory)).toEqual(after)
  })

  test("a half-migrated tree loads, and the next access finishes it", async () => {
    const text = await seedOld()
    // The Intent folder and the branch record are renamed; the Assignments and the pull are not.
    await rm(join(directory, dirname(OLD.intent)), { recursive: true })
    await put(directory, NEW.intent, text.intent)
    await put(
      directory,
      OLD.assignment.replace("parse-everything-intent-", "parse-everything-"),
      text.assignment,
    )
    await put(directory, NEW.branch, text.branch)
    await put(
      directory,
      OLD.pull.replace("parse-everything-intent-", "parse-everything-"),
      text.pull,
    )

    const state = await Effect.runPromise(readState(directory))

    expect(state.project.assignments.map((row) => row.id)).toEqual(["assignment-0mg8k2x1b-9zzz"])
    expect(state.links.branches.map((row) => row.id)).toEqual([branch.id])
    expect(state.links.pulls.map((row) => row.id)).toEqual([pull.id])
    expect(Object.keys(await files(directory)).toSorted()).toEqual(
      [NEW.intent, NEW.assignment, NEW.branch, NEW.pull].toSorted(),
    )
  })

  test("reads of old-named state load the records under their unchanged ids and migrate", async () => {
    await seedOld()

    const open = await Effect.runPromise(readOpenState(directory))

    expect(open.project.intents.map((row) => row.id)).toEqual(["intent-0mg8k2x1a-7f3q"])
    expect(open.project.assignments.map((row) => row.id).toSorted()).toEqual([
      "assignment-0mg8k2x1b-9zzz",
      "assignment-0mg8k2x1c-8yyy",
    ])
    expect(Object.keys(await files(directory)).toSorted()).toEqual(Object.values(NEW).toSorted())
  })

  test("a write migrates before it writes, so a record is never stored under two names", async () => {
    await seedOld()

    await Effect.runPromise(
      updateState(directory, (snapshot) =>
        Effect.succeed({
          assignments: snapshot.project.assignments.filter(
            (row) => row.id === "assignment-0mg8k2x1b-9zzz",
          ),
        }),
      ),
    )

    expect(Object.keys(await files(directory)).toSorted()).toEqual(Object.values(NEW).toSorted())
  })

  test("a record under both names with different content is reported and moves nothing more", async () => {
    const text = await seedOld()
    await put(directory, NEW.branch, text.branch.replace("0123456789abcdef", "fedcba9876543210"))
    // The Intent folder is already the new one: only the old-named branch file collides.
    await rm(join(directory, dirname(OLD.intent)), { recursive: true })
    await put(directory, NEW.intent, text.intent)
    await put(
      directory,
      OLD.branch.replace("parse-everything-intent-", "parse-everything-"),
      text.branch,
    )

    const outcome = await Effect.runPromise(renameLegacyNames(directory).pipe(Effect.flip))

    expect(outcome._tag).toBe("CorruptRecord")
  })

  test("a file that is not a record stays where it is", async () => {
    await put(directory, "intents/notes-intent-x/assignments/readme.json", "{}\n")
    await put(directory, "intents/notes-intent-x/intent.json", "not json\n")

    expect(await Effect.runPromise(renameLegacyNames(directory))).toEqual([])
    expect(Object.keys(await files(directory)).toSorted()).toEqual([
      "intents/notes-intent-x/assignments/readme.json",
      "intents/notes-intent-x/intent.json",
    ])
  })
})

const git = (cwd: string, ...args: string[]) => {
  const ran = spawnSync("git", args, { cwd, encoding: "utf8" })
  if (ran.status !== 0) throw new Error(`git ${args.join(" ")}: ${ran.stderr}`)
  return ran.stdout.trim()
}

describe("in branch state mode", () => {
  test("the renames are one commit on the state branch", async () => {
    git(root, "init", "-q", "-b", "main")
    git(root, "config", "user.name", "Octo")
    git(root, "config", "user.email", "octo@example.com")
    git(root, "config", "commit.gpgsign", "false")
    await writeFile(join(root, "a.txt"), "a\n")
    git(root, "add", "a.txt")
    git(root, "commit", "-q", "-m", "initial")
    git(root, "config", "holyagent.stateMode", "branch")
    const state = await Effect.runPromise(resolveState(root, {}, "create"))
    const stateDirectory = state.directory
    const worktree = dirname(stateDirectory)
    const text = await seedOld(stateDirectory)
    git(worktree, "add", "-f", ".holyagent")
    git(worktree, "commit", "-q", "--no-verify", "-m", "old names")
    const before = git(worktree, "rev-list", "--count", "HEAD")

    const loaded = await Effect.runPromise(readState(stateDirectory))

    expect(loaded.project.intents.map((row) => row.id)).toEqual(["intent-0mg8k2x1a-7f3q"])
    expect(Number(git(worktree, "rev-list", "--count", "HEAD"))).toBe(Number(before) + 1)
    expect(git(worktree, "status", "--porcelain", "--", ".holyagent")).toBe("")
    expect(
      git(worktree, "show", "--name-status", "--format=", "-M", "HEAD").split("\n").toSorted(),
    ).toEqual(
      Object.keys(OLD)
        .map(
          (key) =>
            `R100\t.holyagent/${OLD[key as keyof typeof OLD]}\t.holyagent/${NEW[key as keyof typeof NEW]}`,
        )
        .toSorted(),
    )
    expect(await files(stateDirectory)).toMatchObject({ [NEW.intent]: text.intent })

    // Nothing is left to migrate, so another access makes no commit.
    await Effect.runPromise(readState(stateDirectory))
    expect(Number(git(worktree, "rev-list", "--count", "HEAD"))).toBe(Number(before) + 1)
  })
})
