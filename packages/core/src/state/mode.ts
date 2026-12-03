import { Effect, Schema } from "effect"

import { StateIo } from "./errors.ts"

/**
 * Where a clone keeps its Intent, Assignment and state records: `branch` on a branch of its own in
 * one shared worktree (for projects whose PRs stack), `work` in the work tree's `.holyagent/`,
 * committed with the work, or `local` in the same folder, kept out of git.
 */
export const StateMode = Schema.Literals(["branch", "work", "local"])
/** Where a clone keeps its state records. */
export type StateMode = typeof StateMode.Type

/**
 * The git config key that holds the mode. Only git config does: the files of the repository are
 * content another person may have written, and a mode they name would decide where the commands
 * write and what they commit.
 */
export const STATE_MODE_KEY = "holyagent.stateMode"

/**
 * Reads the text of the config key as a mode. Absent or blank is `undefined`: the clone chose none,
 * which keeps state local until the clone already has the state branch, since creating and pushing
 * that branch is the user's choice (`holyagent-cli state mode branch`).
 */
export const parseStateMode = (value: string | undefined) =>
  value === undefined || value.trim() === ""
    ? Effect.succeed(undefined)
    : Schema.decodeUnknownEffect(StateMode)(value.trim()).pipe(
        Effect.mapError(
          () =>
            new StateIo({
              path: STATE_MODE_KEY,
              cause: `"${value.trim()}" is not a state mode; set ${STATE_MODE_KEY} in git config to branch, work or local`,
            }),
        ),
      )
