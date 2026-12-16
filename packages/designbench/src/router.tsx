import { createRouter } from "@tanstack/react-router"

import { routeTree } from "./routeTree.gen.ts"

/** The router: every navigation runs as a view transition that pivots on the place that was pressed. */
export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultViewTransition: true,
  })
}
