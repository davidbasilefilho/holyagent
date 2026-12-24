import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, rm, writeFile } from "node:fs/promises"
import { delimiter, dirname, join } from "node:path"

import { PLUGIN_VERSION_FILE } from "@holyagent/core/setup/plugin-copy.ts"
import { $ } from "bun"
import { Effect } from "effect"

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { scratch } from "./setup-fixture.ts"

// A channel is a branch of a Git repository, so these tests use real ones on the disk: the
// repository people install from, and the clone Claude Code keeps of it.

let home: string
let remove: () => Promise<void>
beforeEach(async () => {
  const made = await scratch("holyagent-plugin-channel-")
  home = made.directory
  remove = made.remove
  await mkdir(origin(), { recursive: true })
  await git(origin(), "init", "-q", "-b", "main")
})
afterEach(() => remove())

const origin = () => join(home, "origin")
const plugins = () => join(home, "claude", "plugins")
const clone = () => join(plugins(), "marketplaces", "holyagent")

const environment = (extra: Record<string, string> = {}) => ({
  HOME: home,
  USERPROFILE: home,
  CLAUDE_CONFIG_DIR: join(home, "claude"),
  PATH: [dirname(process.execPath), process.env.PATH ?? ""].join(delimiter),
  GIT_CONFIG_GLOBAL: join(home, "no-gitconfig"),
  GIT_CONFIG_NOSYSTEM: "1",
  HOLYAGENT_TELEMETRY: "off",
  ...extra,
})

const git = async (cwd: string, ...args: ReadonlyArray<string>) =>
  (
    await $`git -c user.name=Test -c user.email=test@example.com ${args}`
      .cwd(cwd)
      .env(environment())
      .quiet()
  )
    .text()
    .trim()

/** A push to the channel: one more commit on the branch that is checked out. */
const push = async () => {
  await git(origin(), "commit", "-q", "--allow-empty", "-m", "change")
  return git(origin(), "rev-parse", "HEAD")
}

/** What `claude plugin marketplace update` does: the clone goes to where the channel is. */
const refresh = async (ref?: string) => {
  await rm(clone(), { recursive: true, force: true })
  await mkdir(dirname(clone()), { recursive: true })
  await git(home, "clone", "-q", ...(ref === undefined ? [] : ["--branch", ref]), origin(), clone())
}

/** The plugin installed at `commit`, as Claude Code records it, in a cache folder named for it. */
const install = async (commit: string, ref?: string) => {
  const root = join(plugins(), "cache", "holyagent", "holyagent", commit.slice(0, 12))
  await mkdir(join(root, "scripts"), { recursive: true })
  await writeFile(join(root, PLUGIN_VERSION_FILE), "0.5.1\n")
  await writeFile(
    join(plugins(), "installed_plugins.json"),
    JSON.stringify({
      version: 2,
      plugins: {
        "holyagent@holyagent": [{ scope: "user", installPath: root, gitCommitSha: commit }],
      },
    }),
  )
  await writeFile(
    join(plugins(), "known_marketplaces.json"),
    JSON.stringify({
      // One hosted on claude.ai has no clone, and must not hide the other.
      "claudeai-library": { source: { source: "claudeai" }, marketplaceId: "m" },
      holyagent: {
        source: {
          source: "github",
          repo: "davidbasilefilho/holyagent",
          ...(ref === undefined ? {} : { ref }),
        },
        installLocation: clone(),
      },
    }),
  )
  return root
}

const command = (
  argv: ReadonlyArray<string>,
  root: string,
  input?: string,
  extra: Record<string, string> = {},
) =>
  Effect.runPromise(
    run(argv, {
      cwd: home,
      env: environment({ CLAUDE_PLUGIN_ROOT: root, ...extra }),
      stdin:
        input === undefined
          ? Effect.fail(new StdinMissing({ reason: "no stdin in this test" }))
          : Effect.succeed(input),
    }),
  )

/** The doctor's line about the channel, or undefined when it has none. */
const doctor = async (root: string, extra: Record<string, string> = {}) =>
  (await command(["doctor"], root, undefined, extra)).stdout
    .split("\n")
    .find((line) => line.includes("plugin update:"))

const UPDATE =
  "run `claude plugin marketplace update holyagent`, then `claude plugin update holyagent@holyagent --scope user`, and start a new session"

describe("the doctor's plugin update line", () => {
  test("says when the channel has moved on since the install, and says ok once it is updated", async () => {
    await push()
    await git(origin(), "checkout", "-q", "-b", "dev")
    const old = await push()
    await refresh("dev")
    const root = await install(old, "dev")
    expect(await doctor(root)).toBe(
      `ok   plugin update: commit ${old.slice(0, 9)} is where davidbasilefilho/holyagent#dev is`,
    )
    // Pushed after the marketplace was last fetched, so only the repository itself knows.
    const next = await push()
    expect(await doctor(root)).toBe(
      `~ plugin update: commit ${old.slice(0, 9)} is installed and davidbasilefilho/holyagent#dev is at ${next.slice(0, 9)}; ${UPDATE}`,
    )
    await refresh("dev")
    expect(await doctor(await install(next, "dev"))).toStartWith("ok   plugin update:")
  })

  test("names a new session, not commands, in the cloud, whose container installs the plugin as it starts", async () => {
    const old = await push()
    await refresh()
    const next = await push()
    const line = await doctor(await install(old), { CLAUDE_CODE_REMOTE: "true" })
    expect(line).toEndWith(
      `is at ${next.slice(0, 9)}; start a new cloud session, which installs it`,
    )
  })

  test("follows the default branch with no ref, whatever other branches do", async () => {
    const stable = await push()
    await refresh()
    const root = await install(stable)
    await git(origin(), "branch", "feature/main")
    await git(origin(), "checkout", "-q", "-b", "dev")
    await push()
    await git(origin(), "checkout", "-q", "main")
    expect(await doctor(root)).toBe(
      `ok   plugin update: commit ${stable.slice(0, 9)} is where davidbasilefilho/holyagent is`,
    )
  })

  test("an install pinned to a release's tag is up to date while the branch moves", async () => {
    const release = await push()
    await git(origin(), "tag", "-a", "holyagent-0.5.0", "-m", "release")
    await refresh("holyagent-0.5.0")
    await push()
    expect(await doctor(await install(release, "holyagent-0.5.0"))).toStartWith(
      "ok   plugin update:",
    )
  })

  test("falls back to the copy fetched last, and says so, when the repository does not answer", async () => {
    const old = await push()
    const next = await push()
    await refresh()
    const root = await install(old)
    await rm(origin(), { recursive: true })
    const line = await doctor(root)
    expect(line).toContain(`is at ${next.slice(0, 9)}; the repository did not answer`)
    expect(line).toContain(UPDATE)
  })

  test("is absent when Claude Code has no record of an install from a Git marketplace", async () => {
    const commit = await push()
    await refresh()
    const root = await install(commit)
    // A marketplace folder with no repository of its own: Git must not look above it.
    await rm(join(clone(), ".git"), { recursive: true })
    expect(await doctor(root)).toBeUndefined()
    await writeFile(join(plugins(), "installed_plugins.json"), "{ not json")
    expect(await doctor(root)).toBeUndefined()
  })
})

describe("the session start", () => {
  const start = async (root: string) =>
    (
      await command(
        ["hook", "session-start"],
        root,
        JSON.stringify({
          hook_event_name: "SessionStart",
          source: "startup",
          agent_type: "holyagent",
        }),
      )
    ).stdout

  test("says that a refreshed marketplace left the install behind, and nothing once it is updated", async () => {
    const old = await push()
    const next = await push()
    await refresh()
    const text = await start(await install(old))
    expect(text).toContain(
      `the installed HolyAgent plugin (commit ${old.slice(0, 9)}) is behind its channel davidbasilefilho/holyagent (commit ${next.slice(0, 9)}). To update, ${UPDATE}`,
    )
    expect(await start(await install(next))).not.toContain("behind its channel")
  })

  test("asks nothing over the network: a push the marketplace has not fetched is left to the doctor", async () => {
    const old = await push()
    await refresh()
    const root = await install(old)
    await push()
    expect(await start(root)).not.toContain("behind its channel")
  })
})
