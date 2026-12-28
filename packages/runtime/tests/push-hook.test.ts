import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { pushFolder, pushReply } from "../src/cli/push-hook.ts"

test.skipIf(process.platform === "win32")("a push is read with the folder it runs in", () => {
  for (const [command, folder] of [
    ["git push", "/work/site"],
    ["git add -A && git commit -m x && git push -u origin fix/a", "/work/site"],
    ["cd ../app && git push", "/work/app"],
    ["cd /srv; cd 'my app' && git push", "/srv/my app"],
    ['git -C "/work/my app" push origin HEAD', "/work/my app"],
    ["git -c push.default=current push", "/work/site"],
    ['cd "$DIR" && git push', undefined],
    ["git push --dry-run", undefined],
    ["git stash push", undefined],
    ["git status", undefined],
  ] as const)
    expect({ command, folder: pushFolder(command, "/work/site") }).toEqual({ command, folder })
})

describe.skipIf(process.platform === "win32")("before a push to an open pull request", () => {
  let folder: string
  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "holyagent-push-hook-"))
  })
  afterEach(() => rm(folder, { recursive: true, force: true }))

  const PULL = {
    number: 7,
    url: "https://github.com/acme/app/pull/7",
    state: "OPEN",
    labels: [] as Array<{ name: string }>,
    autoMergeRequest: null as unknown,
    comments: [] as Array<unknown>,
  }
  const comment = (authorAssociation: string, viewerDidAuthor: boolean, body: string) => ({
    author: { login: "sam" },
    authorAssociation,
    body,
    createdAt: "2026-01-02T03:04:05Z",
    viewerDidAuthor,
  })

  /** The reason of the denial, or the empty text when the push goes on. */
  const push = async (session: string, pull: object | undefined) => {
    const gh = join(folder, "gh")
    await writeFile(
      gh,
      pull === undefined
        ? "#!/bin/sh\nexit 1\n"
        : `#!/bin/sh\ncat <<'END'\n${JSON.stringify(pull)}\nEND\n`,
    )
    await chmod(gh, 0o755)
    const reply = await Effect.runPromise(
      pushReply(
        {
          session_id: session,
          tool_name: "Bash",
          tool_input: { command: "git push" },
          cwd: folder,
        },
        { cwd: folder, env: { PATH: `${folder}:/usr/bin:/bin` } },
      ),
    )
    if (reply === "") return ""
    const { hookSpecificOutput: decision } = JSON.parse(reply)
    expect(decision.permissionDecision).toBe("deny")
    return String(decision.permissionDecisionReason)
  }

  test("lists what shows that someone has it in hand, once for the same facts", async () => {
    const session = crypto.randomUUID()
    const labelled = { ...PULL, labels: [{ name: "taking over" }] }
    expect(await push(session, labelled)).toContain("- labels: taking over")
    expect(await push(session, labelled)).toBe("")
    const more = {
      ...labelled,
      autoMergeRequest: { enabledBy: { login: "kim" } },
      comments: [comment("MEMBER", false, "I will\nfinish this")],
    }
    const reason = await push(session, more)
    expect(reason).toContain("set to merge by itself, by kim")
    expect(reason).toContain("sam wrote on 2026-01-02T03:04:05Z: I will finish this")
  })

  test("says nothing where nobody else has a part in it, or GitHub does not answer", async () => {
    const own = [comment("OWNER", true, "mine"), comment("NONE", false, "a bot's report")]
    for (const pull of [
      PULL,
      { ...PULL, comments: own },
      { ...PULL, state: "MERGED", labels: [{ name: "x" }] },
      undefined,
    ])
      expect(await push(crypto.randomUUID(), pull)).toBe("")
  })
})
