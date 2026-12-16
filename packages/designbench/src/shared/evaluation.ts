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
 * The key of one star rating, safe in a URL path segment: it locates the criterion of a vision of a
 * run, per evaluator.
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
  readonly evaluator: string
  readonly round: string
  readonly condition: string
  readonly runId: string
  readonly vision: number
  readonly criterion: string
  readonly score: number
  readonly updatedAt: number
}

/** A box on a capture, in pixels of the capture at the one width the note names. */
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
  readonly widths?: ReadonlyArray<number>
  readonly region?: Region
  readonly selector?: string
  readonly pattern?: string
  readonly about?: Reply
  readonly createdAt: number
  readonly updatedAt: number
}

/** What `GET /api/session` tells the page about who is looking. */
export interface SessionInfo {
  readonly configured: boolean
  readonly allowedLogin: string
  readonly user: {
    readonly name: string
    readonly login: string | null
    readonly image: string | null
  } | null
  readonly canEvaluate: boolean
}
