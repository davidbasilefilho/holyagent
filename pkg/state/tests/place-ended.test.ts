import { expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { chmod, rm } from "node:fs/promises"
import { join } from "node:path"

import { spawnProcess } from "../../core/src/platform/process.ts"
import {
  act,
  addEnvironment,
  environment,
  git,
  type Input,
  makeWorld,
  RECORD,
  seen,
  set,
  type Side,
  TREE,
  trial,
  useWorld,
  world,
  write,
} from "./world.ts"

// Syncs that meet, or that end on the way, leave a state both versions go on from.

useWorld()

/** Starts a change as a program of its own, which can be ended on the way. */
const start = (side: Side, folder: string, name: string, input: Input = {}) =>
  spawnProcess({
    cmd: [
      ...(side === "Blood"
        ? [trial, "place"]
        : [process.execPath, join(import.meta.dir, "place.ts")]),
      name,
      JSON.stringify(input),
    ],
    cwd: join(world, folder),
    env: { ...environment(), PWD: join(world, folder) },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  })

const heads = async (folder: string) =>
  (await git(folder, "rev-parse", "refs/heads/holyagent/state")).text().trim()

/** Syncs until it is done: a git that a dead sync started may still be at work. */
const settle = async (side: Side, folder: string) => {
  let answer = ""
  for (let tries = 0; tries < 60 && !answer.startsWith("done"); tries++) {
    if (tries > 0) await Bun.sleep(50)
    answer = await act(side, folder, "sync")
  }
  expect(answer).toStartWith("done ")
}

const names = async (folder: string) =>
  (
    await git(
      folder,
      "ls-tree",
      "-r",
      "--name-only",
      "refs/heads/holyagent/state",
      ".holyagent/intents",
    )
  ).text()

test("two machines that sync in any order lose no record and rewrite nothing on the remote", async () => {
  let seed = 7
  const next = (count: number) => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648
    return Math.floor(seed / 65_536) % count
  }
  await makeWorld()
  await act("JavaScript", "a", ...set("branch", "user"))
  await act("Blood", "a", "make")
  await write(`a/${TREE}/.holyagent/${RECORD}`, "{}\n")
  await settle("Blood", "a")
  await settle("JavaScript", "b")
  const written = [RECORD]
  let before = await heads("origin.git")
  for (let round = 0; round < 40; round++) {
    const machine = next(2) === 0 ? "a" : "b"
    const side = machine === "a" ? "Blood" : "JavaScript"
    const path = `intents/r-${round}/intent.json`
    await write(`${machine}/${TREE}/.holyagent/${path}`, `{"at":${round}}\n`)
    written.push(path)
    if (next(3) > 0) {
      // Now and then both at once: the later push is refused then, and moves nothing.
      const both = next(3) === 0
      const other = both
        ? act(side === "Blood" ? "JavaScript" : "Blood", machine === "a" ? "b" : "a", "sync")
        : undefined
      expect(await act(side, machine, "sync")).toMatch(
        /^(done |refused The state branch was not synced: origin rejected)/,
      )
      await other
    }
    const now = await heads("origin.git")
    await git("origin.git", "merge-base", "--is-ancestor", before, now)
    before = now
  }
  for (const [side, folder] of [
    ["Blood", "a"],
    ["JavaScript", "b"],
    ["Blood", "a"],
  ] as const)
    await settle(side, folder)
  const wanted = written
    .map((path) => `.holyagent/${path}\n`)
    .toSorted()
    .join("")
  for (const folder of ["a", "b", "origin.git"])
    expect(
      (await names(folder))
        .split(/(?<=\n)/)
        .toSorted()
        .join(""),
    ).toBe(wanted)
}, 180_000)

test.each([
  ["Blood", 45, 1, 5],
  ["JavaScript", 14, 150, 45],
] as const)(
  "a %s sync ended at any point leaves a state both versions go on from",
  async (side, rounds, first, apart) => {
    await makeWorld()
    await act("JavaScript", "a", ...set("branch", "user"))
    await act("JavaScript", "a", "make")
    await write(`a/${TREE}/.holyagent/${RECORD}`, "{}\n")
    await settle("JavaScript", "a")
    let before = await heads("origin.git")
    const written = [`.holyagent/${RECORD}`]
    for (let round = 0; round < rounds; round++) {
      // Every third time the clone is new, so the sync makes the work tree as well.
      if (round % 3 === 0) {
        await rm(join(world, "b"), { recursive: true, force: true })
        await git(".", "clone", "-q", join(world, "origin.git"), "b")
      }
      const clone = existsSync(join(world, "b", TREE, ".holyagent"))
      for (const folder of clone ? ["a", "b"] : ["a"]) {
        const path = `.holyagent/intents/${folder}-${round}/intent.json`
        await write(`${folder}/${TREE}/${path}`, "{}\n")
        written.push(path)
      }
      await settle("Blood", "a")
      const job = start(side, "b", "sync")
      await Bun.sleep(first + (round % 15) * apart)
      job.kill("SIGKILL")
      await job.exited
      await settle(round % 2 === 0 ? "JavaScript" : "Blood", "b")
      await settle(round % 2 === 0 ? "Blood" : "JavaScript", "a")
      const now = await heads("origin.git")
      await git("origin.git", "merge-base", "--is-ancestor", before, now)
      before = now
      for (const folder of ["a", "b", "origin.git"])
        expect((await names(folder)).trim().split("\n")).toEqual(written.toSorted())
    }
  },
  240_000,
)

test("a move that JavaScript did not finish is left to it", async () => {
  for (const mark of [`${TREE}.migration-sweep`, ".git/holyagent/migration/journal.json"]) {
    await makeWorld()
    await act("JavaScript", "a", ...set("local"))
    await write(`a/.holyagent/${RECORD}`, "{}\n")
    await git("a", "config", "holyagent.stateMode", "branch")
    await write(`a/${mark}`, "")
    const before = await seen()
    for (const name of ["sync", "make", "make.kept"])
      expect(await act("Blood", "a", name)).toStartWith("hand-over ")
    expect(await act("Blood", "a", ...set("work"))).toStartWith("hand-over ")
    expect(await seen()).toEqual(before)
  }
}, 60_000)

test("a remote that does not answer is given up on", async () => {
  await makeWorld()
  await write("home/hang", "#!/bin/sh\nsleep 60\n")
  await chmod(join(world, "home/hang"), 0o755)
  await act("Blood", "a", ...set("branch"))
  await git("a", "remote", "set-url", "origin", "ssh://nowhere.invalid/x")
  addEnvironment({ GIT_SSH_COMMAND: join(world, "home/hang") })
  const from = performance.now()
  expect(await act("Blood", "a", "make")).toStartWith("done ")
  expect(performance.now() - from).toBeLessThan(20_000)
}, 60_000)
