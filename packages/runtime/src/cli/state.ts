import { StateScope } from "@holyagent/core"
import { chooseStateMode } from "@holyagent/core/state/choose.ts"
import { syncState } from "@holyagent/core/state/sync.ts"
import { Effect } from "effect"

import { booleanFlag, choiceFlag, stringFlag } from "./args.ts"
import { coreCommand, USAGES } from "./core.ts"
import { Usage } from "./errors.ts"
import type { Command } from "./types.ts"
import { present } from "./views.ts"

const runStateMode = (call: Parameters<Command["run"]>[0]) => {
  if (!booleanFlag(call.args, "choose")) return coreCommand("state mode")(call)
  return Effect.gen(function* () {
    if (call.args.positionals[0] !== undefined)
      return yield* new Usage({
        message: "Pass either a state mode or --choose, not both",
        hint: `Usage: holyagent-cli ${USAGES.stateMode}`,
      })
    const rawScope = stringFlag(call.args, "scope")
    const scope =
      rawScope === undefined
        ? undefined
        : yield* choiceFlag(StateScope, "scope", rawScope, USAGES.stateMode)
    const choice = yield* chooseStateMode(call.cwd, call.env, scope).pipe(Effect.provide(call.vcs))
    if (choice.kind === "configured")
      return present({ ...choice.view, recorded: false, signal: choice.signal, next: choice.next })
    if (choice.kind === "record") {
      const recorded = yield* coreCommand("state mode")({
        ...call,
        args: { positionals: [choice.mode], flags: { scope: choice.scope } },
      })
      return present({
        ...(recorded as Record<string, unknown>),
        recorded: !("notPersisted" in (recorded as Record<string, unknown>)),
        signal: choice.signal,
        next: choice.next,
      })
    }
    const { kind: _kind, view, ...rest } = choice
    return present({ ...view, recorded: false, ...rest })
  })
}

/** The `state` commands. */
export const STATE_COMMANDS: ReadonlyArray<Command> = [
  {
    path: ["state", "mode"],
    usage: USAGES.stateMode,
    summary:
      "Show where the project keeps Intent, Assignment and state records, set it, or choose and record it from the repository's signals with --choose: branch (the holyagent/state branch, for projects whose PRs stack; created only by this choice), work (the work tree's .holyagent/, committed with the work) or local (the same folder, kept out of git)",
    notes: [
      "layers, first that names a mode wins: this clone's git config (holyagent.stateMode), your global git config under this project's entry (holyagent.<host>/<owner>/<repo>.stateMode), then vcs.stateMode in .holyagent/config.json as origin/HEAD holds it, never the checkout's copy; bare `state mode` discovers nothing, and when none names a mode the state stays local and nothing is created",
      "--choose inspects an unset repository in one call and records the mode when a signal settles it (unowned -> local, remote state branch -> branch, tracked .holyagent/ -> work); when the user already named a mode, run `state mode <mode>` directly. Otherwise it changes nothing, lists any CONTRIBUTING*, AGENTS.md or CLAUDE.md files to check for independent-PR wording, and returns what to ask",
      "a set writes your global git config for this project by default and this clone's with --scope clone (a repo with no origin falls back to clone under --choose unless --scope user was passed); the output says how to set the project file, which is a change to the default branch through a PR",
      "where git config cannot be written (a sandbox can make .git/config read-only), `local` still succeeds and the output carries one `notPersisted` line, since an unset project is local anyway; work and branch fail with StateConfigReadOnly (exit 3), because they need the record",
      "branch: every transition is committed on the state branch in one shared worktree, and `state sync` carries that branch to and from the remote; work: `vcs commit` stages the changed .holyagent/ files with the work; local: .holyagent/ is added to .git/info/exclude (not .gitignore), so no commit and no PR carries it",
      "the records go with the mode, at any time: onto branch, those of every work tree move to the state branch; away from it, they are copied into this work tree's .holyagent/ and the branch stays as it is, on the remote too. local is refused while git tracks .holyagent/ (use work). work and local switch freely",
    ],
    flags: { scope: "string", choose: "boolean" },
    renamedFlags: { clone: "--scope clone" },
    stateless: true,
    positionals: 1,
    optional: true,
    core: true,
    run: runStateMode,
  },
  {
    path: ["state", "branch"],
    usage: USAGES.stateBranch,
    summary:
      "Show the name of the state branch (default holyagent/state; used only in branch mode), or set it",
    notes: [
      "the name is stored like the mode: by default in your global git config under this project's entry (the normalized origin URL), with --scope clone in this clone's git config, and for everyone in .holyagent/config.json (vcs.stateBranch) on the default branch; the layers resolve in that order of precedence, clone first",
      "a change is refused while the project keeps its records on the current state branch: they are not moved",
    ],
    flags: { scope: "string" },
    renamedFlags: { clone: "--scope clone" },
    stateless: true,
    positionals: 1,
    optional: true,
    core: true,
    run: coreCommand("state branch"),
  },
  {
    path: ["state", "sync"],
    usage: "state sync",
    summary:
      "Carry the state branch to and from its remote: fetch it, bring the remote's commits in (fast-forward, else merge), then push what the remote lacks, and report what moved",
    notes: [
      "branch mode only: work mode commits the state with the work (push the work branch) and local mode keeps it out of git, so there the output says nothing is carried and the exit code is 0",
      "never forces: a rejected push, histories that cannot be merged, a missing origin or uncommitted changes outside the state records are refused with exit code 3 and a line that names the cause; a merge that conflicts is aborted, so the branch stays as it was",
      "a clone that has no state branch yet gets it from origin when origin has one; with neither, nothing is carried",
      "output: mode, branch, remote, pulled and pushed (commit counts), how (fast-forward, merge or checkout), head and a note saying what moved",
    ],
    flags: {},
    stateless: true,
    positionals: 0,
    run: (call) =>
      syncState(call.cwd, call.env).pipe(Effect.map((result) => present({ ...result }))),
  },
]
