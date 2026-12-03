import { Effect, Schema } from "effect"

import { StateIo } from "./errors.ts"

/**
 * Where a project keeps its Intent, Assignment and state records: `branch` on a branch of its own
 * in one shared worktree (for projects whose PRs stack), `work` in the work tree's `.holyagent/`,
 * committed with the work, or `local` in the same folder, kept out of git.
 */
export const StateMode = Schema.Literals(["branch", "work", "local"])
/** Where a project keeps its state records. */
export type StateMode = typeof StateMode.Type

/** The git config key of the clone that holds the mode. */
export const STATE_MODE_KEY = "holyagent.stateMode"

/** The git config key of the clone that holds the name of the state branch. */
export const STATE_BRANCH_KEY = "holyagent.stateBranch"

/**
 * Reads the text of a setting as a mode. Absent or blank is `undefined`: that layer chose none.
 * `where` names the place the text came from, for the error.
 */
export const parseStateMode = (
  value: string | undefined,
  where: string = `${STATE_MODE_KEY} in git config`,
) =>
  value === undefined || value.trim() === ""
    ? Effect.succeed(undefined)
    : Schema.decodeUnknownEffect(StateMode)(value.trim()).pipe(
        Effect.mapError(
          () =>
            new StateIo({
              path: STATE_MODE_KEY,
              cause: `"${value.trim()}" is not a state mode; set ${where} to branch, work or local`,
            }),
        ),
      )
