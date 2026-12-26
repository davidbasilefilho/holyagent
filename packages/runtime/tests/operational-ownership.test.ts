import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { chmod, mkdir, mkdtemp, realpath, rm, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"

import { DEFAULT_CONFIG } from "@holyagent/core/domain/directive.ts"
import { recommend } from "@holyagent/core/domain/plan.ts"
import { validateOperationalResources } from "@holyagent/core/state/operational.ts"
import { decode } from "@toon-format/toon"
import { $ } from "bun"
import { Effect } from "effect"

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { assignment, project } from "./fixtures.ts"

let base: string
let root: string
let home: string
beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), "holyagent-operational-")))
  expect((await $`git -C ${base} rev-parse --show-toplevel`.quiet().nothrow()).exitCode).not.toBe(0)
  root = join(base, "repo")
  home = join(base, "home")
  await Promise.all([mkdir(root), mkdir(home)])
})
afterEach(() => rm(base, { recursive: true, force: true, maxRetries: 5 }))

const resource = (target: string) => [{ kind: "local-path" as const, target }]
const validate = (target: string, roots = [root]) =>
  Effect.runPromiseExit(validateOperationalResources(resource(target), roots))

// The mutation run replaces only Git's worktree discovery output, leaving all CLI paths intact.
const discoveryEnvironment = async (): Promise<Record<string, string>> => {
  if (process.env.HOLYAGENT_TEST_CWD_ONLY !== "1") return {}
  if (process.platform === "win32") throw new Error("The discovery mutation fixture requires sh")
  const git = Bun.which("git")
  if (git === null) throw new Error("Git is required")
  const bin = join(home, "shim")
  await mkdir(bin)
  const shim = join(bin, "git")
  await Bun.write(
    shim,
    `#!/bin/sh
if [ "$1" = worktree ] && [ "$2" = list ] && [ "$3" = --porcelain ] && [ "$4" = -z ]; then
  printf 'worktree %s\\0\\0' "$PWD"
  exit 0
fi
exec "$HOLYAGENT_TEST_REAL_GIT" "$@"
`,
  )
  await chmod(shim, 0o755)
  return { PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`, HOLYAGENT_TEST_REAL_GIT: git }
}

const linkedRepository = async () => {
  await $`git init -q -b main`.cwd(root).quiet()
  await $`git -c user.name=Fixture -c user.email=fixture@example.com -c core.hooksPath=/dev/null -c commit.gpgsign=false commit -q --allow-empty -m seed`
    .cwd(root)
    .quiet()
  await $`git config --local holyagent.stateMode local`.cwd(root).quiet()
  const linked = join(base, "linked")
  const addLinked = () =>
    $`git -c core.hooksPath=/dev/null worktree add -q --detach ${linked}`.cwd(root).quiet()
  const extra = await discoveryEnvironment()
  const cli = (argv: ReadonlyArray<string>, input?: unknown) =>
    Effect.runPromise(
      run(argv, {
        cwd: root,
        env: { HOME: home, ...extra },
        stdin:
          input === undefined
            ? Effect.fail(new StdinMissing({ reason: "none" }))
            : Effect.succeed(JSON.stringify(input)),
      }),
    )
  expect((await cli(["intent", "create"], { objective: "Linked worktree" })).code).toBe(0)
  return { addLinked, cli, linked }
}

const linkedDraft = (target: string) => ({
  roleTask: "Worker.implementation",
  objective: "External operation",
  criteria: [{ text: "works", blocking: true, dimension: "behavior" }],
  operationalResources: resource(target),
})

describe("registered linked worktree", () => {
  test("accepts a work location inside another registered worktree and starts it", async () => {
    const { addLinked, cli, linked } = await linkedRepository()
    await addLinked()
    const created = await cli(["assignment", "create"], linkedDraft(join(linked, "new", "file")))
    expect(created.code).toBe(0)
    const id = String((decode(created.stdout) as { id: string }).id)
    const dispatched = await cli(["assignment", "dispatch"], { id })
    expect(dispatched.code).toBe(0)
    const shown = await cli(["assignment", "show", id, "--full"])
    expect(shown.stdout).toContain("Running")
  }, 60_000)

  test("starts operational work in a linked worktree as direct work", async () => {
    const { addLinked, cli, linked } = await linkedRepository()
    await addLinked()
    const created = await cli(["assignment", "create"], linkedDraft(linked))
    expect(created.code).toBe(0)
    const id = String((decode(created.stdout) as { id: string }).id)
    const started = await cli(["assignment", "start", id])
    expect(started.code).toBe(0)
    expect(started.stdout).toContain("direct")
  }, 60_000)

  test("rejects creation in the state folder of another registered worktree without changing assignments", async () => {
    const { addLinked, cli, linked } = await linkedRepository()
    await addLinked()
    const before = await cli(["assignment", "list", "--all", "--full"])
    expect(before.code).toBe(0)
    const rejected = await cli(
      ["assignment", "create"],
      linkedDraft(join(linked, ".holyagent", "new")),
    )
    expect(rejected.stderr).toContain("overlaps a repository worktree")
    expect(rejected.code).not.toBe(0)
    const after = await cli(["assignment", "list", "--all", "--full"])
    expect(after.stdout).toBe(before.stdout)
    if (process.platform !== "win32") {
      const alias = join(home, "linked-alias")
      await symlink(linked, alias)
      const aliasRejected = await cli(["assignment", "create"], linkedDraft(join(alias, "file")))
      expect(aliasRejected.stderr).toContain("overlaps a repository worktree")
      expect((await cli(["assignment", "list", "--all", "--full"])).stdout).toBe(before.stdout)
    }
  }, 60_000)

  test("revalidates dispatch after another worktree is registered and leaves it Ready", async () => {
    const { addLinked, cli, linked } = await linkedRepository()
    const created = await cli(
      ["assignment", "create"],
      linkedDraft(join(linked, ".holyagent", "new")),
    )
    expect(created.code).toBe(0)
    const id = String((decode(created.stdout) as { id: string }).id)
    await addLinked()
    const before = await cli(["assignment", "show", id, "--full"])
    expect(before.stdout).toContain("Ready")
    const rejected = await cli(["assignment", "dispatch"], { id })
    expect(rejected.stderr).toContain("overlaps a repository worktree")
    expect(rejected.code).not.toBe(0)
    const after = await cli(["assignment", "show", id, "--full"])
    expect(after.stdout).toBe(before.stdout)
  }, 60_000)
})

describe("the state worktree of a branch-mode project", () => {
  test("is not a work location: creation in it is refused", async () => {
    await $`git init -q -b main`.cwd(root).quiet()
    await $`git -c user.name=Fixture -c user.email=fixture@example.com -c core.hooksPath=/dev/null -c commit.gpgsign=false commit -q --allow-empty -m seed`
      .cwd(root)
      .quiet()
    await $`git config --local holyagent.stateMode branch`.cwd(root).quiet()
    const cli = (argv: ReadonlyArray<string>, input?: unknown) =>
      Effect.runPromise(
        run(argv, {
          cwd: root,
          env: { HOME: home },
          stdin:
            input === undefined
              ? Effect.fail(new StdinMissing({ reason: "none" }))
              : Effect.succeed(JSON.stringify(input)),
        }),
      )
    expect((await cli(["intent", "create"], { objective: "State worktree" })).code).toBe(0)
    const listing = await $`git worktree list --porcelain`.cwd(root).quiet().text()
    const state = /^worktree (.*[\\/]holyagent[\\/].*)$/m.exec(listing)?.[1]?.trim()
    expect(state).toBeDefined()

    const rejected = await cli(["assignment", "create"], linkedDraft(join(state ?? "", "file")))

    expect(rejected.code).not.toBe(0)
    expect(rejected.stderr).toContain("inside the git directory")
  }, 60_000)
})

describe("operational path validation", () => {
  test("allows an external missing target and the files of a worktree, and rejects its parents, state and traversal", async () => {
    expect((await validate(join(home, "agent", "future")))._tag).toBe("Success")
    expect((await validate(join(root, "src", "file")))._tag).toBe("Success")
    expect((await validate(root))._tag).toBe("Success")
    expect((await validate(join(home, "alias"), [root, home]))._tag).toBe("Success")
    expect((await validate(base))._tag).toBe("Failure")
    expect((await validate(join(root, ".git", "config")))._tag).toBe("Failure")
    expect((await validate(join(root, ".holyagent", "x")))._tag).toBe("Failure")
    expect((await validate(`${home}/../repo/file`))._tag).toBe("Failure")
  })

  test("rejects a target inside the git directory, the state worktree under it included, and allows a worktree's root", async () => {
    const gitDirectory = join(root, ".git")
    const state = join(gitDirectory, "holyagent", "state-1234567890")
    const check = (target: string) =>
      Effect.runPromiseExit(
        validateOperationalResources(resource(target), [root, state], gitDirectory),
      )

    // To the worktree list alone, the files of the state worktree are a work location.
    expect((await validate(join(state, "file"), [root, state]))._tag).toBe("Success")
    expect((await check(join(state, "file")))._tag).toBe("Failure")
    expect((await check(join(gitDirectory, "config")))._tag).toBe("Failure")
    expect((await check(root))._tag).toBe("Success")
    expect((await check(join(root, "src", "file")))._tag).toBe("Success")
  })

  test("a link above a worktree's root, as /var is on macOS, only respells its files, and the state folders stay refused", async () => {
    // Git lists a worktree by its real path, while a target may be written through such a link.
    const above = join(home, "above")
    await symlink(base, above, "junction")
    expect((await validate(join(above, "repo", "src", "file")))._tag).toBe("Success")
    expect((await validate(join(above, "repo")))._tag).toBe("Success")
    expect((await validate(join(above, "repo", ".holyagent", "x")))._tag).toBe("Failure")
    expect((await validate(join(above, "repo", ".git", "config")))._tag).toBe("Failure")
    expect((await validate(join(above, "home", "agent")))._tag).toBe("Success")
  })

  test.skipIf(process.platform === "win32")(
    "resolves symlinks and rejects dangling aliases",
    async () => {
      await symlink(root, join(home, "repo-alias"))
      await symlink(join(base, "missing"), join(home, "dangling"))
      expect((await validate(join(home, "repo-alias", "new")))._tag).toBe("Failure")
      expect((await validate(join(home, "dangling", "new")))._tag).toBe("Failure")
      await symlink(home, join(root, "external-alias"))
      expect((await validate(join(root, "external-alias", "new")))._tag).toBe("Failure")
    },
  )
})

test("plan does not schedule an operational writer beside another writer", () => {
  const first = assignment({
    operationalResources: resource(join(tmpdir(), "agent")),
    ownershipPaths: [],
  })
  const second = assignment({ id: "assignment-b", ownershipPaths: ["src/other.ts"] })
  expect(recommend(project([first, second]), DEFAULT_CONFIG)?.assignmentIds).toEqual([first.id])
})

describe.each(["claude", "pi"])("%s host", (host) => {
  const cli = (argv: ReadonlyArray<string>, input: unknown) =>
    Effect.runPromise(
      run(argv, {
        cwd: root,
        env: { HOME: home, HOLYAGENT_HOST: host },
        stdin:
          input === undefined
            ? Effect.fail(new StdinMissing({ reason: "none" }))
            : Effect.succeed(JSON.stringify(input)),
      }),
    )

  test("dispatches external-only work, starts a repository writer beside it and blocks one on the same files", async () => {
    expect((await cli(["intent", "create"], { objective: "Operate" })).code).toBe(0)
    const target = join(home, ".pi", "agent")
    const draft = {
      roleTask: "Worker.implementation",
      objective: "Install",
      criteria: [{ text: "works", blocking: true, dimension: "behavior" }],
      ownershipPaths: [],
      operationalResources: resource(target),
    }
    const started = await cli(["assignment", "dispatch"], draft)
    expect(started.code).toBe(0)
    const id = String((decode(started.stdout.split("\nprompt:\n")[0] ?? "") as { id: string }).id)
    const show = await cli(["assignment", "show", id, "--full"], undefined)
    expect(show.code).toBe(0)
    expect((decode(show.stdout) as { operationalResources: unknown }).operationalResources).toEqual(
      resource(target),
    )
    const briefPath = /at (.+?\.md) with/.exec(started.stdout)?.[1]
    expect(briefPath).toBeDefined()
    expect(await Bun.file(briefPath ?? "").text()).toContain(target)
    const beside = await cli(["assignment", "dispatch"], {
      ...draft,
      objective: "Code",
      ownershipPaths: ["src/a.ts"],
      operationalResources: [],
    })
    expect(beside.code).toBe(0)
    const blocked = await cli(["assignment", "dispatch"], {
      ...draft,
      objective: "Edit the same file",
      ownershipPaths: [],
      operationalResources: resource(join(root, "src", "a.ts")),
    })
    expect(blocked.stderr).toContain("OwnershipConflict")
    expect(blocked.code).toBe(3)
  })

  test("an external writer starts beside a repository writer and waits for one on the same files", async () => {
    expect((await cli(["intent", "create"], { objective: "Operate" })).code).toBe(0)
    const draft = {
      roleTask: "Worker.implementation",
      objective: "Code",
      criteria: [{ text: "works", blocking: true, dimension: "behavior" }],
      ownershipPaths: ["src/a.ts"],
    }
    expect((await cli(["assignment", "dispatch"], draft)).code).toBe(0)
    const external = (target: string) =>
      cli(["assignment", "dispatch"], {
        ...draft,
        objective: "External",
        ownershipPaths: [],
        operationalResources: resource(target),
      })
    expect((await external(join(home, "agent"))).code).toBe(0)
    const blocked = await external(join(root, "src"))
    expect(blocked.stderr).toContain("OwnershipConflict")
    expect(blocked.stderr).toContain(join(root, "src"))
  })

  test.skipIf(process.platform === "win32")(
    "rechecks a saved draft after an alias changes",
    async () => {
      expect((await cli(["intent", "create"], { objective: "Operate" })).code).toBe(0)
      const target = join(home, "later", "file")
      const draft = {
        roleTask: "Worker.implementation",
        objective: "External",
        criteria: [{ text: "works", blocking: true, dimension: "behavior" }],
        operationalResources: resource(target),
      }
      const created = await cli(["assignment", "create"], draft)
      expect(created.code).toBe(0)
      const id = String((decode(created.stdout) as { id: string }).id)
      await symlink(root, join(home, "later"))
      const refused = await cli(["assignment", "dispatch"], { id })
      expect(refused.stderr).toContain("overlaps a repository worktree")
    },
  )
})
