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
 * The host of the Worker's own broadcast call to the Durable Object. No public request carries it:
 * the Worker serves the site's own host, and only the binding reaches the object directly.
 */
export const LIVE_HOST = "live.internal"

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
      await stub.fetch(`https://${LIVE_HOST}${LIVE_PATH}`, {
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

const notFound = (): Response =>
  Response.json(
    { error: "not-found", detail: "no such route" },
    { status: 404, headers: { "cache-control": "no-store" } },
  )

/**
 * Whether a request is the Worker's own broadcast: a POST to {@link LIVE_HOST} with no `Upgrade`
 * header, served inside the Durable Object. Nitro forwards every request that says `Upgrade:
 * websocket` to the object whatever its method, and the object hands it to the app, so a public
 * POST with that header runs here with the object's state; refusing any `Upgrade` header and any
 * other host keeps the broadcast to the binding's own call.
 */
export const isInternalBroadcast = (request: Request): boolean =>
  request.method === "POST" &&
  request.headers.get("upgrade") === null &&
  new URL(request.url).host === LIVE_HOST &&
  durableStateOf(request) !== undefined

/**
 * Whether a WebSocket upgrade comes from a page of this site: its `Origin` must be the request's
 * own origin. A browser always sends `Origin` on a WebSocket, so another site cannot hold a socket
 * open on a visitor's behalf.
 */
export const upgradeFromThisSite = (request: Request): boolean =>
  request.headers.get("origin") === new URL(request.url).origin

/**
 * Answers `/api/live`. A GET upgrade from this site gets the WebSocket hooks the way h3's
 * `defineWebSocketHandler` hands them to crossws (a 426 that carries them), which Nitro's adapter
 * uses inside the Durable Object; one from another origin is refused with 403. Any other request
 * that carries `Upgrade` is an unknown route. The broadcast is served only for the Worker's own
 * call (see {@link isInternalBroadcast}); anything else is an unknown route.
 */
export const serveLive = async (request: Request): Promise<Response> => {
  const upgrade = request.headers.get("upgrade")
  if (upgrade !== null) {
    if (request.method !== "GET" || upgrade.toLowerCase() !== "websocket") return notFound()
    if (!upgradeFromThisSite(request))
      return Response.json(
        { error: "cross-origin", detail: "live updates are served only to this site's pages" },
        { status: 403, headers: { "cache-control": "no-store" } },
      )
    Object.assign(request, { [kWebSocketHooks]: hooks })
    return Object.assign(new Response("WebSocket upgrade is required.", { status: 426 }), {
      crossws: hooks,
    })
  }
  const state = durableStateOf(request)
  if (state !== undefined && isInternalBroadcast(request)) {
    broadcast(state, await request.text())
    return new Response(null, { status: 204 })
  }
  return notFound()
}
