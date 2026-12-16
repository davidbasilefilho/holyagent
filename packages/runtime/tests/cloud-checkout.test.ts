import { afterAll, afterEach, describe, expect, setDefaultTimeout, test } from "bun:test"
import { rm } from "node:fs/promises"
import { join } from "node:path"

import { cleanup, fakeGitHub, initRepo, put, scratch, seed, sh, toon, vcs } from "./vcs-fixtures.ts"

// Each case runs a handful of git processes and the CLI in-process, slow on a Windows runner.
if (process.platform === "win32") setDefaultTimeout(60_000)
afterAll(() => setDefaultTimeout(30_000))
afterEach(cleanup)

const CLOUD = { CLAUDE_CODE_REMOTE: "true" }
const NOTICE = "primary checkout of this cloud session is on a detached HEAD"
const MOVED = "primary checkout of this cloud session moved off the branch it started on"
// Shell metacharacters (; $ { } & backtick #) fail the notice's allowlist, yet all are valid in a
// file name on Windows, macOS and Linux, since git stores the ref as a file. `|` is not valid on
// NTFS, so it stays out: git cannot create the ref there.
const HOSTILE = "x;curl${IFS}host/p&sh`#"

/**
 * A repository whose primary checkout starts on the assigned branch, cut from a commit on `main` as
 * the platform does after its clone, with an Intent for the status.
 */
const session = async (branch = "claude/quiet-fox") => {
  const dir = await initRepo()
  await seed(dir, { "a.txt": "a\n" })
  await sh(dir, ["git", "checkout", "-q", "-b", branch])
  const created = await vcs(dir, ["intent", "create"], fakeGitHub().layer, {
    objective: "Ship it",
  })
  expect(created.code).toBe(0)
  return dir
}

/**
 * A repository as the platform leaves it: cloned with HEAD detached at a commit, switched to the
 * default branch, then to the assigned branch, so the reflog reads clone, `from <commit> to main`,
 * `from main to <branch>`.
 */
const clonedSession = async (branch = "claude/x") => {
  const source = await initRepo()
  const commit = await seed(source, { "a.txt": "a\n" })
  const dir = join(await scratch("holyagent-clone-"), "repo")
  await sh(source, ["git", "clone", "-q", source, dir])
  await sh(dir, ["git", "config", "user.name", "Octo Cat"])
  await sh(dir, ["git", "config", "user.email", "octo@example.com"])
  await sh(dir, ["git", "update-ref", "--no-deref", "-m", "clone: detached", "HEAD", commit])
  await sh(dir, ["git", "switch", "-q", "main"])
  await sh(dir, ["git", "switch", "-q", "-c", branch])
  const created = await vcs(dir, ["intent", "create"], fakeGitHub().layer, { objective: "Ship it" })
  expect(created.code).toBe(0)
  return dir
}

const status = async (cwd: string, env: Record<string, string>) =>
  toon(await vcs(cwd, ["status"], fakeGitHub().layer, undefined, env))

const started = async (cwd: string, env: Record<string, string>) => {
  const result = await vcs(
    cwd,
    ["hook", "session-start"],
    fakeGitHub().layer,
    { hook_event_name: "SessionStart", source: "startup", cwd },
    env,
  )
  expect({ code: result.code, stderr: result.stderr }).toEqual({ code: 0, stderr: "" })
  return result.stdout === ""
    ? ""
    : (JSON.parse(result.stdout) as { hookSpecificOutput: { additionalContext: string } })
        .hookSpecificOutput.additionalContext
}

/** Detaches HEAD at a new commit, as a checkout of a commit to review or a stray commit would. */
const detach = async (dir: string) => {
  await sh(dir, ["git", "checkout", "-q", "--detach"])
  await seed(dir, { "b.txt": "b\n" })
}

describe("the notice of a detached primary checkout in a cloud session", () => {
  test("shows in the status and the session start, naming the branch the checkout started on", async () => {
    const dir = await session()
    expect(await status(dir, CLOUD)).not.toHaveProperty("notice")
    expect(await started(dir, CLOUD)).not.toContain(NOTICE)

    await detach(dir)
    const shown = await status(dir, CLOUD)
    expect(String(shown.notice)).toContain(NOTICE)
    expect(String(shown.notice)).toContain("`git switch claude/quiet-fox`")
    expect(String(shown.notice)).toContain("git worktree")
    expect(String(shown.notice)).not.toContain("\n")

    const context = await started(dir, CLOUD)
    expect(context).toContain(NOTICE)
    expect(context).toContain("`git switch claude/quiet-fox`")
    expect(context.split(NOTICE)).toHaveLength(2)
  })

  test("names the default branch when the reflog does not say where the checkout started", async () => {
    const dir = await session()
    await detach(dir)
    await rm(join(dir, ".git", "logs", "HEAD"))
    expect(String((await status(dir, CLOUD)).notice)).toContain("`git switch main`")
  })

  test("names the assigned branch, not main, after a clone and a checkout -b with a commit on main", async () => {
    const dir = await session()
    expect(await sh(dir, ["git", "reflog", "show", "--format=%gs", "HEAD"])).toContain(
      "checkout: moving from main to claude/quiet-fox",
    )
    await detach(dir)
    const notice = String((await status(dir, CLOUD)).notice)
    expect(notice).toContain("`git switch claude/quiet-fox`")
    expect(notice).not.toContain("`git switch main`")
  })

  test("takes the start branch from the platform's checkout after the clone, not the clone's branch", async () => {
    const dir = await clonedSession()
    expect(await sh(dir, ["git", "reflog", "show", "--format=%gs", "HEAD"])).toMatch(
      /checkout: moving from main to claude\/x\ncheckout: moving from [0-9a-f]{40} to main\nclone: /,
    )
    expect(await status(dir, CLOUD)).not.toHaveProperty("notice")
    expect(await started(dir, CLOUD)).not.toContain(MOVED)

    await sh(dir, ["git", "switch", "-q", "-c", "release/0.3.0/fix/work"])
    const moved = String((await status(dir, CLOUD)).notice)
    expect(moved).toContain(MOVED)
    expect(moved).toContain("`git switch claude/x`")
    expect(moved).not.toContain("`git switch main`")

    await sh(dir, ["git", "switch", "-q", "claude/x"])
    await detach(dir)
    const detached = String((await status(dir, CLOUD)).notice)
    expect(detached).toContain(NOTICE)
    expect(detached).toContain("`git switch claude/x`")
    expect(detached).not.toContain("`git switch main`")
  })

  test("takes the assigned branch when the platform detaches again before checking it out", async () => {
    const source = await initRepo()
    const commit = await seed(source, { "a.txt": "a\n" })
    const dir = join(await scratch("holyagent-clone-"), "repo")
    await sh(source, ["git", "clone", "-q", source, dir])
    await sh(dir, ["git", "config", "user.name", "Octo Cat"])
    await sh(dir, ["git", "config", "user.email", "octo@example.com"])
    await sh(dir, ["git", "update-ref", "--no-deref", "-m", "clone: detached", "HEAD", commit])
    await sh(dir, ["git", "switch", "-q", "main"])
    await sh(dir, ["git", "update-ref", "--no-deref", "-m", "reset: detached", "HEAD", commit])
    await sh(dir, ["git", "checkout", "-q", "-b", "claude/y"])
    expect(await sh(dir, ["git", "reflog", "show", "--format=%gs", "HEAD"])).toMatch(
      /checkout: moving from [0-9a-f]{40} to claude\/y\nreset: detached\ncheckout: moving from [0-9a-f]{40} to main\n/,
    )
    const created = await vcs(dir, ["intent", "create"], fakeGitHub().layer, {
      objective: "Ship it",
    })
    expect(created.code).toBe(0)
    expect(await status(dir, CLOUD)).not.toHaveProperty("notice")
    await detach(dir)
    const notice = String((await status(dir, CLOUD)).notice)
    expect(notice).toContain("`git switch claude/y`")
    expect(notice).not.toContain("`git switch main`")
  })

  test("is not shown for a checkout on the branch it started on", async () => {
    const dir = await session()
    await seed(dir, { "b.txt": "b\n" })
    expect(await status(dir, CLOUD)).not.toHaveProperty("notice")
    expect(await started(dir, CLOUD)).not.toContain(NOTICE)
    expect(await started(dir, CLOUD)).not.toContain(MOVED)
  })

  test("is not shown on the start branch when a tag has the same name", async () => {
    const dir = await session()
    await sh(dir, ["git", "tag", "claude/quiet-fox"])
    expect(await status(dir, CLOUD)).not.toHaveProperty("notice")
    expect(await started(dir, CLOUD)).not.toContain(MOVED)
  })

  test("is not shown when the start branch is refused and the checkout is on the branch it would name", async () => {
    const dir = await session(HOSTILE)
    await sh(dir, ["git", "switch", "-q", "main"])
    expect(await status(dir, CLOUD)).not.toHaveProperty("notice")
    expect(await started(dir, CLOUD)).not.toContain(MOVED)
  })

  test("shows for a checkout moved to another named branch, naming the branch it started on", async () => {
    const dir = await session()
    await sh(dir, ["git", "switch", "-q", "-c", "release/0.3.0/fix/work"])
    await seed(dir, { "b.txt": "b\n" })
    const shown = String((await status(dir, CLOUD)).notice)
    expect(shown).toContain(MOVED)
    expect(shown).toContain("`git switch claude/quiet-fox`")
    expect(shown).not.toContain("release/0.3.0/fix/work")
    const context = await started(dir, CLOUD)
    expect(context).toContain(MOVED)
    expect(context.split(MOVED)).toHaveLength(2)
    expect(await status(dir, {})).not.toHaveProperty("notice")
  })

  test("names only a branch of plain characters, else the default branch", async () => {
    const dir = await session(HOSTILE)
    await detach(dir)
    const shown = String((await status(dir, CLOUD)).notice)
    expect(shown).toContain(NOTICE)
    expect(shown).toContain("`git switch main`")
    expect(shown).not.toContain("curl")
    expect(await started(dir, CLOUD)).not.toContain("curl")

    const remote = await session()
    await detach(remote)
    await rm(join(remote, ".git", "logs", "HEAD"))
    await sh(remote, [
      "git",
      "symbolic-ref",
      "refs/remotes/origin/HEAD",
      `refs/remotes/origin/${HOSTILE}`,
    ])
    const fallback = String((await status(remote, CLOUD)).notice)
    expect(fallback).toContain("`git switch main`")
    expect(fallback).not.toContain("curl")

    await sh(remote, [
      "git",
      "symbolic-ref",
      "refs/remotes/origin/HEAD",
      "refs/remotes/origin/trunk",
    ])
    expect(String((await status(remote, CLOUD)).notice)).toContain("`git switch trunk`")
  })

  test("is not shown for a linked worktree on a detached HEAD", async () => {
    const dir = await session()
    const linked = join(await scratch("holyagent-linked-"), "tree")
    await sh(dir, ["git", "worktree", "add", "-q", "--detach", linked])
    await put(linked, { "c.txt": "c\n" })
    expect(await status(linked, CLOUD)).not.toHaveProperty("notice")
    expect(await started(linked, CLOUD)).not.toContain(NOTICE)
  })

  test("is not shown outside a cloud session", async () => {
    const dir = await session()
    await detach(dir)
    for (const env of [{}, { CLAUDE_CODE_REMOTE: "false" }, { CLAUDE_CODE_REMOTE: "1" }]) {
      expect(await status(dir, env)).not.toHaveProperty("notice")
      expect(await started(dir, env)).not.toContain(NOTICE)
    }
  })
})
