import { createApp } from "./app.ts"
import { resolveContext } from "./context.ts"

/**
 * The API app, compiled when this module is evaluated. Elysia 2 generates its handlers with `new
 * Function`, which a Worker allows only while it starts and not while it serves a request, so the
 * startup plugin imports this module and the routes reuse the compiled instance.
 */
export const api = createApp(resolveContext).compile()
