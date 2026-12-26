import { expect, test } from "bun:test"

import { Effect } from "effect"

import { forgetSettings, remembered, withAnswers } from "../src/state/answers.ts"

const repository = { top: "/work", common: "/work/.git" }
const settings = {
  mode: "branch",
  modeSource: "clone",
  branch: undefined,
  branchSource: "unset",
} as const

const counted = <A>(answer: A) => {
  const asked = { times: 0 }
  return { asked, ask: Effect.sync(() => ((asked.times += 1), answer)) }
}

test("a command asks git once where its state is, and the next command asks again", async () => {
  const { asked, ask } = counted(repository)
  const find = remembered((kept) => kept.repositories, "/work/src", ask)
  const command = withAnswers(Effect.all([find, find]))
  expect(await Effect.runPromise(command)).toEqual([repository, repository])
  expect(asked.times).toBe(1)
  await Effect.runPromise(command)
  expect(asked.times).toBe(2)
})

test("nothing is kept outside a command, or when there was nothing to find", async () => {
  const outside = counted(repository)
  const find = remembered((kept) => kept.repositories, "/work", outside.ask)
  await Effect.runPromise(Effect.all([find, find]))
  expect(outside.asked.times).toBe(2)
  const nowhere = counted(undefined)
  const search = remembered((kept) => kept.repositories, "/tmp", nowhere.ask)
  await Effect.runPromise(withAnswers(Effect.all([search, search])))
  expect(nowhere.asked.times).toBe(2)
})

test("the settings are asked for again after a command changes one", async () => {
  const { asked, ask } = counted(settings)
  const read = remembered((kept) => kept.settings, "/work", ask)
  await Effect.runPromise(withAnswers(Effect.all([read, forgetSettings, read])))
  expect(asked.times).toBe(2)
})
