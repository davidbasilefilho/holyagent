import { useState } from "react"

import { useToasts } from "../components/ui/toast.tsx"
import { noteKey, scoreKey, starsToScore, statusKey } from "../shared/evaluation.ts"
import type { NoteRow, ScoreRow, StatusRow } from "../shared/evaluation.ts"
import { ALL_GROUPS } from "../shared/groups.ts"
import type { Versus } from "../shared/groups.ts"
import { WriteFailed } from "./api.ts"
import { useHuman } from "./hooks.ts"

/** Which criterion group of which vision of which run a write is about. */
export interface Target {
  /** The GitHub account id of the person writing. */
  readonly evaluator: string
  readonly round: string
  readonly condition: string
  readonly runId: string
  readonly vision: number
  /** The id of the group scored; a note is about the whole vision and names none. */
  readonly criterion: string
}

/** What a refusal means for the person, in the words of the interface. */
const explain = (error: unknown): string => {
  if (error instanceof WriteFailed) {
    if (error.reason === "signed-out")
      return "Sign in with GitHub to evaluate. The change was undone."
    if (error.reason === "not-collaborator")
      return "Only collaborators of the repository may evaluate. The change was undone."
    if (error.reason === "out-of-order")
      return "Criteria are scored in order, and an earlier one is not stored yet. The change was undone."
    if (error.reason === "incomplete")
      return "Every criterion of this vision must be scored first. The change was undone."
    if (error.reason === "auth-not-configured")
      return "GitHub sign-in is not set up on this deployment yet. The change was undone."
    if (error.reason === "cross-origin")
      return "The request did not come from this site. The change was undone."
    return `${error.message} The change was undone.`
  }
  return "The server could not be reached. The change was undone; try again when you are back online."
}

/**
 * The evaluator's writes. Each shows at once in the collections and is sent to the API; a refusal
 * rolls it back and says why in a toast, and `pending` counts the writes the server has not
 * answered yet so the page can say it is saving.
 */
export const useEvaluator = () => {
  const { collections } = useHuman()
  const toasts = useToasts()
  const [pending, setPending] = useState(0)

  const track = (settled: Promise<unknown>): void => {
    setPending((count) => count + 1)
    settled
      .catch((error: unknown) => toasts.add({ title: "Not saved", description: explain(error) }))
      .finally(() => setPending((count) => count - 1))
  }

  /** Gives a group its stars, keeping its comparison; `writer` is the login it is recorded under. */
  const setStars = (target: Target, stars: number, writer: string): void => {
    const score = starsToScore(stars)
    if (score === undefined) return
    const id = scoreKey(
      target.evaluator,
      target.round,
      target.condition,
      target.vision,
      target.criterion,
    )
    const existing = collections.humanScores.get(id)
    if (existing !== undefined && existing.score === score) return
    const row: ScoreRow = { ...target, id, score, writer, updatedAt: Date.now() }
    const transaction =
      existing === undefined
        ? collections.humanScores.insert(row)
        : collections.humanScores.update(id, (draft) => {
            draft.score = score
            draft.updatedAt = row.updatedAt
          })
    track(transaction.when("settled"))
  }

  /**
   * Sets how a group compares with the baseline's vision. The group needs its stars first: the
   * comparison belongs to the score row, so without one nothing is written.
   */
  const setVersus = (target: Target, versus: Versus, writer: string): void => {
    const id = scoreKey(
      target.evaluator,
      target.round,
      target.condition,
      target.vision,
      target.criterion,
    )
    const existing = collections.humanScores.get(id)
    if (existing === undefined || existing.versus === versus) return
    const updatedAt = Date.now()
    track(
      collections.humanScores
        .update(id, (draft) => {
          draft.versus = versus
          draft.writer = writer
          draft.updatedAt = updatedAt
        })
        .when("settled"),
    )
  }

  const clearStars = (id: string): void => {
    if (collections.humanScores.get(id) === undefined) return
    track(collections.humanScores.delete(id).when("settled"))
  }

  /** Adds a note to a vision; it counts for every group. */
  const addNote = (
    target: Omit<Target, "criterion">,
    noteId: string,
    fields: Omit<NoteRow, keyof Target | "id" | "noteId" | "createdAt" | "updatedAt">,
  ): void => {
    const now = Date.now()
    const row: NoteRow = {
      ...target,
      ...fields,
      criterion: ALL_GROUPS,
      noteId,
      id: noteKey(target.evaluator, target.round, target.condition, target.vision, noteId),
      createdAt: now,
      updatedAt: now,
    }
    track(collections.humanNotes.insert(row).when("settled"))
  }

  /** Changes the words of a saved note; what it is about and where it sits stay as saved. */
  const editNote = (id: string, note: string): void => {
    const existing = collections.humanNotes.get(id)
    if (existing === undefined || existing.note === note) return
    const updatedAt = Date.now()
    track(
      collections.humanNotes
        .update(id, (draft) => {
          draft.note = note
          draft.updatedAt = updatedAt
        })
        .when("settled"),
    )
  }

  const removeNote = (id: string): void => {
    if (collections.humanNotes.get(id) === undefined) return
    track(collections.humanNotes.delete(id).when("settled"))
  }

  /** Marks a vision to look at again, or takes the mark off. */
  const setRevisit = (target: Omit<Target, "criterion">, on: boolean): void => {
    const id = statusKey(target.evaluator, target.round, target.condition, target.vision)
    const existing = collections.humanStatuses.get(id)
    if (!on) {
      if (existing === undefined) return
      track(collections.humanStatuses.delete(id).when("settled"))
      return
    }
    const row: StatusRow = { ...target, id, status: "revisit", updatedAt: Date.now() }
    track(
      (existing === undefined
        ? collections.humanStatuses.insert(row)
        : collections.humanStatuses.update(id, (draft) => {
            draft.status = "revisit"
            draft.updatedAt = row.updatedAt
          })
      ).when("settled"),
    )
  }

  return { setStars, setVersus, clearStars, addNote, editNote, removeNote, setRevisit, pending }
}
