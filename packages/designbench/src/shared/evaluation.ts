import { GROUP_IDS, HUMAN_GROUP_IDS } from "./groups.ts"
import type { Versus } from "./groups.ts"
import { MAX_SCORE } from "./rubric.ts"

/** The most stars a person gives one criterion; each star is a fifth of the 0 to 1000 scale. */
export const MAX_STARS = 5

/**
 * The 0 to 1000 score of a star rating from 0 to 5 in half stars, or `undefined` for anything that
 * is not such a rating. Same rule as `starsToScore` in `scripts/benchmark/scores.ts` (a test keeps
 * the two equal), kept here so the browser does not load the Effect schemas.
 */
export const starsToScore = (stars: number): number | undefined =>
  Number.isInteger(stars * 2) && stars >= 0 && stars <= MAX_STARS
    ? (stars * MAX_SCORE) / MAX_STARS
    : undefined

/** The star rating, in half stars, closest to a 0 to 1000 score. */
export const scoreToStars = (score: number): number =>
  Math.round((score / MAX_SCORE) * MAX_STARS * 2) / 2

/**
 * The key of one star rating, safe in a URL path segment: it locates the criterion group of a
 * vision of a run, per evaluator (the criterion, for a rating saved before groups). The evaluator
 * is the immutable GitHub account id, never the login, which can be renamed and taken by someone
 * else.
 */
export const scoreKey = (
  evaluator: string,
  round: string,
  condition: string,
  vision: number,
  criterion: string,
): string => `${evaluator}:${round}:${condition}:${vision}:${criterion}`

/** The key of one element note: its stable name within a vision of a run, per evaluator. */
export const noteKey = (
  evaluator: string,
  round: string,
  condition: string,
  vision: number,
  noteId: string,
): string => `${evaluator}:${round}:${condition}:${vision}:note-${noteId}`

/** A score row as the API serves it and the evaluator collection stores it. */
export interface ScoreRow {
  readonly id: string
  /** The GitHub account id the score belongs to. */
  readonly evaluator: string
  /** The login that account wrote the score under. */
  readonly writer: string
  readonly round: string
  readonly condition: string
  readonly runId: string
  readonly vision: number
  /** The id of the group scored, or of the criterion for a score saved before groups. */
  readonly criterion: string
  readonly score: number
  /** How the vision compares with the baseline's of the same number; absent until chosen. */
  readonly versus?: Versus
  readonly updatedAt: number
}

/** A box on a capture, in pixels of the capture at the one width or size the note names. */
export interface Region {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** What a note answers in the judge's critique: one point by id, or the line on one criterion. */
export interface Reply {
  readonly evaluator: string
  readonly noteId?: string
  readonly criterion?: string
  readonly quote?: string
}

/** A note row as the API serves it and the evaluator collection stores it. */
export interface NoteRow {
  readonly id: string
  readonly noteId: string
  readonly evaluator: string
  readonly round: string
  readonly condition: string
  readonly runId: string
  readonly vision: number
  readonly criterion: string
  readonly element: string
  readonly note: string
  /** The web widths in pixels the note is about; absent means every width. */
  readonly widths?: ReadonlyArray<number>
  /** The terminal sizes, as `80x24`, the note is about; absent means every size. */
  readonly sizes?: ReadonlyArray<string>
  readonly region?: Region
  readonly selector?: string
  readonly pattern?: string
  readonly about?: Reply
  readonly createdAt: number
  readonly updatedAt: number
}

/** The key of an evaluator's status for one vision of one run. */
export const statusKey = (
  evaluator: string,
  round: string,
  condition: string,
  vision: number,
): string => `${evaluator}:${round}:${condition}:${vision}:status`

/** A status an evaluator sets: evaluated (every criterion scored) or needs another look. */
export const STORED_STATUSES = ["done", "revisit"] as const

/** One stored status. */
export type StoredStatus = (typeof STORED_STATUSES)[number]

/**
 * Where one vision of one run stands for an evaluator: nothing scored yet, some criteria scored,
 * marked evaluated, or marked to look at again.
 */
export type VisionStatus = "todo" | "in-progress" | StoredStatus

/** Every status, in the order the evaluate list offers them as filters. */
export const VISION_STATUSES: ReadonlyArray<VisionStatus> = [
  "todo",
  "in-progress",
  "revisit",
  "done",
]

/** A status row as the API serves it and the status collection stores it. */
export interface StatusRow {
  readonly id: string
  readonly evaluator: string
  readonly round: string
  readonly condition: string
  readonly runId: string
  readonly vision: number
  readonly status: StoredStatus
  readonly updatedAt: number
}

/** The groups of one vision a person has scored, and the first one still to score. */
export interface Progress {
  readonly scored: ReadonlySet<string>
  /** The index in {@link HUMAN_GROUP_IDS} of the first unscored group; the count when complete. */
  readonly next: number
  readonly complete: boolean
}

/**
 * The progress of one vision from the groups the evaluator has scored in it. Only the groups a
 * person scores count, so a score saved under a judge-only group, as the Brief once was, changes
 * neither the next group nor completeness.
 */
export const progressOf = (groups: Iterable<string>): Progress => {
  const scored = new Set(groups)
  const found = HUMAN_GROUP_IDS.findIndex((id) => !scored.has(id))
  const next = found === -1 ? HUMAN_GROUP_IDS.length : found
  return { scored, next, complete: next === HUMAN_GROUP_IDS.length }
}

/**
 * The groups a set of score rows counts as scored: a group is scored once it has its stars and its
 * comparison with the baseline. A criterion score saved before groups, or one under a group only
 * the judge scores, counts for nothing here.
 */
export const scoredGroups = (
  rows: Iterable<Pick<ScoreRow, "criterion" | "versus">>,
): Array<string> =>
  [...rows]
    .filter((row) => row.versus !== undefined && HUMAN_GROUP_IDS.some((id) => id === row.criterion))
    .map((row) => row.criterion)

/**
 * Whether a group may be scored now: every group before it is scored. Groups are scored in order,
 * so none is skipped; going back to one already scored is always allowed.
 */
export const mayScore = (group: string, scored: ReadonlySet<string>): boolean => {
  const index = GROUP_IDS.findIndex((id) => id === group)
  return index >= 0 && GROUP_IDS.slice(0, index).every((id) => scored.has(id))
}

/**
 * The status a vision shows. A vision marked to look at again shows that; otherwise its scores say
 * it: evaluated once every group a person scores is scored, so nobody has to mark it, in progress
 * after the first, still to evaluate before.
 */
export const statusOf = (progress: Progress, stored: StoredStatus | undefined): VisionStatus =>
  stored === "revisit"
    ? "revisit"
    : progress.complete
      ? "done"
      : progress.scored.size === 0
        ? "todo"
        : "in-progress"

/** What the account behind a session may do. */
export type Role = "maintainer" | "collaborator" | "reader"

/**
 * The rule that applies while the Worker names no minimum permission: `push`, except on a
 * repository an organization owns, where GitHub has the `maintain` role and the Worker asks for
 * it.
 */
export const AUTOMATIC_RULE = "push (maintain if an organization owns the repository)"

/** What `GET /api/session` tells the page about who is looking. */
export interface SessionInfo {
  readonly configured: boolean
  /** The maintainer's login, whose evaluation a reader sees. */
  readonly allowedLogin: string
  /** The maintainer's GitHub account id, which keys the evaluation a reader sees. */
  readonly allowedGithubId: string
  /** The repository whose collaborators may evaluate, as `owner/name`. */
  readonly repository: string
  /**
   * The rule for the lowest repository permission that evaluates: the one the Worker names, else
   * {@link AUTOMATIC_RULE}.
   */
  readonly minPermission: string
  readonly user: {
    readonly name: string
    readonly login: string | null
    /** The GitHub account id, which keys the rows the user writes. */
    readonly githubId: string | null
    readonly image: string | null
  } | null
  readonly role: Role
  readonly canEvaluate: boolean
}
