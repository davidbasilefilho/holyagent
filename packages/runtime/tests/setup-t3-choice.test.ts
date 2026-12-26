import { afterEach, beforeEach, expect, test } from "bun:test"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"

import {
  checkChosenT3Settings,
  installT3Settings,
  offerT3Settings,
  T3_SETTING_GROUPS,
} from "@holyagent/core/setup/t3-settings.ts"
import { Effect } from "effect"

import { runCli } from "./run-cli.ts"
import { scratch } from "./setup-fixture.ts"

let directory: string
let env: Record<string, string>
let remove: () => Promise<void>

beforeEach(async () => {
  const made = await scratch("holyagent-t3-choice-")
  directory = made.directory
  remove = made.remove
  env = {
    HOME: join(directory, "home"),
    USERPROFILE: join(directory, "home"),
    T3CODE_HOME: join(directory, "t3"),
    ANDROID_HOME: join(directory, "sdk"),
  }
  await mkdir(join(directory, "home"), { recursive: true })
  await mkdir(join(directory, "t3"), { recursive: true })
})
afterEach(() => remove())

const file = () => Bun.file(join(directory, "t3", "userdata", "settings.json"))
const t3Code = (...args: Array<string>) =>
  runCli(["setup", "t3-code", ...args], { cwd: directory, env })
const offer = () => Effect.runPromise(offerT3Settings(env))
const doctor = () => Effect.runPromise(checkChosenT3Settings(env))

test("without an answer it lists every group and writes nothing", async () => {
  const { code, stdout } = await t3Code()
  expect(code).toBe(0)
  for (const group of Object.keys(T3_SETTING_GROUPS)) expect(stdout).toContain(`${group}: `)
  expect(await file().exists()).toBe(false)
  expect((await offer()).join("\n")).toContain("holyagent setup t3-code")
})

test("writes the chosen groups alone, and nothing of Pi", async () => {
  const { code, stdout } = await t3Code("--settings", "worktrees,branches")
  expect(code).toBe(0)
  expect(stdout).toStartWith("+ t3 settings")
  const written = await file().json()
  expect(Object.keys(written).toSorted()).toEqual([
    "branchNameInstructions",
    "branchNamingMode",
    "defaultThreadEnvMode",
  ])
  expect(await offer()).toEqual([])
  expect((await doctor())[0]).toStartWith("ok ")
})

test("the settings that delete worktrees and logs come only by name", async () => {
  const others = Object.keys(T3_SETTING_GROUPS).filter((group) => group !== "cleanup")
  await t3Code("--settings", others.join(","))
  expect(await file().json()).not.toHaveProperty("storageCleanup")
  expect(T3_SETTING_GROUPS.cleanup).toContain("Deletes")
  await t3Code("--settings", "cleanup")
  expect((await file().json()).storageCleanup.worktreeOnMerge).toBe(true)
})

test("keeps a value the user has, and undoes only what it wrote", async () => {
  await Bun.write(file(), JSON.stringify({ defaultThreadEnvMode: "local", mine: 1 }))
  expect((await t3Code("--settings", "worktrees,threads")).stdout).toContain("yours wins")
  expect((await t3Code("--undo", "--dry-run")).stdout).toContain("would remove")
  expect((await file().json()).defaultAutoPull).toBe(true)
  expect((await t3Code("--undo")).code).toBe(0)
  expect(await file().json()).toEqual({ defaultThreadEnvMode: "local", mine: 1 })
  expect(await doctor()).toEqual([])
})

test("doctor names a chosen setting that is gone from the file", async () => {
  await t3Code("--settings", "threads,worktrees")
  const { defaultAutoPull: _, ...rest } = await file().json()
  await Bun.write(file(), JSON.stringify(rest))
  const [line] = await doctor()
  expect(line).toStartWith("~ ")
  expect(line).toContain("defaultAutoPull")
  expect(line).not.toContain("defaultThreadEnvMode")
})

test("undo leaves the settings Pi needs", async () => {
  await Effect.runPromise(installT3Settings(env, directory, { dryRun: false }))
  await t3Code("--undo")
  expect(Object.keys(await file().json())).toEqual(["providerInstances", "defaultModelSelection"])
})

test("refuses a group it does not have, and says so where T3 Code is not installed", async () => {
  const bad = await t3Code("--settings", "worktrees,everything")
  expect(bad.code).toBe(2)
  expect(bad.stderr).toContain("everything")
  env["T3CODE_HOME"] = join(directory, "none")
  expect((await t3Code("--settings", "worktrees")).stdout).toContain("not initialized")
  expect(await offer()).toEqual([])
  expect(await doctor()).toEqual([])
})
