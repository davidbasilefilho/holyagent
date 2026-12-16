import { Effect } from "effect"

import type { WorkerEnv } from "./env.ts"

/** The collections a live message is about. */
export type LiveTopic = "scores" | "notes" | "statuses"

/** What every open page hears after a stored change: which collection, and which row changed how. */
export interface LiveMessage {
  readonly topic: LiveTopic
  readonly op: "put" | "delete"
  readonly id: string
}

/**
 * The one Durable Object instance every page connects to. Nitro's WebSocket adapter forwards an
 * upgrade to the instance of this name, so the broadcast goes to the same one.
 */
export const LIVE_INSTANCE = "server"

/** The path pages open their WebSocket on, and the Worker posts broadcasts to inside the object. */
export const LIVE_PATH = "/api/live"

/**
 * Hands a stored change to the Durable Object, which sends it to every open page. Without the
 * binding (tests, a local run without it) nothing happens; a failure is logged, never raised, so a
 * write the database kept is never answered as failed because a page could not be told.
 */
export const publishLive = (env: WorkerEnv, message: LiveMessage): Effect.Effect<void> => {
  const namespace = env.$DurableObject
  if (namespace === undefined) return Effect.void
  return Effect.tryPromise({
    try: async () => {
      const stub = namespace.get(namespace.idFromName(LIVE_INSTANCE))
      await stub.fetch(`https://live.internal${LIVE_PATH}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(message),
      })
    },
    catch: (cause) => cause,
  }).pipe(Effect.catch((cause) => Effect.logWarning("live broadcast failed", cause)))
}

/** The part of a Durable Object's state the broadcast uses: its hibernating WebSockets. */
interface DurableState {
  readonly getWebSockets: () => ReadonlyArray<{ readonly send: (data: string) => void }>
}

/** A request as Nitro hands it over, with the Cloudflare context it ran in. */
interface RuntimeRequest extends Request {
  readonly runtime?: { readonly cloudflare?: { readonly context?: unknown } }
}

/**
 * The Durable Object state a request runs in, or `undefined` in the Worker. Nitro's Durable Object
 * passes its state as the Cloudflare context of the requests it serves; a Worker's context has no
 * `getWebSockets`.
 */
export const durableStateOf = (request: Request): DurableState | undefined => {
  const context = (request as RuntimeRequest).runtime?.cloudflare?.context
  return typeof (context as Partial<DurableState> | undefined)?.getWebSockets === "function"
    ? (context as DurableState)
    : undefined
}

/** Sends one message to every WebSocket the Durable Object holds; a closed socket is skipped. */
export const broadcast = (state: DurableState, text: string): number => {
  let sent = 0
  for (const socket of state.getWebSockets()) {
    const delivered = Effect.runSync(
      Effect.try({
        try: () => {
          socket.send(text)
          return true
        },
        catch: () => false,
      }).pipe(Effect.catch(() => Effect.succeed(false))),
    )
    if (delivered) sent += 1
  }
  return sent
}

/** The symbol crossws reads the WebSocket hooks of an upgrade from. */
const kWebSocketHooks = Symbol.for("crossws.hooks")

/**
 * The hooks of a page's WebSocket. Pages only listen, so a message is answered only to keep the
 * connection alive; the Durable Object accepts the socket with the hibernation API, so it sleeps
 * between broadcasts and costs nothing while idle.
 */
const hooks = {
  message: (peer: { send: (data: string) => void }, message: { text: () => string }) => {
    if (message.text() === "ping") peer.send("pong")
  },
}

/**
 * Answers `/api/live`. An upgrade gets the WebSocket hooks the way h3's `defineWebSocketHandler`
 * hands them to crossws (a 426 that carries them), which Nitro's adapter uses inside the Durable
 * Object. A POST is a broadcast, served only inside the Durable Object, which only the Worker can
 * reach through the binding; anywhere else, and for anything else, it is an unknown route.
 */
export const serveLive = async (request: Request): Promise<Response> => {
  if (request.method === "GET" && request.headers.get("upgrade")?.toLowerCase() === "websocket") {
    Object.assign(request, { [kWebSocketHooks]: hooks })
    return Object.assign(new Response("WebSocket upgrade is required.", { status: 426 }), {
      crossws: hooks,
    })
  }
  const state = durableStateOf(request)
  if (request.method === "POST" && state !== undefined) {
    broadcast(state, await request.text())
    return new Response(null, { status: 204 })
  }
  return Response.json(
    { error: "not-found", detail: "no such route" },
    { status: 404, headers: { "cache-control": "no-store" } },
  )
}
