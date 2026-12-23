import { afterAll, afterEach, setDefaultTimeout } from "bun:test"
import { appendFile } from "node:fs/promises"
import { join } from "node:path"

import { fromGitPath } from "@holyagent/core/domain/paths.ts"

import { PROCESS_TIMEOUT_MS } from "./fixtures.ts"
import {
  cleanup,
  fakeGitHub,
  identify,
  initRepo as initPlainRepo,
  preparedRepos,
  scratch,
  seed,
  sh,
  toon,
  vcs,
} from "./vcs-fixtures.ts"

/**
 * Removing the scratch directories of the large-tree test (3000 files in the work tree and again in
 * the state worktree) took longer than Bun's 5 second hook default on the Windows runner. Bun reads
 * a hook's default when the hook is registered, so the hook below is registered after the default
 * is raised and also carries its own limit; this one fires first and names what was too slow.
 */
const removeScratch = () => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const tooSlow = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new Error(`removing the scratch directories took longer than ${PROCESS_TIMEOUT_MS} ms`),
        ),
      PROCESS_TIMEOUT_MS,
    )
  })
  return Promise.race([cleanup(), tooSlow]).finally(() => clearTimeout(timer))
}

/** The committer of the state branch tests. */
export const OWNER = { name: "Octo", email: "42+octo@users.noreply.github.com" }
/** The default name of the state branch. */
export const STATE = "holyagent/state"

/** Opts a repository in to the state branch, which a clone with no mode set never makes. */
const optIn = (dir: string) =>
  appendFile(join(dir, ".git", "config"), "[holyagent]\n\tstateMode = branch\n")

/** A repository that opted in to the state branch and has no commit. */
export const initRepo = async (identity = OWNER) => {
  const dir = await initPlainRepo(identity)
  await optIn(dir)
  return dir
}

/** Runs a holyagent command line in a directory; the GitHub is a fake that answers pull requests. */
export const holy = (dir: string, argv: ReadonlyArray<string>, stdin?: unknown) =>
  vcs(
    dir,
    argv,
    fakeGitHub({
      rest: (request) =>
        request.method === "POST" || request.method === "PATCH"
          ? {
              number: 7,
              html_url: "https://github.com/octo/project/pull/7",
              head: { ref: "feature" },
            }
          : undefined,
    }).layer,
    stdin,
  )

/** Creates an Intent in the state of a directory and returns its id. */
export const createIntent = async (dir: string, objective: string) =>
  String(toon(await holy(dir, ["intent", "create"], { objective })).id)

/** An id as it appears in a state file name: without the kind prefix (see docs/guide/state.md). */
export const bare = (id: string) => id.replace(/^(?:intent|assignment|branch|pull)-/, "")

/** The draft of a writer's Assignment that owns `path`. */
export const draftOf = (objective: string, path: string) => ({
  roleTask: "Worker.implementation",
  objective,
  criteria: [{ text: "works", blocking: true, dimension: "behavior" }],
  evidence: ["tests"],
  ownershipPaths: [path],
})

/** Creates a writer's Assignment that owns `path` and returns its id. */
export const planAssignment = async (dir: string, objective: string, path: string) =>
  String(toon(await holy(dir, ["assignment", "create"], draftOf(objective, path))).id)

/** Where a branch (the state branch by default) is checked out, from any worktree of the clone. */
export const stateTree = async (dir: string, branch = STATE) => {
  const blocks = (await sh(dir, ["git", "worktree", "list", "--porcelain"])).split("\n\n")
  const block = blocks.find((text) => text.includes(`\nbranch refs/heads/${branch}`))
  const path = block?.split("\n")[0]?.replace("worktree ", "")
  if (path === undefined) throw new Error(`no worktree has ${branch} checked out`)
  // Git prints `C:/repo/...` on Windows; the commands name the same folder with backslashes.
  return fromGitPath(path)
}

/** The lines of a command's output, without the empty ones. */
export const lines = (text: string) => text.split("\n").filter((line) => line !== "")

/** The files each commit of `range` touched, newest first. */
export const touched = async (dir: string, range: string) =>
  lines(await sh(dir, ["git", "log", "--name-only", "--format=%x00", range]))
    .join("\n")
    .split("\0")
    .map((block) => lines(block))
    .filter((files) => files.length > 0)

/** Makes an empty folder a repository that opted in, with one commit of `files` on `main`. */
export const seedInto = async (
  dir: string,
  files: Readonly<Record<string, string>> = { "a.txt": "a\n" },
) => {
  await sh(dir, ["git", "init", "-q", "-b", "main", "."])
  await identify(dir, OWNER)
  await optIn(dir)
  await seed(dir, files)
}

/** A repository with one commit that opted in to the state branch and has no state yet. */
export const seeded = preparedRepos(async (dir) => {
  await seedInto(dir)
  return {}
})

/**
 * {@link seeded} with its state worktree and one open Intent, "Ship the parser". The choice of an
 * Intent is kept by the path of the work tree, so a copy has made none and resolves the only open
 * one: a test about the choice creates its own.
 */
export const stated = preparedRepos(async (dir) => {
  await seedInto(dir)
  return { intent: await createIntent(dir, "Ship the parser") }
})

/** {@link stated} with a Ready Assignment that owns `src/parser.ts`. */
export const planned = preparedRepos(async (dir) => {
  await seedInto(dir)
  const intent = await createIntent(dir, "Ship the parser")
  return { intent, assignment: await planAssignment(dir, "Build the parser", "src/parser.ts") }
})

/** Adds a linked worktree on a new branch and returns its folder. */
export const linkedTree = async (dir: string, branch = "feature") => {
  const tree = join(await scratch("holyagent-worktree-"), branch)
  await sh(dir, ["git", "worktree", "add", "-q", "-b", branch, tree])
  return tree
}

/**
 * A bare repository that holds `main` and the state branch of a {@link stated} clone, whose Intent
 * is `intent`.
 */
export const published = async () => {
  const { dir, intent } = await stated.create()
  const remote = await scratch("holyagent-origin-")
  await sh(remote, ["git", "clone", "-q", "--bare", dir, "."])
  return { remote, intent, first: dir }
}

/** A clone of `remote` that opted in to the state branch. */
export const cloneOf = async (remote: string) => {
  const dir = await scratch("holyagent-clone-")
  await sh(dir, ["git", "clone", "-q", remote, "."])
  await identify(dir, OWNER)
  await optIn(dir)
  return dir
}

/**
 * Sets up a file of state branch tests: its time limits, and the removal of what its tests made.
 * Call it once, at the top level of the test file.
 */
export const useStateRepos = () => {
  // Every test runs a dozen or more git processes in branch mode, and process creation is slow enough
  // on the CI runners (2 to 5 seconds a test on Windows, close to 5 on macOS) to pass Bun's 5 second
  // default; a slow test there is not a hung one.
  setDefaultTimeout(process.platform === "win32" ? 60_000 : 30_000)
  afterAll(() => setDefaultTimeout(30_000))
  afterEach(removeScratch, PROCESS_TIMEOUT_MS + 5_000)
  for (const { dispose } of [seeded, stated, planned]) afterAll(dispose)
}
