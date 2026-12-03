import { afterAll, afterEach, describe, expect, setDefaultTimeout, test } from "bun:test"
import { join } from "node:path"

import { projectEntry } from "@holyagent/core/state/settings.ts"

import { cleanup, fakeGitHub, initRepo, put, scratch, seed, sh, toon, vcs } from "./vcs-fixtures.ts"

// Tests that run git processes: see state-mode.test.ts for why Windows gets a longer limit.
if (process.platform === "win32") setDefaultTimeout(60_000)
afterAll(() => setDefaultTimeout(5_000))

afterEach(cleanup)

const OWNER = { name: "Octo", email: "42+octo@users.noreply.github.com" }
const ENTRY = "github.com/octo/project"

/** A user-level git config file of its own, so a test never touches the machine's. */
const userConfig = async () => join(await scratch("holyagent-user-"), "gitconfig")

const PULL = {
  number: 7,
  html_url: "https://github.com/octo/project/pull/7",
  head: { ref: "feature" },
}

/** One command line against the repository, with `file` as the user's global git config. */
const holy = (dir: string, argv: ReadonlyArray<string>, file: string, stdin?: unknown) =>
  vcs(
    dir,
    argv,
    fakeGitHub({
      rest: (request) =>
        request.method === "POST" && request.path.endsWith("/pulls") ? PULL : undefined,
    }).layer,
    stdin,
    { GIT_CONFIG_GLOBAL: file },
  )

/** A repository whose origin names GitHub and whose `origin/HEAD` is `origin/main`, with no network. */
const withOrigin = async () => {
  const dir = await initRepo(OWNER)
  await sh(dir, ["git", "remote", "add", "origin", "https://github.com/Octo/Project.git"])
  await seed(dir, { "a.txt": "a\n" })
  await publish(dir)
  return dir
}

/** Makes `origin/main` the current commit, as a fetch of the default branch would. */
const publish = async (dir: string) => {
  await sh(dir, ["git", "update-ref", "refs/remotes/origin/main", "HEAD"])
  await sh(dir, ["git", "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main"])
}

/** Puts the project file on the default branch: committed on `main` and published as `origin/main`. */
const projectFile = async (dir: string, vcsSection: object) => {
  await seed(dir, { ".holyagent/config.json": JSON.stringify({ vcs: vcsSection }) })
  await publish(dir)
}

const globalValue = async (dir: string, file: string, key: string) =>
  (await sh(dir, ["git", "config", "--global", "--get", key], { GIT_CONFIG_GLOBAL: file })).trim()

describe("the entry key of a project", () => {
  test("is the same for the URL forms of one remote and does not depend on credentials, port or case", () => {
    for (const url of [
      "https://github.com/Octo/Project.git",
      "https://user:token@github.com:443/octo/project/",
      "git@github.com:octo/project.git",
      "ssh://git@GitHub.com/Octo/Project",
    ])
      expect(projectEntry(url)).toBe(ENTRY)
    expect(projectEntry("C:\\work\\Remote.git")).toBe("c:/work/remote")
  })
})

describe("the layers of the state settings", () => {
  test("a project that chose nothing is unset and nothing is created", async () => {
    const dir = await withOrigin()
    const file = await userConfig()

    expect(toon(await holy(dir, ["state", "mode"], file))).toMatchObject({
      mode: "local",
      configured: false,
      source: "unset",
    })
    expect(toon(await holy(dir, ["state", "branch"], file))).toMatchObject({
      branch: "holyagent/state",
      source: "unset",
    })
    expect(await sh(dir, ["git", "branch", "--list", "holyagent/*"])).toBe("")
  })

  test("the project file counts only as origin/HEAD holds it, never the checkout's copy", async () => {
    const dir = await withOrigin()
    const file = await userConfig()
    await put(dir, { ".holyagent/config.json": JSON.stringify({ vcs: { stateMode: "work" } }) })
    expect(toon(await holy(dir, ["state", "mode"], file))).toMatchObject({ source: "unset" })

    await sh(dir, ["git", "switch", "-q", "-c", "feature"])
    await sh(dir, ["git", "add", "-A"])
    await sh(dir, ["git", "commit", "-q", "-m", "choose work"])
    expect(toon(await holy(dir, ["state", "mode"], file))).toMatchObject({ source: "unset" })

    await publish(dir)
    expect(toon(await holy(dir, ["state", "mode"], file))).toMatchObject({
      mode: "work",
      configured: true,
      source: "project",
    })
  })

  test("the user's entry outranks the project file and the clone outranks both, each setting on its own", async () => {
    const dir = await withOrigin()
    const file = await userConfig()
    await projectFile(dir, { stateMode: "work", stateBranch: "team/state" })
    expect(toon(await holy(dir, ["state", "mode"], file))).toMatchObject({
      mode: "work",
      source: "project",
    })
    expect(toon(await holy(dir, ["state", "branch"], file))).toMatchObject({
      branch: "team/state",
      source: "project",
    })

    await sh(dir, ["git", "config", "--global", `holyagent.${ENTRY}.stateMode`, "local"], {
      GIT_CONFIG_GLOBAL: file,
    })
    expect(toon(await holy(dir, ["state", "mode"], file))).toMatchObject({
      mode: "local",
      source: "user",
    })
    expect(toon(await holy(dir, ["state", "branch"], file))).toMatchObject({ source: "project" })

    await sh(dir, ["git", "config", "holyagent.stateMode", "work"])
    expect(toon(await holy(dir, ["state", "mode"], file))).toMatchObject({
      mode: "work",
      source: "clone",
    })
  })

  test("a project file that names no valid mode fails the commands that use it and names the file", async () => {
    const dir = await withOrigin()
    const file = await userConfig()
    await projectFile(dir, { stateMode: "everywhere" })

    const result = await holy(dir, ["intent", "list"], file)

    expect(result.code).toBe(4)
    expect(result.stderr).toContain(".holyagent/config.json on origin/HEAD")
  })

  test("the state branch the settings name is the one a branch-mode project uses", async () => {
    const dir = await withOrigin()
    const file = await userConfig()
    await projectFile(dir, { stateMode: "branch", stateBranch: "team/state" })

    toon(await holy(dir, ["intent", "create"], file, { objective: "Ship the parser" }))

    expect(await sh(dir, ["git", "branch", "--list", "team/state"])).not.toBe("")
    expect(await sh(dir, ["git", "branch", "--list", "holyagent/state"])).toBe("")
  })
})

describe("the state mode and state branch commands", () => {
  test("write the user's entry for the project by default and say how to set the project file", async () => {
    const dir = await withOrigin()
    const file = await userConfig()

    const set = toon(await holy(dir, ["state", "mode", "work"], file))

    expect(set).toMatchObject({ mode: "work", source: "user", previous: "local" })
    expect(String(set["projectFile"])).toContain(".holyagent/config.json")
    expect(await globalValue(dir, file, `holyagent.${ENTRY}.stateMode`)).toBe("work")
    expect(
      await sh(dir, ["git", "config", "--local", "--get-regexp", "^holyagent"]).catch(() => ""),
    ).toBe("")

    const named = toon(await holy(dir, ["state", "branch", "team/state"], file))

    expect(named).toMatchObject({ branch: "team/state", source: "user" })
    expect(await globalValue(dir, file, `holyagent.${ENTRY}.stateBranch`)).toBe("team/state")
  })

  test("write this clone's git config with --clone, which outranks a later write to the user's entry", async () => {
    const dir = await withOrigin()
    const file = await userConfig()

    expect(toon(await holy(dir, ["state", "mode", "work", "--clone"], file))).toMatchObject({
      mode: "work",
      source: "clone",
    })
    expect((await sh(dir, ["git", "config", "--local", "holyagent.stateMode"])).trim()).toBe("work")

    const later = toon(await holy(dir, ["state", "mode", "local"], file))

    expect(later).toMatchObject({ mode: "work", source: "clone" })
    expect(later["overridden"]).toBeString()
    expect(await globalValue(dir, file, `holyagent.${ENTRY}.stateMode`)).toBe("local")
  })

  test("refuse a user-wide write without an origin, and a branch name git would not accept", async () => {
    const bare = await initRepo(OWNER)
    await seed(bare, { "a.txt": "a\n" })
    const file = await userConfig()

    const noOrigin = await holy(bare, ["state", "mode", "work"], file)
    expect(noOrigin.code).toBe(3)
    expect(noOrigin.stderr).toContain("--clone")

    const invalid = await holy(bare, ["state", "branch", "bad..name", "--clone"], file)
    expect(invalid.code).toBe(3)
    expect(invalid.stderr).toContain("is not a branch name")
  })

  test("refuse a new state branch name while the records are on the current one", async () => {
    const dir = await withOrigin()
    const file = await userConfig()
    toon(await holy(dir, ["state", "mode", "branch"], file))
    toon(await holy(dir, ["intent", "create"], file, { objective: "Ship the parser" }))

    const result = await holy(dir, ["state", "branch", "team/state"], file)

    expect(result.code).toBe(3)
    expect(result.stderr).toContain("holyagent/state")
  })
})

describe("the notice about changed state settings", () => {
  const notice = async (dir: string, file: string, paths: ReadonlyArray<string>) =>
    toon(await holy(dir, ["vcs", "commit", "-m", "Change", "--", ...paths], file))["notice"]

  test("a commit that changes stateMode against the default branch prints old and new values and the rule", async () => {
    const dir = await withOrigin()
    const file = await userConfig()
    await projectFile(dir, { stateMode: "work" })
    await sh(dir, ["git", "switch", "-q", "-c", "feature"])
    await put(dir, { ".holyagent/config.json": JSON.stringify({ vcs: { stateMode: "branch" } }) })

    const text = String(await notice(dir, file, [".holyagent/config.json"]))

    expect(text).toContain("stateMode: work -> branch")
    expect(text).toContain("explicitly asked")
    expect(text).toContain("ask the user before including it")
    expect(text).toContain("restore origin/main's version")
  })

  test("a commit that touches the project file without changing the settings, or other files, prints none", async () => {
    const dir = await withOrigin()
    const file = await userConfig()
    await projectFile(dir, { stateMode: "work" })
    await sh(dir, ["git", "switch", "-q", "-c", "feature"])
    await put(dir, {
      ".holyagent/config.json": JSON.stringify({ vcs: { stateMode: "work", allowWords: ["x"] } }),
      "b.txt": "b\n",
    })

    expect(await notice(dir, file, [".holyagent/config.json"])).toBeUndefined()
    expect(await notice(dir, file, ["b.txt"])).toBeUndefined()
  })

  test("a pull request from a branch that changes stateBranch prints the notice, and one that does not prints none", async () => {
    const dir = await withOrigin()
    const file = await userConfig()
    await sh(dir, ["git", "switch", "-q", "-c", "feature"])
    // An Intent makes the local mode exclude .holyagent/, which the project file must get past.
    toon(await holy(dir, ["intent", "create"], file, { objective: "Ship the parser" }))
    const plain = toon(
      await holy(dir, ["vcs", "pr", "--base", "main", "--title", "Add parser"], file),
    )
    expect(plain["notice"]).toBeUndefined()

    await put(dir, {
      ".holyagent/config.json": JSON.stringify({ vcs: { stateBranch: "team/state" } }),
    })
    toon(
      await holy(
        dir,
        ["vcs", "commit", "-m", "Name the state branch", "--", ".holyagent/config.json"],
        file,
      ),
    )
    const changed = toon(
      await holy(dir, ["vcs", "pr", "--base", "main", "--title", "Add parser"], file),
    )

    expect(String(changed["notice"])).toContain("stateBranch: unset -> team/state")
  })
})
