import { afterEach, describe, expect, test } from "bun:test"

import { readSettings } from "@holyagent/core/vcs/settings.ts"
import { Effect } from "effect"

import { cleanup, put, scratch } from "./vcs-fixtures.ts"

afterEach(cleanup)

const read = async (directories: ReadonlyArray<string>, home?: string) =>
  Effect.runPromise(readSettings(directories, { HOLYAGENT_HOME: home ?? (await scratch()) }))

describe("readSettings", () => {
  test("the config file of the first folder that has one is used", async () => {
    const [first, second, third] = [await scratch(), await scratch(), await scratch()] as [
      string,
      string,
      string,
    ]
    await put(second, { "config.json": JSON.stringify({ vcs: { allowWords: ["a"] } }) })
    await put(third, { "config.json": JSON.stringify({ vcs: { allowWords: ["b"] } }) })
    expect((await read([first, second, third])).allowWords).toEqual(["a"])
  })

  test("the user's vcs settings apply under the project's, and a project list replaces theirs", async () => {
    const home = await scratch()
    const dir = await scratch()
    await put(home, {
      ".holyagent/config.json": JSON.stringify({ vcs: { allowWords: ["from the user file"] } }),
    })
    expect((await read([dir], home)).allowWords).toEqual(["from the user file"])
    await put(dir, { "config.json": JSON.stringify({ vcs: { allowWords: ["from the project"] } }) })
    expect((await read([dir], home)).allowWords).toEqual(["from the project"])
  })
})
