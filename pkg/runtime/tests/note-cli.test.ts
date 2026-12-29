import { afterEach, beforeEach, expect, test } from "bun:test"
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { decode } from "@toon-format/toon"
import { Effect } from "effect"

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"

let base: string
beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), "holyagent-note-")))
  await mkdir(join(base, "one"))
  await mkdir(join(base, "two"))
})
afterEach(() => rm(base, { recursive: true, force: true, maxRetries: 5 }))

const holy = async (project: string, ...argv: Array<string>) => {
  const result = await Effect.runPromise(
    run(
      argv,
      {
        cwd: join(base, project),
        env: { HOME: base },
        stdin: Effect.fail(new StdinMissing({ reason: "none" })),
      },
      "agent",
    ),
  )
  expect(result.code, `${result.stdout}${result.stderr}`).toBe(0)
  return decode(result.stdout) as Record<string, unknown>
}

test("a note is shown with its Intent, reaches the other projects of the machine and goes when removed", async () => {
  const { id: intent } = await holy("one", "intent", "create", "--objective=Ship the parser")

  const added = await holy(
    "one",
    "note",
    "add",
    "keeps the builds until the release",
    "--path=../b",
  )

  const note = {
    id: added["id"],
    text: "keeps the builds until the release",
    path: join(base, "b"),
  }
  expect(await holy("one", "intent", "show")).toMatchObject({ notesOnThisMachine: [note] })
  expect(await holy("two", "note", "list")).toMatchObject({
    notes: [{ ...note, intent, project: join(base, "one") }],
  })
  await holy("two", "note", "remove", String(added["id"]))
  expect(await holy("one", "note", "list")).toEqual({ notes: [] })
})
