import { expect } from "bun:test"
import { appendFile, cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, join } from "node:path"

import { GitHubFailed } from "@holyagent/core/vcs/errors.ts"
import { gitLive } from "@holyagent/core/vcs/git.ts"
import { GitHub, type RestRequest } from "@holyagent/core/vcs/github.ts"
import { decode } from "@toon-format/toon"
import { $ } from "bun"
import { Effect, Layer } from "effect"

import { removeTemporary } from "../../integrations/pi/tests/temp-folder.ts"
import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"

/** Environment that keeps git off the machine's own configuration. */
export const GIT_ENV = {
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_TERMINAL_PROMPT: "0",
  // Sandboxes may inject url rewrites through the environment; tests talk to local repositories only.
  GIT_CONFIG_COUNT: "0",
  // Fixture repositories name github.com as their origin; a fetch of the state branch from it went
  // out through the sandbox proxy and took 1 to 57 seconds (cut off at 8), past the 5 second test
  // timeout. Only local paths, ssh (a script stands in for it) and plain http (a test serves it from
  // localhost) may be used, so a fetch over https fails at once, which the code under test treats
  // as a remote without the branch.
  GIT_ALLOW_PROTOCOL: "file:ssh:http",
} as const

/** Runs a command in a directory with the hermetic git environment and returns its text. */
export const sh = (cwd: string, command: ReadonlyArray<string>, env: Record<string, string> = {}) =>
  $`${command}`
    .cwd(cwd)
    .env({ ...process.env, ...GIT_ENV, ...env })
    .quiet()
    .text()

/** Scratch directories, removed by `cleanup`. */
const made: Array<string> = []

/** A new empty directory. */
export const scratch = async (prefix = "holyagent-vcs-") => {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  made.push(dir)
  return dir
}

/**
 * Removes every scratch directory. A folder can be busy while a git process that just ended still
 * holds a handle in it, so each goes through `removeTemporary`, which retries that.
 */
export const cleanup = async () => {
  await Promise.all(made.splice(0).map((dir) => removeTemporary(dir)))
}

/** Gives a repository its committer identity, with no git process. */
export const identify = (
  dir: string,
  { name, email }: { readonly name: string; readonly email: string },
) => appendFile(join(dir, ".git", "config"), `[user]\n\tname = ${name}\n\temail = ${email}\n`)

const initIn = async (dir: string, identity: { name: string; email: string }) => {
  await sh(dir, ["git", "init", "-q", "-b", "main", "."])
  await identify(dir, identity)
  return dir
}

/** A repository on `main` with a committer identity; returns its directory. */
export const initRepo = async (
  identity: { name: string; email: string } = { name: "Octo Cat", email: "octo@example.com" },
) => initIn(await scratch(), identity)

/** Writes files (path to content) below a directory. */
export const put = async (dir: string, files: Record<string, string>) => {
  for (const [path, content] of Object.entries(files)) {
    await mkdir(join(dir, path, ".."), { recursive: true })
    await writeFile(join(dir, path), content)
  }
}

/** Commits everything with a fixed message and returns the new HEAD. */
export const seed = async (dir: string, files: Record<string, string>) => {
  await put(dir, files)
  await sh(dir, ["git", "add", "-A"])
  await sh(dir, ["git", "commit", "-q", "-m", "seed"])
  return (await sh(dir, ["git", "rev-parse", "HEAD"])).trim()
}

/**
 * Points the linked worktrees that a copied repository keeps below its own `.git` (the state
 * worktree) at the copy: Git writes the absolute path of each side in the other. Only the name of
 * the folder differs between the two, so replacing it keeps the form Git gave the path.
 */
const repointWorktrees = async (dir: string, from: string) => {
  const admin = join(dir, ".git", "worktrees")
  const repoint = async (file: string) => {
    const text = (await readFile(file, "utf8")).replace(basename(from), basename(dir))
    await writeFile(file, text)
    return text.trim()
  }
  for (const name of await readdir(admin).catch(() => []))
    await repoint(await repoint(join(admin, name, "gitdir")))
}

/**
 * Hands out copies of a repository that `prepare` builds once, for tests that want the same start:
 * git runs for the first one only, and starting it is what a test pays for. `prepare` gets an empty
 * folder and returns what each test should know about it, such as the id of a record. Each test
 * receives independent copies of the worktree and Git metadata (including objects, refs, index and
 * a state worktree), never a linked checkout or hardlinks. A worktree outside the folder is not
 * copied. Dispose the template in the calling suite's afterAll.
 */
export const preparedRepos = <A>(prepare: (dir: string) => Promise<A>) => {
  let template: Promise<{ readonly root: string; readonly made: A }> | undefined
  let root: string | undefined
  const build = async () => {
    root = await mkdtemp(join(tmpdir(), "holyagent-vcs-template-"))
    const made = await prepare(root)
    // Fourteen files Git never reads, which every copy would write again.
    const hooks = join(root, ".git", "hooks")
    for (const name of await readdir(hooks))
      if (name.endsWith(".sample")) await rm(join(hooks, name))
    return { root, made }
  }
  return {
    create: async () => {
      const source = await (template ??= build())
      const dir = await scratch()
      await cp(source.root, dir, { recursive: true, preserveTimestamps: true })
      await repointWorktrees(dir, source.root)
      return { dir, ...source.made }
    },
    dispose: async () => {
      await template?.catch(() => undefined)
      if (root !== undefined) await removeTemporary(root)
      template = undefined
      root = undefined
    },
  }
}

/** {@link preparedRepos} of the inert starting repository: one commit of `files` on `main`. */
export const seededRepos = (
  identity: { name: string; email: string },
  files: Record<string, string>,
) => {
  const repos = preparedRepos(async (dir) => {
    await initIn(dir, identity)
    await seed(dir, files)
    return {}
  })
  return { create: async () => (await repos.create()).dir, dispose: repos.dispose }
}

/** What a recorded call to the fake GitHub looked like. */
export interface Recorded {
  /** `METHOD path`. */
  readonly route: string
  readonly body?: unknown
}

/** Builds a failure the way the live layer reports one. */
export const failure = (status: number, reason: string) =>
  new GitHubFailed({ what: "fake", status, reason })

/**
 * A GitHub that records every call. `rest` answers by route; an answer that is a GitHubFailed fails
 * the call, anything else is the body, and none is a 404. `view` is what `gh pr view` says of any
 * pull request.
 */
export const fakeGitHub = (
  options: { rest?: (request: RestRequest) => unknown; view?: unknown } = {},
) => {
  const calls: Array<Recorded> = []
  const layer = Layer.succeed(GitHub, {
    rest: (request) => {
      calls.push({ route: `${request.method} ${request.path}`, body: request.body })
      const answer = options.rest?.(request)
      return answer === undefined
        ? Effect.fail(failure(404, "Not Found"))
        : answer instanceof GitHubFailed
          ? Effect.fail(answer)
          : Effect.succeed(answer)
    },
    view: (repo, number) => {
      calls.push({ route: `view ${repo}#${number}`, body: undefined })
      return options.view === undefined
        ? Effect.fail(failure(404, "Not Found"))
        : Effect.succeed(options.view)
    },
  })
  return { layer, calls, routes: () => calls.map((call) => call.route) }
}

/** Runs one command line in `cwd` against the given GitHub layer, collecting what it printed. */
export const vcs = async (
  cwd: string,
  argv: ReadonlyArray<string>,
  github: Layer.Layer<GitHub>,
  stdin?: unknown,
  env: Record<string, string> = {},
) => {
  const written: Array<string> = []
  const result = await Effect.runPromise(
    run(argv, {
      cwd,
      env: { HOME: cwd, ...GIT_ENV, ...env },
      stdin:
        stdin === undefined
          ? Effect.fail(new StdinMissing({ reason: "no stdin in this test" }))
          : Effect.succeed(JSON.stringify(stdin)),
      vcs: Layer.merge(gitLive(cwd, { HOME: cwd, ...GIT_ENV, ...env }), github),
      emit: (text) => Effect.sync(() => void written.push(text)),
    }),
  )
  return { ...result, stdout: written.join("") + result.stdout }
}

/** Decodes the TOON a successful command printed. */
export const toon = (result: { stdout: string; stderr: string; code: number }) => {
  expect(result.stderr).toBe("")
  expect(result.code).toBe(0)
  return decode(result.stdout) as Record<string, unknown>
}
