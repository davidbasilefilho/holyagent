import { expect, test } from "bun:test"

import {
  act,
  addEnvironment,
  compare,
  git,
  type Input,
  makeWorld,
  RECORD,
  set,
  type Step,
  TREE,
  useWorld,
  world,
  write,
} from "./world.ts"

// Where the records of a project are, by both versions.

useWorld()

const MODES: ReadonlyArray<Step> = [
  ["plain", "mode.read"],
  ["plain", ...set("work")],
  ["plain", "make"],
  ["lone", "mode.read"],
  ["lone", ...set("local", "user")],
  ["lone", "make"],
  ["lone", "write", ".git/info/exclude", "# mine\n/.holyagent/  \n"],
  ["lone", ...set("local")],
  ["lone", ...set("work")],
  ["lone", "write", ".git/info/exclude", "one\n# added by holyagent (state mode local)\r\ntwo"],
  ["lone", ...set("local")],
  ["lone", ...set("branch")],
  ["lone", "make.kept"],
  ["lone", "make"],
  ["lone", "write", `${TREE}/.holyagent/${RECORD}`, "{}\n"],
  ["lone", "write", `${TREE}/.holyagent/local/specialists.json`, "{}\n"],
  ["lone", "write", `${TREE}/.holyagent/local/other.json`, "{}\n"],
  ["lone", "write", `.holyagent/${RECORD}`, "{1}\n"],
  ["lone", ...set("local")],
  ["lone", "remove", `.holyagent/${RECORD}`],
  ["lone", ...set("local")],
  ["lone", "mode.read"],
  ["lone", ...set("work")],
  ["lone", "git", "add", ".holyagent"],
  ["lone", ...set("local")],
  ["lone", "mode.read"],
]

const LAYERS: ReadonlyArray<Step> = [
  ["a", ...set("work", "user")],
  ["b", "mode.read"],
  ["b", ...set("local")],
  ["b", ...set("work", "user")],
  ["b", ...set("branch", "user")],
  ["a", "mode.read"],
  ["a", "make"],
  ["b", "mode.read"],
  ["b", "git", "config", "--unset", "holyagent.stateMode"],
  ["b", "git", "config", "--global", "holyagent.stateMode", "work"],
  ["b", "mode.read"],
  ["b", "git", "config", "holyagent.stateMode", "nothing"],
  ["b", "mode.read"],
  ["b", ...set("local")],
  ["b", "git", "config", "holyagent.stateMode", "branch"],
  ["b", "branch.read"],
  ["b", "branch.set", { name: "a..b", scope: "clone" }],
  ["b", "branch.set", { name: "-x", scope: "clone" }],
  ["b", "branch.set", { name: "main", scope: "clone" }],
  ["b", "branch.set", { name: " records/own ", scope: "clone" }],
  ["b", "branch.set", { name: "records/user", scope: "user" }],
  ["b", "make"],
  ["b", "branch.read"],
  ["b", "write", ".git/holyagent/records-own-0/.x", ""],
  ["a", "branch.set", { name: "records/third", scope: "user" }],
  ["a", "branch.read"],
]

const PROJECT_FILE: ReadonlyArray<Step> = [
  ["a", "write", ".holyagent/config.json", '{"vcs":{"stateMode":"work","stateBranch":"kept"}}\n'],
  ["a", "git", "add", ".holyagent"],
  ["a", "git", "commit", "-q", "-m", "settings"],
  ["a", "mode.read"],
  ["a", "git", "push", "-q", "origin", "main"],
  ["b", "mode.read"],
  ["b", "git", "fetch", "-q"],
  ["b", "mode.read"],
  ["b", "branch.read"],
  ["b", ...set("local")],
  ["b", ...set("branch")],
  ["b", "make"],
  ["a", "write", ".holyagent/config.json", "{"],
  ["a", "git", "commit", "-q", "-a", "-m", "damage"],
  ["a", "git", "push", "-q", "origin", "main"],
  ["a", "mode.read"],
  ["a", ...set("work", "user")],
  ["a", ...set("local")],
  ["a", "mode.read"],
]

/** Records in work trees go into the branch by JavaScript alone, and Blood goes on from there. */
const MOVES: ReadonlyArray<Step> = [
  ["a", ...set("local")],
  ["a", "write", `.holyagent/${RECORD}`, "{}\n"],
  ["a", "git", "worktree", "add", "-q", "../tree", "-b", "work"],
  ["tree", "write", ".holyagent/intents/y-2/intent.json", "{}\n"],
  ["a", ...set("branch")],
  ["a", "make"],
  ["tree", "make"],
  ["a", "git", "worktree", "add", "-q", "../late", "-b", "late"],
  ["late", "write", ".holyagent/intents/z-3/intent.json", "{}\n"],
  ["late", "make"],
  ["late", "sync"],
  ["late", ...set("work")],
  ["a", "mode.read"],
]

test.each([
  ["modes", MODES, []],
  ["layers", LAYERS, []],
  ["the file of the project", PROJECT_FILE, []],
  ["records in work trees", MOVES, ["4 mode.set", "9 make"]],
] as const)(
  "a choice of the mode leaves the same and is refused with the same words: %s",
  (_, steps, handed) => compare(steps, handed),
  120_000,
)

const ORIGINS = [
  "@world/origin.git",
  "https://github.com/some/thing.git",
  "https://me:secret@GitHub.com/some/thing/",
  "git@github.com:some/thing.git",
  "ssh://git@github.com:22/some/thing",
  "http://local_proxy@127.0.0.1:123/git/some/thing",
  "https://example.com/some/thing",
  "git@example.com:some/thing",
  "https://github.com/some/..",
  "file:///nowhere/thing",
  "C:\\x",
]

test("the choice of a mode and the question are the same", async () => {
  // No remote is asked over a network: every address but that of a folder is served by a program
  // that fails at once.
  addEnvironment({
    GIT_SSH_COMMAND: "false",
    GIT_PROXY_COMMAND: "false",
    https_proxy: "http://127.0.0.1:1",
    http_proxy: "http://127.0.0.1:1",
  })
  await makeWorld()
  const look = async (folder: string, input: Input = {}) => {
    const said = []
    for (const side of ["Blood", "JavaScript"] as const) {
      const answer = await act(side, folder, "choose", input)
      // Blood writes null for what is absent, and what a variant holds under its place, 0.
      const says = answer.startsWith("done ")
        ? JSON.parse(answer.slice(5), (_, value) => value ?? undefined)
        : answer
      said.push(says.ask?.["0"] ? { ask: says.ask["0"] } : says)
    }
    expect({ folder, input, said: said[0] }).toEqual({ folder, input, said: said[1] })
    return Object.keys(said[1])[0]
  }
  expect(await look("plain")).toBe("0")
  expect(await look("lone")).toBe("ask")
  expect(await look("lone", { scope: "user" })).toBe("ask")
  for (const origin of ORIGINS) {
    await git("a", "remote", "set-url", "origin", origin.replace("@world", world))
    await look("a")
    await look("a", { scope: "clone", failed: "HTTP 404" })
    for (const admin of [true, false, undefined]) await look("a", { fork: false, admin })
    await look("a", { fork: true, admin: true })
  }
  await git("a", "remote", "set-url", "origin", "git@github.com:some/thing.git")
  expect(await act("Blood", "a", "ask")).toBe("done some/thing")
  for (const name of [
    "AGENTS.md",
    "CONTRIBUTING.rst",
    "contributing.md",
    ".github/CONTRIBUTING.md",
    "claude.md",
    "README.md",
  ])
    await write(`a/${name}`, "x\n")
  expect(await look("a", { fork: false, admin: true })).toBe("ask")
  expect(await look("a", { fork: false, admin: true, private: false })).toBe("ask")
  expect(await look("a", { fork: false, admin: true, private: true })).toBe("ask")
  addEnvironment({ CLAUDE_CODE_REMOTE: "true" })
  await look("a", { fork: false, admin: true })
  await look("a", { fork: false, admin: true, private: false })
  await write(`a/.holyagent/${RECORD}`, "{}\n")
  await git("a", "add", ".holyagent")
  expect(await look("a", { fork: false, admin: true })).toBe("record")
  await look("a", { fork: true })
  await look("a", { failed: "no" })
  await git("a", "update-ref", "refs/remotes/origin/holyagent/state", "HEAD")
  expect(await look("a", { fork: false, admin: true })).toBe("record")
  await look("a", { failed: "no" })
  // The clone has records in its work tree, so JavaScript makes the change.
  expect(await act("Blood", "a", ...set("branch"))).toStartWith("hand-over ")
  expect(await act("JavaScript", "a", ...set("branch"))).toStartWith("done ")
  expect(await look("a")).toBe("configured")
  expect(await act("Blood", "a", "ask")).toBe("done")
}, 120_000)
