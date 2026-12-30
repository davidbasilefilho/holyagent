import { expect, test } from "bun:test"

import { compare, git, record, set, type Step, TREE, useWorld } from "./world.ts"

// How the records travel between clones, by both versions.

useWorld()

const SYNC: ReadonlyArray<Step> = [
  ["plain", "sync"],
  ["lone", "sync"],
  ["lone", ...set("work")],
  ["lone", "sync"],
  ["lone", ...set("branch")],
  ["lone", "sync"],
  ["lone", "make"],
  ["lone", "sync"],
  ["a", ...set("branch", "user")],
  ["a", "sync"],
  ["a", "make"],
  record("a", "x-1"),
  ["a", "sync"],
  ["a", "sync"],
  ["b", "sync"],
  record("b", "y-2"),
  ["b", "sync"],
  ["a", "sync"],
  record("a", "z-3"),
  record("b", "w-4"),
  ["b", "sync"],
  ["a", "sync"],
  ["b", "sync"],
  record("a", "x-1", '{"a":1}\n'),
  record("b", "x-1", '{"b":1}\n'),
  ["b", "sync"],
  ["a", "sync"],
  ["a", "git", "-C", TREE, "reset", "-q", "--hard", "HEAD~1"],
  ["a", "sync"],
  ["a", "write", `${TREE}/a.txt`, "changed\n"],
  ["a", "sync"],
  ["a", "git", "-C", TREE, "checkout", "-q", "a.txt"],
  ["a", "remove", `${TREE}/.holyagent/intents/y-2`],
  ["a", "sync"],
  ["b", "sync"],
  ["origin.git", "git", "branch", "-D", "holyagent/state"],
  ["b", "sync"],
  ["a", "sync"],
  ["origin.git", "git", "branch", "-D", "holyagent/state"],
  ["a", "git", "push", "-q", "origin", "main:refs/heads/holyagent/state", "--force"],
  ["a", "git", "commit", "-q", "--allow-empty", "-m", "own"],
  ["a", "git", "push", "-q", "origin", "main:refs/heads/holyagent/state"],
  ["a", "sync"],
  ["b", "git", "checkout", "-q", "--orphan", "other"],
  ["b", "git", "commit", "-q", "-m", "other"],
  ["b", "git", "push", "-q", "origin", "+other:refs/heads/holyagent/state"],
  ["a", "sync"],
]

const REMOTES: ReadonlyArray<Step> = [
  ["a", ...set("branch")],
  ["a", "make"],
  record("a", "x-1"),
  ["origin.git", "write", "hooks/pre-receive", "#!/bin/sh\necho not today >&2\nexit 1\n"],
  ["origin.git", "git", "config", "core.hooksPath", "hooks"],
  ["a", "sync"],
  ["origin.git", "write", "hooks/pre-receive", "#!/bin/sh\nexit 0\n"],
  ["a", "sync"],
  ["b", "git", "remote", "set-url", "origin", "@world/gone.git"],
  ["b", ...set("branch")],
  ["b", "sync"],
  ["b", "make"],
  ["b", "sync"],
  ["a", "git", "-C", TREE, "checkout", "-q", "--detach"],
  ["a", "sync"],
  ["a", "make"],
]

/** A record as a hand or an older version writes it, which no command would. */
const personal = (folder: string, name: string, text: string): Step => [
  folder,
  "write",
  `${TREE}/.holyagent/intents/${name}/intent.json`,
  `${JSON.stringify({ id: `intent-${name}`, objective: text }, null, 2)}\n`,
]

const FACTS: ReadonlyArray<Step> = [
  ["a", ...set("branch")],
  ["a", "make"],
  personal("a", "first", "See:\n@world/home/dev/other and /home/carolina/x"),
  ["a", "sync"],
  ["a", "sync"],
  record("a", "x-1"),
  personal("a", "second", "Ask carolina@mail.com, on C:\\new"),
  ["a", "git", "-C", TREE, "add", "."],
  ["a", "git", "-C", TREE, "commit", "-q", "-m", "one"],
  personal("a", "second", "Ask the maintainer"),
  ["a", "git", "-C", TREE, "commit", "-q", "-a", "-m", "two"],
  ["b", ...set("branch")],
  ["b", "sync"],
  record("b", "y-1"),
  ["b", "sync"],
  ["a", "sync"],
  ["b", "sync"],
]

test("a sync publishes no personal fact, in no commit", async () => {
  await compare(FACTS)
  const published = await git("origin.git", "log", "-p", "--format=%s", "holyagent/state").text()
  expect(published).toContain("~/dev/other and ~/x")
  expect(published).not.toMatch(/carolina|\/home\//)
}, 120_000)

test.each([
  ["both ways", SYNC],
  ["remotes that refuse", REMOTES],
] as const)(
  "a sync moves the same and is refused with the same words: %s",
  (_, steps) => compare(steps),
  120_000,
)
