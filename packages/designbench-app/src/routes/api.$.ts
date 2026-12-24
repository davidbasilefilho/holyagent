import { createFileRoute } from "@tanstack/react-router"

import { api } from "../server/instance.ts"

const handle = ({ request }: { request: Request }) => api.fetch(request)

/** The API: every `/api` request is answered by the Elysia app, which decides what needs a login. */
export const Route = createFileRoute("/api/$")({
  server: { handlers: { GET: handle, POST: handle, PUT: handle, PATCH: handle, DELETE: handle } },
})
