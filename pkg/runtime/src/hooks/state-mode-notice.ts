import { type Context, intent } from "@holyagent/core"
import { fetchedStateBranch, readStateBranch, readStateMode } from "@holyagent/core/state/tree.ts"
import { Effect } from "effect"

type Env = Readonly<Record<string, string | undefined>>

/**
 * The line while no layer has chosen the project's state mode and the project holds no Intent: the
 * SessionStart hook adds it, and the result of `intent create` carries it for a harness that
 * reaches the CLI without that hook. It names the skill that makes the choice, so it loads while
 * the choice is still free.
 */
export const STATE_MODE_NOTICE =
  "State mode is unset. Open `project-records` before creating an Intent."

/** The line that takes the place of {@link STATE_MODE_NOTICE} when the clone knows a state branch. */
export const remoteStateNotice = (branch: string) =>
  `\`origin\` already has state branch \`${branch}\`. Open \`project-records\` to adopt it.`

/**
 * The line in `branch` mode while the clone holds no Intent and does not know the state branch of
 * its origin, as a fresh clone of one branch does not. The hook asks the remote nothing, so it
 * names the command that does.
 */
export const absentStateNotice = (branch: string) =>
  `State branch \`${branch}\` is not fetched locally. Run \`holyagent-cli state sync\`.`

/** The line after a resume or a compaction while no Intent is in use. */
export const RESUMED_WITHOUT_INTENT_NOTICE =
  "Session resumed with no active Intent. Run `holyagent-cli status` if ongoing work exists."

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
 * resume or a compaction (`resumed`), that none is in use; and, while the project holds no Intent
 * at all (`empty`), that the mode is unset, that origin has a state branch, or that the clone has
 * not fetched the one its `branch` mode uses. Undefined when there is nothing to say, outside a git
 * repository included. Reads git settings and refs of the clone; writes nothing and asks the remote
 * nothing.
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
      ...(unset ? [fetched === undefined ? STATE_MODE_NOTICE : remoteStateNotice(fetched)] : []),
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
    return only ? STATE_MODE_NOTICE : undefined
  })
