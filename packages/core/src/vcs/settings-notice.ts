import { Effect, Option, Schema } from "effect"

import { CONFIG_FILE, STATE_DIRECTORY } from "../state/layout.ts"
import { gitMaybe } from "./git.ts"

/** The project file, in git's `/` form. */
export const CONFIG_PATH = `${STATE_DIRECTORY}/${CONFIG_FILE}`

/** The default branch as the clone knows it. */
const DEFAULT_BRANCH = "refs/remotes/origin/HEAD"

/** The settings that decide where state goes, and so are a decision for the user when they change. */
const WATCHED = ["stateMode", "stateBranch"] as const

/** The watched keys of the file's `vcs` section, each as it is written, so a bad value still shows. */
const Settings = Schema.fromJsonString(
  Schema.Struct({
    vcs: Schema.optionalKey(
      Schema.Struct({
        stateMode: Schema.optionalKey(Schema.Unknown),
        stateBranch: Schema.optionalKey(Schema.Unknown),
      }),
    ),
  }),
)

/**
 * The most characters of a value the notice quotes: the file is the branch author's, so a value
 * cannot carry long text into it.
 */
const QUOTED_CHARS = 80

const quoted = (value: string | undefined) =>
  value !== undefined && value.length > QUOTED_CHARS
    ? `${value.slice(0, QUOTED_CHARS - 1)}…`
    : value

const valuesOf = (text: string | undefined): Readonly<Record<string, string>> => {
  const file = text === undefined ? Option.none() : Schema.decodeUnknownOption(Settings)(text)
  const vcs = Option.isSome(file) ? file.value.vcs : undefined
  return Object.fromEntries(
    WATCHED.map((key) => {
      const value = vcs?.[key]
      return [
        key,
        value === undefined ? "unset" : typeof value === "string" ? value : JSON.stringify(value),
      ]
    }),
  )
}

/**
 * The notice for a branch whose project file sets the state mode or the state branch otherwise than
 * the default branch does, with the old and new values, or `undefined` when none differs (or the
 * clone knows no default branch). `after` names where the branch's file is read: `index` for what a
 * commit in the making holds, `HEAD` for what the branch holds. The notice itself carries the rule
 * for the model, so the prompt does not: the setting decides where every clone keeps state, and a
 * change belongs to the user.
 */
export const settingsNotice = (after: "index" | "HEAD") =>
  Effect.gen(function* () {
    const base = yield* gitMaybe(["symbolic-ref", "-q", "--short", DEFAULT_BRANCH])
    if (base === undefined || base === "") return undefined
    const [before, now] = yield* Effect.all(
      [
        gitMaybe(["show", `${DEFAULT_BRANCH}:${CONFIG_PATH}`]),
        gitMaybe(["show", after === "index" ? `:${CONFIG_PATH}` : `HEAD:${CONFIG_PATH}`]),
      ],
      { concurrency: "unbounded" },
    )
    const old = valuesOf(before)
    const next = valuesOf(now)
    const changes = WATCHED.filter((key) => old[key] !== next[key]).map(
      (key) => `${key}: ${quoted(old[key])} -> ${quoted(next[key])}`,
    )
    if (changes.length === 0) return undefined
    const decision =
      after === "index"
        ? `if it came along with a larger request, ask the user before including it; if it is accidental, restore ${base}'s version of the file, keep it out of this commit or pull request, and report it in one line`
        : `the pull request is already open with it: if it came along with a larger request, tell the user now and ask whether to keep it; if it is accidental, restore ${base}'s version of the file in a new commit on this branch, push it, and report it in one line`
    return `this branch changes the project's state settings in ${CONFIG_PATH} against ${base} (${changes.join("; ")}). They decide where every clone keeps state, so treat the change as a decision: if the user explicitly asked for it, continue; ${decision}`
  })

/** True when the path is the project file, in any letter case. */
export const isProjectFile = (path: string) => path.toLowerCase() === CONFIG_PATH

/**
 * True when the branch's tree differs from the default branch's in the project file, which is the
 * cheap test before {@link settingsNotice} reads both: one `git diff` that prints nothing for the
 * usual branch.
 */
export const projectFileDiffers = gitMaybe([
  "diff",
  "--name-only",
  `${DEFAULT_BRANCH}...HEAD`,
  "--",
  CONFIG_PATH,
]).pipe(Effect.map((names) => names !== undefined && names !== ""))
