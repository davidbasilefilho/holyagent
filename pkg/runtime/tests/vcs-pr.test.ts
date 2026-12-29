import { afterAll, afterEach, describe, expect, setDefaultTimeout, test } from "bun:test"
import { mkdir, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"

import { MAX_BODY_BYTES } from "@holyagent/core/vcs/pr.ts"

import { cleanup, fakeGitHub, initRepo, put, scratch, seed, sh, toon, vcs } from "./vcs-fixtures.ts"

afterAll(() => setDefaultTimeout(30_000))

afterEach(cleanup)

const OWNER = { name: "Octo", email: "42+octo@users.noreply.github.com" }

describe("vcs pr", () => {
  // GitHub names the head branch of the pull request in every answer; pull request 7 is on `feature`.
  const PULL = {
    number: 7,
    html_url: "https://github.com/octo/project/pull/7",
    head: { ref: "feature" },
  }
  const prGithub = () =>
    fakeGitHub({
      rest: (request) =>
        request.method === "POST" && request.path.endsWith("/pulls")
          ? PULL
          : request.method === "PATCH"
            ? PULL
            : undefined,
    })

  const withOrigin = async () => {
    const dir = await initRepo(OWNER)
    await sh(dir, ["git", "remote", "add", "origin", "https://github.com/octo/project.git"])
    await seed(dir, { "a.txt": "a\n" })
    await sh(dir, ["git", "switch", "-q", "-c", "feature"])
    return dir
  }

  test("creates a pull request from the current branch with cleaned title and body", async () => {
    const dir = await withOrigin()
    await writeFile(
      join(dir, "body.md"),
      "Adds the parser.\n\nGenerated with Claude Code\nCo-Authored-By: Claude <noreply@anthropic.com>\n",
    )
    const gh = prGithub()

    const made = toon(
      await vcs(
        dir,
        [
          "vcs",
          "pr",
          "--base",
          "main",
          "--title",
          "Add parser\nClaude-Session: https://claude.ai/code/s",
          "--body-file",
          "body.md",
        ],
        gh.layer,
      ),
    )

    expect(made).toEqual({
      number: 7,
      url: "https://github.com/octo/project/pull/7",
      created: true,
      // It runs without an Intent, and says that nothing recorded the work.
      unrecorded: expect.stringMatching(/^no Intent is in use.*`intent create`$/),
    })
    const post = gh.calls.find((call) => call.route === "POST repos/octo/project/pulls")
    expect(post?.body).toEqual({
      title: "Add parser",
      body: "Adds the parser.",
      base: "main",
      head: "feature",
    })
  })

  test("--repo opens it in the original project, from the branch of the fork", async () => {
    const dir = await withOrigin()
    const gh = prGithub()
    const pr = (repo: string) =>
      vcs(dir, ["vcs", "pr", "--base", "main", "--title", "Add parser", "--repo", repo], gh.layer)

    expect(toon(await pr("upstream/project"))).toMatchObject({ number: 7, created: true })
    const post = gh.calls.find((call) => call.route === "POST repos/upstream/project/pulls")
    expect(post?.body).toMatchObject({ base: "main", head: "octo:feature" })

    expect((await pr("../../user")).code).not.toBe(0)
    expect(gh.calls).toHaveLength(1)
  })

  test("--update changes the pull request in place", async () => {
    const dir = await withOrigin()
    const gh = prGithub()

    const made = toon(
      await vcs(dir, ["vcs", "pr", "--update", "7", "--title", "Better title"], gh.layer),
    )

    expect(made).toMatchObject({ number: 7, created: false })
    const patch = gh.calls.find((call) => call.route === "PATCH repos/octo/project/pulls/7")
    expect(patch?.body).toEqual({ title: "Better title" })
  })

  test("--update tells who else may have the pull request in hand, and holds nothing back", async () => {
    const dir = await withOrigin()
    const said = (login: string, body: string, more: object = {}) => ({
      author: { login },
      authorAssociation: "MEMBER",
      body,
      createdAt: "2026-12-01T10:00:00Z",
      viewerDidAuthor: false,
      ...more,
    })
    const update = async (view: unknown) =>
      toon(
        await vcs(
          dir,
          ["vcs", "pr", "--update", "7", "--title", "x"],
          fakeGitHub({ rest: () => PULL, view }).layer,
        ),
      )
    const view = {
      state: "OPEN",
      labels: [{ name: "hold" }, { name: "docs" }],
      autoMergeRequest: { enabledBy: { login: "ana" } },
      comments: [
        said("one", "Too old."),
        said("two", "I take\n\nthis one."),
        said("me", "Mine.", { viewerDidAuthor: true }),
        said("passer", "Nice.", { authorAssociation: "NONE" }),
        said("three", "🎉".repeat(201)),
        said("four", "Wait."),
      ],
    }
    expect(await update(view)).toMatchObject({
      number: 7,
      inHand: {
        facts: [
          "labels: hold, docs",
          "set to merge by itself, by ana",
          "two wrote on 2026-12-01T10:00:00Z: I take this one.",
          `three wrote on 2026-12-01T10:00:00Z: ${"🎉".repeat(199)}…`,
          "four wrote on 2026-12-01T10:00:00Z: Wait.",
        ],
      },
    })
    const free = { ...view, labels: [], autoMergeRequest: null, comments: [] }
    for (const quiet of [{ ...view, state: "MERGED" }, free, { state: "OPEN" }, undefined])
      expect(await update(quiet)).not.toHaveProperty("inHand")
  })

  test("--update records the head GitHub reports, from any branch or a detached HEAD", async () => {
    const dir = await withOrigin()
    const gh = prGithub()
    const intent = String(
      toon(await vcs(dir, ["intent", "create"], gh.layer, { objective: "Ship it" })).id,
    )
    const recorded = async () =>
      (
        toon(await vcs(dir, ["intent", "show"], gh.layer))["pulls"] as Array<{ branch: string }>
      ).map((pull) => pull.branch)

    await sh(dir, ["git", "switch", "-q", "main"])
    const onMain = toon(await vcs(dir, ["vcs", "pr", "--update", "7", "--title", "x"], gh.layer))
    expect(onMain).toMatchObject({ number: 7, created: false, intent })
    expect(await recorded()).toEqual(["feature"])

    await sh(dir, ["git", "switch", "-q", "--detach"])
    const detached = await vcs(dir, ["vcs", "pr", "--update", "7", "--title", "y"], gh.layer)
    expect(detached.code).toBe(0)
    expect(await recorded()).toEqual(["feature"])
  })

  test("text about the user is refused before anything is sent", async () => {
    const dir = await withOrigin()
    const gh = prGithub()
    const result = await vcs(
      dir,
      ["vcs", "pr", "--base", "main", "--title", "Do it as requested"],
      gh.layer,
    )
    expect(result.code).toBe(3)
    expect(result.stderr).toContain("error: MessageRefused")
    expect(gh.routes().some((route) => route.startsWith("POST"))).toBe(false)
  })

  test("a body file must be a small project file, not a path out of the project", async () => {
    const dir = await withOrigin()
    const outside = await scratch()
    await writeFile(join(outside, "secret.txt"), "top secret\n")
    await symlink(join(outside, "secret.txt"), join(dir, "link.md"))
    await writeFile(join(dir, "big.md"), "x".repeat(MAX_BODY_BYTES + 1))
    const gh = prGithub()

    for (const file of [
      join(outside, "secret.txt"),
      "../secret.txt",
      "link.md",
      "big.md",
      "missing.md",
      ".",
    ]) {
      const result = await vcs(
        dir,
        ["vcs", "pr", "--base", "main", "--title", "Add it", "--body-file", file],
        gh.layer,
      )
      expect([file, result.code]).toEqual([file, 2])
    }
    expect(gh.routes().some((route) => route.startsWith("POST"))).toBe(false)
  })

  test("a body file inside .git or ignored by git is not published", async () => {
    const dir = await withOrigin()
    await put(dir, {
      ".gitignore": ".env\nprivate/\n",
      ".env": "TOKEN=abc\n",
      "private/notes.md": "private\n",
      "ok.md": "fine\n",
    })
    await mkdir(join(dir, ".holyagent/local"), { recursive: true })
    await writeFile(join(dir, ".holyagent/local/.gitignore"), "*\n")
    await writeFile(join(dir, ".holyagent/local/vcs.json"), "{}\n")
    const gh = prGithub()
    for (const file of [
      ".env",
      "private/notes.md",
      ".git/config",
      ".GIT/config",
      ".holyagent/local/vcs.json",
    ]) {
      const result = await vcs(
        dir,
        ["vcs", "pr", "--base", "main", "--title", "Add it", "--body-file", file],
        gh.layer,
      )
      expect([file, result.code]).toEqual([file, 2])
    }
    expect(gh.routes().some((route) => route.startsWith("POST"))).toBe(false)

    const fine = await vcs(
      dir,
      ["vcs", "pr", "--base", "main", "--title", "Add it", "--body-file", "ok.md"],
      gh.layer,
    )
    expect(fine.code).toBe(0)
    expect(gh.calls.find((call) => call.route.startsWith("POST"))?.body).toMatchObject({
      body: "fine",
    })
  })
})
