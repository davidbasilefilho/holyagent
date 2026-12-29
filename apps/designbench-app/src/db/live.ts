import type { Collections } from "./collections.ts"

/** The topics the server announces after a stored change (`src/server/live.ts`). */
const TOPICS = ["scores", "notes", "statuses"] as const

/** One announced topic. */
type Topic = (typeof TOPICS)[number]

/** How long the page waits before it reconnects, doubling up to the last value. */
const BACKOFF_MS = [1_000, 2_000, 5_000, 15_000, 30_000] as const

/** How often the page asks for the statuses itself while the live socket is closed. */
export const POLL_MS = 20_000

/** Reads the topic of a live message; anything else is ignored. */
export const topicOf = (data: unknown): Topic | undefined => {
  if (typeof data !== "string") return undefined
  const parsed = ((): unknown => {
    try {
      return JSON.parse(data)
    } catch {
      return undefined
    }
  })()
  const topic = (parsed as { readonly topic?: unknown } | undefined)?.topic
  return TOPICS.find((candidate) => candidate === topic)
}

/** The collection a topic refreshes. */
const collectionOf = (collections: Collections, topic: Topic) =>
  topic === "scores"
    ? collections.humanScores
    : topic === "notes"
      ? collections.humanNotes
      : collections.humanStatuses

/**
 * Keeps the evaluators' collections current for every viewer, signed in or not: the page holds a
 * WebSocket to `/api/live`, and each announced change refetches the collection it names, so a
 * status set by an evaluator shows on a reader's list without a reload. While the socket is closed
 * the page reconnects with a backoff and asks for the statuses every {@link POLL_MS}. Returns the
 * function that stops it.
 */
export const startLiveUpdates = (collections: Collections): (() => void) => {
  let socket: WebSocket | undefined
  let attempt = 0
  let stopped = false
  let retry: ReturnType<typeof setTimeout> | undefined
  const refresh = (topic: Topic) => void collectionOf(collections, topic).utils.refetch()
  const poll = setInterval(() => {
    if (socket?.readyState !== WebSocket.OPEN) refresh("statuses")
  }, POLL_MS)

  const connect = () => {
    if (stopped) return
    const scheme = location.protocol === "https:" ? "wss:" : "ws:"
    const opened = new WebSocket(`${scheme}//${location.host}/api/live`)
    socket = opened
    opened.addEventListener("open", () => {
      // Whatever changed while the socket was closed is fetched once on reconnect.
      if (attempt > 0) for (const topic of TOPICS) refresh(topic)
      attempt = 0
    })
    opened.addEventListener("message", (event) => {
      const topic = topicOf(event.data)
      if (topic !== undefined) refresh(topic)
    })
    opened.addEventListener("close", () => {
      if (stopped) return
      const wait = BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)] ?? 30_000
      attempt += 1
      retry = setTimeout(connect, wait)
    })
  }
  connect()

  return () => {
    stopped = true
    clearInterval(poll)
    clearTimeout(retry)
    socket?.close()
  }
}
