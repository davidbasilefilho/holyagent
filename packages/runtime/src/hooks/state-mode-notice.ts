import { type Context, intent } from "@holyagent/core"
import { fetchedStateBranch, readStateBranch, readStateMode } from "@holyagent/core/state/tree.ts"
import { Effect } from "effect"

type Env = Readonly<Record<string, string | undefined>>

/**
 * The line the SessionStart hook adds while no layer has chosen the project's state mode and the
 * project holds no Intent. It names the steps that need the record and the skill that makes the
 * choice, so the root loads it while the choice is still free; once a mode is chosen, or an Intent
 * exists, the hook says nothing. A clone of one branch does not know the state branch of its
 * origin, so the line also sends a request to continue earlier work to the skill, which asks the
 * remote.
 */
export const SESSION_STATE_MODE_NOTICE =
  "holyagent: this project's state mode is unset. Before the work's first commit, push, pull request or deploy, load the holyagent:state-mode skill and run `intent create`; a question or a read needs neither. Load the skill also when asked to continue earlier work: its records may be on a state branch of origin that this clone has not fetched."

/**
 * The line that follows {@link SESSION_STATE_MODE_NOTICE} when the clone knows a state branch on
 * its origin: the project chose that mode before, and its Intents can be brought in. It holds for a
 * repository of the user's only; in another one, state stays on the machine. In `branch` mode the
 * hook brings a branch the clone knows in itself, and {@link absentStateNotice} covers the rest.
 */
export const remoteStateNotice = (branch: string) =>
  `holyagent: origin already holds the state branch \`${branch}\`. In a repository the user controls, choose the mode \`branch\` and run \`state sync\` to bring in its Intents.`

/**
 * The line the SessionStart hook adds in `branch` mode while the clone holds no Intent and does not
 * know the state branch of its origin, as a fresh clone of one branch does not. The hook asks the
 * remote nothing, so it names the command that does.
 */
export const absentStateNotice = (branch: string) =>
  `holyagent: this clone holds no records, and has not fetched the state branch \`${branch}\`. Before work that may continue earlier work, run \`state sync\`: it brings in the Intents that origin holds, or says that there are none.`

/**
 * The line the SessionStart hook adds after a resume or a compaction while no Intent is in use: the
 * summary keeps only part of the work, and nothing else holds the rest.
 */
export const RESUMED_WITHOUT_INTENT_NOTICE =
  "holyagent: no Intent is in use, so only this conversation holds its work. If it made or will make a commit, push, pull request or deploy, create the Intent now, or run `intent use` for the open one that matches."

/**
 * The one line the result of `intent create` carries while no layer has chosen the project's state
 * mode and the created Intent is the project's only one. It names the same skill for a harness that
 * reaches the CLI without the session-start line, and says nothing once a mode is chosen.
 */
export const CREATE_STATE_MODE_NOTICE =
  "The state mode is unset. Load the state-mode skill to choose where state lives."

/**
 * Whether no layer has chosen the state mode of the project `cwd` is in, so that state stays local
 * by default (`holyagent-cli state mode` reports `source: unset`). False where the mode cannot be
 * read, outside a git repository included, because a notice that cannot be checked is not shown.
 * Reads git settings; writes nothing.
 */
export const stateModeUnset = (cwd: string, env: Env): Effect.Effect<boolean> =>
  readStateMode(cwd, env).pipe(
    Effect.map((view) => !view.configured),
    Effect.orElseSucceed(() => false),
  )

/**
 * The lines about the project's missing record for a session start with no Intent in use: after a
 * resume or a compaction (`resumed`), that nothing else holds the work; and, while the project
 * holds no Intent at all (`empty`), that the mode is unset, that origin has a state branch, or that
 * the clone has not fetched the one its `branch` mode uses. Undefined when there is nothing to say,
 * outside a git repository included. Reads git settings and refs of the clone; writes nothing and
 * asks the remote nothing.
 */
export const sessionRecordNotice = (
  cwd: string,
  env: Env,
  { empty, resumed }: { readonly empty: boolean; readonly resumed: boolean },
): Effect.Effect<string | undefined> =>
  Effect.gen(function* () {
    const { configured, mode } = yield* readStateMode(cwd, env)
    const unset = empty && !configured
    const known = empty && (unset || mode === "branch")
    const fetched = known ? yield* fetchedStateBranch(cwd, env) : undefined
    const absent =
      empty && mode === "branch" && fetched === undefined
        ? (yield* readStateBranch(cwd, env)).branch
        : undefined
    const lines = [
      ...(resumed ? [RESUMED_WITHOUT_INTENT_NOTICE] : []),
      ...(unset ? [SESSION_STATE_MODE_NOTICE] : []),
      ...(unset && fetched !== undefined ? [remoteStateNotice(fetched)] : []),
      ...(absent === undefined ? [] : [absentStateNotice(absent)]),
    ]
    return lines.length === 0 ? undefined : lines.join("\n\n")
  }).pipe(Effect.orElseSucceed(() => undefined))

/**
 * The line the result of `intent create` carries, or `undefined` when there is none: the state mode
 * is unset and the project's only Intent is the one just created. The CLI and the native tool of a
 * host that cannot show the session-start line share it. Reads git settings and the Intent list;
 * writes nothing.
 */
export const createStateModeNotice = (context: Context): Effect.Effect<string | undefined> =>
  Effect.gen(function* () {
    if (!(yield* stateModeUnset(context.cwd, context.env))) return undefined
    const only = yield* intent.list(context, {}).pipe(
      Effect.map((found) => found.intents.length <= 1),
      Effect.orElseSucceed(() => false),
    )
    return only ? CREATE_STATE_MODE_NOTICE : undefined
  })
