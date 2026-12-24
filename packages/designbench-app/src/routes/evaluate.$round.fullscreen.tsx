import { createFileRoute } from "@tanstack/react-router"

/**
 * The evaluate page with one design over the whole window. The page above it in the route tree
 * stays mounted and draws it, so the design keeps its scroll and what is open in it on the way in
 * and out.
 */
export const Route = createFileRoute("/evaluate/$round/fullscreen")({})
