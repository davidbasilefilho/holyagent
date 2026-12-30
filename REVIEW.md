# Review

Read this together with `AGENTS.md`, which holds the rules the code follows.

## What holds a pull request

Hold the pull request until each issue below is fixed or answered:

- Behavior is wrong or incomplete for the case the pull request claims to handle, or existing behavior breaks.
- A test is weakened, skipped, or deleted to get green, or changed without the reason in the pull request. A fix for a breakage that matters has no test that would show it again.
- Code that also runs on Node (`pkg/core/src/platform/`, the Pi bundle, or the CLI) has a path that only works on Bun without a `*.node.test.ts` case.
- Runtime or CLI code handles failures without Effect and tagged errors, or decodes outside data without Effect Schema and `onExcessProperty: "error"`.
- A change to distributed instructions is made in one integration and not in `pkg/runtime/src/instructions/shared/`, or is shipped without the rebuilt plugin.
- Anything that only a tool may write is edited by hand.
- A workflow runs untrusted input with write access, uses an outside action not pinned to a full commit SHA, or sets `contents: write` in a job that does not tag or release.
- There is a security problem: a secret in the tree, a credential that reaches a log or someone else, a check that can be bypassed, or a write outside the intended place.
- The text of a commit or pull request contains words about agents, sessions, or "the user".

## CI

CI runs types, lint, format, the full tests, versions, pins, titles, macOS, and the installers. Read those results and do not repeat them.

## Reporting

A finding must state a file and line along with the input or trace that shows the failure. Without that proof, it is a question and holds nothing.

Keep nits to at most five and mark them as nits. Nits never hold the pull request.

## Follow-up reviews

A second review reads only what changed since the last reviewed commit and the findings still open. What was settled stays settled.
