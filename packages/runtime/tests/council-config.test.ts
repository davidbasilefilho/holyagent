import { afterEach, describe, expect, test } from "bun:test"

import { loadConfig } from "@holyagent/core/config/load.ts"
import { Effect } from "effect"

import { cleanup, put, scratch } from "./vcs-fixtures.ts"

afterEach(cleanup)

/** A home and a project state folder holding the config texts given. */
const where = async (files: { user?: unknown; project?: unknown } = {}) => {
  const home = await scratch()
  const project = await scratch()
  await put(
    home,
    files.user === undefined ? {} : { ".holyagent/config.json": JSON.stringify(files.user) },
  )
  await put(
    project,
    files.project === undefined ? {} : { "config.json": JSON.stringify(files.project) },
  )
  return { env: { HOLYAGENT_HOME: home }, projectDirectories: [project] }
}

const council = async (files: { user?: unknown; project?: unknown }) =>
  (await Effect.runPromise(loadConfig(await where(files)))).council

describe("the council settings", () => {
  test("are off and name no member until the user says otherwise", async () => {
    expect(await council({})).toEqual({ enable: false, members: [] })
  })
})

describe("who decides the council", () => {
  test("a project that turns it on does not, with the user's answer unset", async () => {
    const config = await council({
      project: { council: { enable: true, members: [{ integration: "codex" }] } },
    })
    expect(config).toEqual({ enable: false, members: [] })
  })

  test("a project's members are ignored, with and without members of the user's", async () => {
    const project = { council: { members: [{ integration: "pi", roles: ["delegate"] }] } }
    expect((await council({ project })).members).toEqual([])
    expect(
      (
        await council({
          user: { council: { members: [{ integration: "codex" }] } },
          project,
        })
      ).members,
    ).toEqual([{ integration: "codex" }])
  })
})
