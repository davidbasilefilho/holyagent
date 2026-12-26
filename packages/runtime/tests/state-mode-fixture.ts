import { afterAll, afterEach, setDefaultTimeout } from "bun:test"
import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"

import type { StateMode } from "@holyagent/core/state/mode.ts"

import {
  cleanup,
  fakeGitHub,
  identify,
  preparedRepos,
  seed,
  sh,
  toon,
  vcs,
} from "./vcs-fixtures.ts"

/** The committer of the state mode tests. */
export const OWNER = { name: "Octo", email: "42+octo@users.noreply.github.com" }

/**
 * Runs a holyagent command line in a directory. These tests are about what a mode does and which
 * changes are refused, so they set it in the clone's git config (`--scope clone`); the user-wide
 * entry and the other layers are in state-settings.test.ts.
 */
export const holy = (dir: string, argv: ReadonlyArray<string>, stdin?: unknown) =>
  vcs(
    dir,
    argv[0] === "state" && argv[1] === "mode" && argv.length === 3
      ? [...argv, "--scope", "clone"]
      : argv,
    fakeGitHub().layer,
    stdin,
  )

/** Creates an Intent in the state of a directory and returns its id. */
export const createIntent = async (dir: string) =>
  String(toon(await holy(dir, ["intent", "create"], { objective: "Ship the parser" })).id)

const MODES = ["unset", "branch", "work", "local"] as const

/** One commit on `main`, with the state mode set through the CLI unless it stays unset. */
const seedInto = async (dir: string, mode: (typeof MODES)[number]) => {
  await sh(dir, ["git", "init", "-q", "-b", "main", "."])
  await identify(dir, OWNER)
  await seed(dir, { "a.txt": "a\n" })
  if (mode !== "unset") toon(await holy(dir, ["state", "mode", mode]))
}

const templates = MODES.map((mode) => ({
  mode,
  empty: preparedRepos(async (dir) => {
    await seedInto(dir, mode)
    return {}
  }),
  recorded: preparedRepos(async (dir) => {
    await seedInto(dir, mode)
    return { intent: await createIntent(dir) }
  }),
}))

const templateOf = (mode: StateMode | "unset") => {
  const found = templates.find((template) => template.mode === mode)
  if (found === undefined) throw new Error(`no template for the mode ${mode}`)
  return found
}

/** A seeded repository with the state mode set through the CLI, and no records. */
export const repoIn = async (mode: StateMode | "unset" = "unset") =>
  (await templateOf(mode).empty.create()).dir

/** {@link repoIn} with one Intent in its state. */
export const recordedIn = (mode: StateMode | "unset") => templateOf(mode).recorded.create()

/** The files a commit touched. */
export const filesOf = async (dir: string, rev: string) =>
  (await sh(dir, ["git", "show", "--name-only", "--format=", rev])).split("\n").filter(Boolean)

/** The names in the state folder of a work tree; none when it has no such folder. */
export const stateFolder = (dir: string) => readdir(join(dir, ".holyagent")).catch(() => [])

/** The text of the exclude file of a clone; empty when it has none. */
export const excludeFile = async (dir: string) =>
  readFile(join(dir, ".git", "info", "exclude"), "utf8").catch(() => "")

/**
 * Sets up a file of state mode tests: its time limit, and the removal of what its tests made. Call
 * it once, at the top level of the test file.
 */
export const useModeRepos = () => {
  // Tests that run git processes: process creation on Windows is slow enough on the CI runner to
  // pass Bun's 5 second default, and a slow test there is not a hung one. Linux and macOS keep the
  // default.
  if (process.platform === "win32") setDefaultTimeout(60_000)
  afterAll(() => setDefaultTimeout(30_000))
  afterEach(cleanup)
  for (const { empty, recorded } of templates) {
    afterAll(empty.dispose)
    afterAll(recorded.dispose)
  }
}
