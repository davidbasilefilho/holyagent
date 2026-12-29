import { useLiveQuery } from "@tanstack/react-db"
import { useQuery } from "@tanstack/react-query"
import { useEffect } from "react"

import { AUTOMATIC_RULE } from "../shared/evaluation.ts"
import type { SessionInfo } from "../shared/evaluation.ts"
import { markVisited } from "./client.ts"
import { useDb } from "./provider.tsx"

/**
 * The rows of every collection the pages read, whether each has its first rows, and whether one
 * could not get them.
 */
export const useBenchmark = () => {
  const { collections } = useDb()
  const rounds = useLiveQuery(() => collections.rounds)
  const runs = useLiveQuery(() => collections.runs)
  const judgeScores = useLiveQuery(() => collections.judgeScores)
  const judgeNotes = useLiveQuery(() => collections.judgeNotes)
  const ready = rounds.isReady && runs.isReady && judgeScores.isReady && judgeNotes.isReady
  useEffect(() => {
    if (ready) markVisited()
  }, [ready])
  return {
    ready,
    failed:
      rounds.isLoadingError ||
      runs.isLoadingError ||
      judgeScores.isLoadingError ||
      judgeNotes.isLoadingError,
    rounds: rounds.data ?? [],
    runs: runs.data ?? [],
    judgeScores: judgeScores.data ?? [],
    judgeNotes: judgeNotes.data ?? [],
  }
}

/**
 * The evaluators' scores, notes and statuses, which are written through the API with optimistic
 * updates and kept live for every viewer.
 */
export const useHuman = () => {
  const { collections } = useDb()
  const scores = useLiveQuery(() => collections.humanScores)
  const notes = useLiveQuery(() => collections.humanNotes)
  const statuses = useLiveQuery(() => collections.humanStatuses)
  return {
    ready: scores.isReady && notes.isReady && statuses.isReady,
    scores: scores.data ?? [],
    notes: notes.data ?? [],
    statuses: statuses.data ?? [],
    collections,
  }
}

const SIGNED_OUT: SessionInfo = {
  configured: false,
  allowedLogin: "",
  allowedGithubId: "",
  repository: "",
  minPermission: AUTOMATIC_RULE,
  user: null,
  role: "reader",
  canEvaluate: false,
}

/** Who is looking: whether sign-in is set up, who signed in and whether they may evaluate. */
export const useSession = (): SessionInfo => {
  const { api } = useDb()
  const query = useQuery({
    queryKey: ["designbench", "session"],
    queryFn: api.session,
    staleTime: 30_000,
  })
  return query.data ?? SIGNED_OUT
}
