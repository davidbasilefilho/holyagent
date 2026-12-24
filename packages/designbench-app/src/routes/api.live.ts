import { createFileRoute } from "@tanstack/react-router"

import { serveLive } from "../server/live.ts"

const handle = ({ request }: { request: Request }) => serveLive(request)

/**
 * Live updates: pages open a WebSocket here, which Nitro hands to the Durable Object, and the
 * Worker posts each stored change here inside the object, which sends it to every page.
 */
export const Route = createFileRoute("/api/live")({
  server: { handlers: { GET: handle, POST: handle } },
})
