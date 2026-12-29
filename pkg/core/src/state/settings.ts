import { Effect, Schema } from "effect"

import { StateIo } from "./errors.ts"
import { CONFIG_FILE, STATE_DIRECTORY } from "./layout.ts"
import { parseStateMode, STATE_BRANCH_KEY, STATE_MODE_KEY, type StateMode } from "./mode.ts"

/** Runs `git <args>` in the repository; the state tree and the `vcs` commands each have their own. */
export type GitRun<E, R> = (
  args: ReadonlyArray<string>,
) => Effect.Effect<{ readonly code: number; readonly stdout: string }, E, R>

/** The layer that supplied a setting: this clone, the user's project entry, the project file. */
export type SettingSource = "clone" | "user" | "project" | "unset"

/** The state settings after the layers were read, each with the layer that supplied it. */
export interface ResolvedSettings {
  /** `undefined` when no layer names a mode: the project has not chosen yet. */
  readonly mode: StateMode | undefined
  readonly modeSource: SettingSource
  /** The raw name of the state branch, `undefined` for the default; not yet checked as a ref name. */
  readonly branch: string | undefined
  readonly branchSource: SettingSource
}

/** The ref and path of the project file on the default branch, which is the only copy read. */
const PROJECT_FILE = `refs/remotes/origin/HEAD:${STATE_DIRECTORY}/${CONFIG_FILE}`

/** Where the project file is named in messages. */
const PROJECT_FILE_NAME = `${STATE_DIRECTORY}/${CONFIG_FILE} on origin/HEAD`

/**
 * The `vcs` keys the project file may set. Other keys are the config loader's to check; only these
 * two decide where state goes, so only they are decoded here.
 */
const ProjectFile = Schema.fromJsonString(
  Schema.Struct({
    vcs: Schema.optionalKey(
      Schema.Struct({
        stateMode: Schema.optionalKey(Schema.String),
        stateBranch: Schema.optionalKey(Schema.String),
      }),
    ),
  }),
)

/**
 * The entries of `git config -z --get-regexp` as lower-cased key to value; the last definition of a
 * key wins, as it does for `--get`.
 */
const entries = (stdout: string) => {
  const found = new Map<string, string>()
  for (const item of stdout.split("\0")) {
    if (item === "") continue
    const at = item.indexOf("\n")
    found.set((at < 0 ? item : item.slice(0, at)).toLowerCase(), at < 0 ? "" : item.slice(at + 1))
  }
  return found
}

/**
 * The remote URL as the key of the project's user-wide entry: host and path in lower case without
 * user name, port, `.git` or surrounding slashes, so `git@github.com:Org/Repo.git` and
 * `https://github.com/org/repo` name the same project. A local path stays a path.
 */
export const projectEntry = (url: string): string => {
  const text = url.trim().replace(/\\/g, "/")
  const scheme = /^[a-z][a-z0-9+.-]*:\/\/(?:[^/@]*@)?([^/:]*)(?::\d*)?(\/.*)?$/i.exec(text)
  const scp = /^(?:[^/@:]+@)?([^/:]+):(?!\/\/)(.*)$/.exec(text)
  const drive = /^[a-z]:\//i.test(text)
  const joined =
    scheme !== null
      ? `${scheme[1] ?? ""}/${scheme[2] ?? ""}`
      : scp !== null && !drive
        ? `${scp[1] ?? ""}/${scp[2] ?? ""}`
        : text
  return joined
    .replace(/\/+/g, "/")
    .replace(/^\/+|\/+$/g, "")
    .replace(/\.git$/i, "")
    .toLowerCase()
}

/** The git config key of the user's entry for a project: `holyagent.<entry>.<setting>`. */
export const userKey = (entry: string, setting: "stateMode" | "stateBranch") =>
  `holyagent.${entry}.${setting}`

/** The normalized origin URL (see {@link projectEntry}), `undefined` without an origin. */
export const originEntry = <E, R>(run: GitRun<E, R>) =>
  run(["remote", "get-url", "origin"]).pipe(
    Effect.map((ran) => {
      const entry = ran.code === 0 ? projectEntry(ran.stdout) : ""
      return entry === "" ? undefined : entry
    }),
  )

/** The user's entries of `git config --global`, by lower-cased key. */
const userEntries = <E, R>(run: GitRun<E, R>) =>
  run(["config", "--global", "-z", "--get-regexp", "^holyagent\\..+\\.state(mode|branch)$"]).pipe(
    Effect.map((ran) => (ran.code === 0 ? entries(ran.stdout) : new Map<string, string>())),
  )

/**
 * The effect, or with `lenient` its failure read as no value: what a write to this clone's own
 * settings, which outrank the layers it skips over, does not depend on.
 */
export const orNone = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  lenient: boolean,
): Effect.Effect<A | undefined, E, R> =>
  lenient ? effect.pipe(Effect.orElseSucceed(() => undefined)) : effect

/**
 * The two settings the project file names on the default branch; absent is none, and unreadable is
 * an error unless `lenient`, which reads it as none.
 */
const projectValues = <E, R>(run: GitRun<E, R>, lenient: boolean) =>
  run(["show", PROJECT_FILE]).pipe(
    Effect.flatMap((ran) =>
      ran.code !== 0
        ? Effect.succeed(undefined)
        : orNone(
            Schema.decodeUnknownEffect(ProjectFile)(ran.stdout).pipe(
              Effect.map((file) => file.vcs ?? {}),
              Effect.mapError(
                (error) =>
                  new StateIo({
                    path: PROJECT_FILE_NAME,
                    cause: `it cannot be read for the state settings (${error.message}); fix it on the default branch`,
                  }),
              ),
            ),
            lenient,
          ),
    ),
  )

const trimmed = (value: string | undefined) => {
  const text = value?.trim() ?? ""
  return text === "" ? undefined : text
}

/**
 * Resolves the state settings by layer, the first that names one winning, each setting on its own:
 * this clone's git config (`holyagent.stateMode`, `holyagent.stateBranch`), then the user's global
 * git config under the project's entry (`holyagent.<host>/<owner>/<repo>.stateMode`), then the
 * project file `.holyagent/config.json` as the default branch holds it on `origin/HEAD`, never the
 * checkout's copy, so a branch cannot change where state goes for the others. Nothing is
 * discovered: a project with no layer has not chosen. The user layer is read only when the clone
 * leaves a setting that matters open (the branch name matters only in `branch` mode), and the
 * project file only when the clone and user layers leave one of the two open, so a project whose
 * user entry decides both never reads it. With `lenient`, a project file that cannot be used (not
 * valid, or naming no valid mode) counts as naming nothing: a write to this clone's own settings,
 * which outrank it, must still work to put the settings right.
 */
export const resolveSettings = <E, R>(run: GitRun<E, R>, lenient: boolean = false) =>
  Effect.gen(function* () {
    const local = entries(
      (yield* run(["config", "--local", "-z", "--get-regexp", "^holyagent\\.state(mode|branch)$"]))
        .stdout,
    )
    let mode = yield* parseStateMode(local.get(STATE_MODE_KEY.toLowerCase()))
    let modeSource: SettingSource = mode === undefined ? "unset" : "clone"
    let branch = trimmed(local.get(STATE_BRANCH_KEY.toLowerCase()))
    let branchSource: SettingSource = branch === undefined ? "unset" : "clone"
    if (mode === undefined || (mode === "branch" && branch === undefined)) {
      const [entry, user] = yield* Effect.all([originEntry(run), userEntries(run)], {
        concurrency: "unbounded",
      })
      const own = (setting: "stateMode" | "stateBranch") =>
        entry === undefined ? undefined : user.get(userKey(entry, setting).toLowerCase())
      if (mode === undefined) {
        mode = yield* parseStateMode(
          own("stateMode"),
          `${entry === undefined ? "" : userKey(entry, "stateMode")} in the global git config`,
        )
        if (mode !== undefined) modeSource = "user"
      }
      if (branch === undefined) {
        branch = trimmed(own("stateBranch"))
        if (branch !== undefined) branchSource = "user"
      }
      if (mode === undefined || branch === undefined) {
        const project = yield* projectValues(run, lenient)
        if (mode === undefined) {
          mode = yield* orNone(parseStateMode(project?.stateMode, PROJECT_FILE_NAME), lenient)
          if (mode !== undefined) modeSource = "project"
        }
        if (branch === undefined) {
          branch = trimmed(project?.stateBranch)
          if (branch !== undefined) branchSource = "project"
        }
      }
    }
    return { mode, modeSource, branch, branchSource } satisfies ResolvedSettings
  })
