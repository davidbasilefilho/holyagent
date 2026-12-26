import { join } from "node:path"

import { type RoleTask, routeFor } from "../domain/route.ts"
import { recordName } from "../domain/slug.ts"

/** The versioned state folder at the project root. */
export const STATE_DIRECTORY = ".holyagent"

/** The project's settings in the state folder: not state, so tracking them says nothing about it. */
export const CONFIG_FILE = "config.json"

/**
 * Pathspec of the state folder without the project's settings: what git tracking makes
 * `.holyagent/` tracked state. Pass it after `--` to `git ls-files` or `git status`, without
 * literal pathspecs.
 */
export const TRACKED_STATE_PATHSPEC: ReadonlyArray<string> = [
  STATE_DIRECTORY,
  `:(exclude)${STATE_DIRECTORY}/${CONFIG_FILE}`,
]

/** The state folder of a project. */
export const stateDirectory = (root: string): string => join(root, STATE_DIRECTORY)

/** A kind of record with a folder or file name of its own. */
export type RecordKind = "intent" | "assignment" | "branch" | "pull"

/**
 * An id without its kind prefix (`intent-0mg8k2x1a-7f3q` is `0mg8k2x1a-7f3q`), as it appears in a
 * record's folder or file name: the folder (`intents/`, `branches/`) or the file's role prefix
 * already names the kind, so repeating it only lengthens every path. The id inside the record and
 * in every command stays whole.
 */
export const shortId = (kind: RecordKind, id: string): string =>
  id.startsWith(`${kind}-`) ? id.slice(kind.length + 1) : id

/** The folder of an Intent: `intents/<slug>-<id without intent->`. */
export const intentFolder = (
  directory: string,
  intent: { readonly slug: string; readonly id: string },
): string => join(directory, "intents", recordName(intent.slug, shortId("intent", intent.id)))

/** The folder an Intent had before names dropped the kind: `intents/<slug>-<id>`. */
export const legacyIntentFolder = (
  directory: string,
  intent: { readonly slug: string; readonly id: string },
): string => join(directory, "intents", recordName(intent.slug, intent.id))

/** The file of an Intent: `intent.json` in its folder. */
export const intentFile = (
  directory: string,
  intent: { readonly slug: string; readonly id: string },
): string => join(intentFolder(directory, intent), "intent.json")

/**
 * The file of an Assignment: `assignments/<role-task>-<slug>-<id without assignment->.json` in the
 * folder of its Intent, where the role task is the agent name, as in `worker-implementation`.
 */
export const assignmentFile = (
  intentFolderPath: string,
  assignment: { readonly roleTask: RoleTask; readonly slug: string; readonly id: string },
): string =>
  join(
    intentFolderPath,
    "assignments",
    `${routeFor(assignment.roleTask).agent}-${recordName(assignment.slug, shortId("assignment", assignment.id))}.json`,
  )

/** The file an Assignment had before names dropped the kind: `<role-task>-<slug>-<id>.json`. */
export const legacyAssignmentFile = (
  intentFolderPath: string,
  assignment: { readonly roleTask: RoleTask; readonly slug: string; readonly id: string },
): string =>
  join(
    intentFolderPath,
    "assignments",
    `${routeFor(assignment.roleTask).agent}-${recordName(assignment.slug, assignment.id)}.json`,
  )

/** The file of a branch record: `branches/<id without branch->.json` in the folder of its Intent. */
export const branchFile = (intentFolderPath: string, record: { readonly id: string }): string =>
  join(intentFolderPath, "branches", `${shortId("branch", record.id)}.json`)

/** The file a branch record had before names dropped the kind: `branches/<id>.json`. */
export const legacyBranchFile = (
  intentFolderPath: string,
  record: { readonly id: string },
): string => join(intentFolderPath, "branches", `${record.id}.json`)

/** The file of a pull request record: `pulls/<id without pull->.json` in the folder of its Intent. */
export const pullFile = (intentFolderPath: string, record: { readonly id: string }): string =>
  join(intentFolderPath, "pulls", `${shortId("pull", record.id)}.json`)

/** The file a pull request record had before names dropped the kind: `pulls/<id>.json`. */
export const legacyPullFile = (intentFolderPath: string, record: { readonly id: string }): string =>
  join(intentFolderPath, "pulls", `${record.id}.json`)

/** The folder of the saved hillclimbs: `hillclimbs/` in the state folder. */
export const hillclimbsFolder = (directory: string): string => join(directory, "hillclimbs")

/** The file of a saved hillclimb: `hillclimbs/<name>.json`. */
export const hillclimbFile = (directory: string, name: string): string =>
  join(hillclimbsFolder(directory), `${name}.json`)

/** A per-clone file. Everything under `local/` stays out of version control. */
export const localFile = (directory: string, name: string): string => join(directory, "local", name)
