# Review

How to review a pull request in this repository. `AGENTS.md` holds the rules the code follows; this file says what a review looks for and how it reports.

## What counts as a serious failure

Report these, and hold the PR until each is fixed or answered:

- Behavior that is wrong or incomplete for the case the PR claims to handle, an error path left unhandled, or existing behavior that breaks.
- A fix with no regression test that fails without it, or a test weakened, skipped or deleted to get green. When an existing test changes, the PR says why.
- A Bun-specific path in code that also runs on Node (the runtime layer in `packages/core/src/platform/`, the Pi bundle, the CLI) with no `*.node.test.ts` case that runs it on both runtimes.
- Runtime or CLI source that handles failures with try/catch, `new Promise`, Promise statics or async functions instead of Effect and tagged errors, or a data boundary decoded without Effect Schema and `onExcessProperty: "error"`.
- A change to a published skill or the instructions HolyAgent distributes that skips `packages/runtime/src/instructions/requirements/`, leaves a model family on the old behavior, or ships without the rebuilt plugin.
- A hand edit of something only a tool may write: the version outside the root `package.json`, `bun.lock` or `mise.lock`, a dependency pin, the routing data or the API price table.
- A workflow that runs untrusted input with write access, an external action not pinned to a full commit SHA, or `contents: write` given to a job that does not tag or release.
- A security problem: a secret in the tree, a token or credential reaching a log or a third party, a check that can be bypassed, or a write outside the place the code means to write.
- Process words in commit or PR text (agents, sessions, "the user") or a title outside the format in `AGENTS.md`.

## What to leave out

CI already runs the type check, lint, format check, the full test suite, the dependency-range, version, workflow-pin and commit-title tests, and the Windows, macOS and installer jobs. Do not repeat what they report; read their result instead.

## How to report

- Back every finding with a file and line, and with the input or trace that shows the failure. A finding without that proof is a question, not a blocker.
- Give at most five nits (naming, wording, a simpler form), marked as nits. They never hold the PR.
- On a re-review, read only what changed since the last reviewed head and the findings still open; do not reopen what was settled.
