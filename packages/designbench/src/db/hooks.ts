import { useLiveQuery } from "@tanstack/react-db"
import { useQuery } from "@tanstack/react-query"
import { useEffect } from "react"

import type { SessionInfo } from "../shared/evaluation.ts"
import { markVisited } from "./client.ts"
import { useDb } from "./provider.tsx"

/** The rows of every collection the pages read, with whether each has its first rows. */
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
    rounds: rounds.data ?? [],
    runs: runs.data ?? [],
    judgeScores: judgeScores.data ?? [],
    judgeNotes: judgeNotes.data ?? [],
  }
}

/** The maintainer's scores and notes, which are written through the API with optimistic updates. */
export const useHuman = () => {
  const { collections } = useDb()
  const scores = useLiveQuery(() => collections.humanScores)
  const notes = useLiveQuery(() => collections.humanNotes)
  return {
    ready: scores.isReady && notes.isReady,
    scores: scores.data ?? [],
    notes: notes.data ?? [],
    collections,
  }
}

const SIGNED_OUT: SessionInfo = {
  configured: false,
  allowedLogin: "",
  user: null,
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
