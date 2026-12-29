import { keepsVersionsSmall } from "@holyagent/core/api/intent.ts"
import { readStateBranch } from "@holyagent/core/state/tree.ts"
import { waitingBranches } from "@holyagent/core/vcs/waiting-branches.ts"
import { Effect } from "effect"

import type { Call } from "../cli/types.ts"

/** The line about the branches, with their names in the place of `<branches>`. */
const WAITING_BRANCHES =
  "Branches older than a day have not reached the main line: <branches>. Finish and publish them, or tell the person why they are waiting."

/** How many branches the line names; the rest are counted. */
const NAMED = 5

/**
 * The line of a session start about the branches whose work waits, where the person keeps versions
 * small (`intents.smallVersions`); undefined when there are none, or where they do not.
 */
export const waitingBranchesNotice = (
  call: Pick<Call, "cwd" | "env" | "vcs">,
): Effect.Effect<string | undefined> =>
  Effect.gen(function* () {
    if (!(yield* keepsVersionsSmall(call.env))) return undefined
    const { branch } = yield* readStateBranch(call.cwd, call.env)
    const names = yield* waitingBranches(branch).pipe(Effect.provide(call.vcs))
    if (names.length === 0) return undefined
    const rest = names.length - NAMED
    const shown = `${names.slice(0, NAMED).join(", ")}${rest > 0 ? ` and ${rest} more` : ""}`
    return WAITING_BRANCHES.replace("<branches>", () => shown)
  }).pipe(Effect.orElseSucceed(() => undefined))
