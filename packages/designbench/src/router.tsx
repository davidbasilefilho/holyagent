import { createRouter } from "@tanstack/react-router"

import { routeTree } from "./routeTree.gen.ts"

/**
 * The router. A link is preloaded while the pointer rests on it or it has focus (`intent`). A
 * navigation to another page runs as a view transition of the "page" type, which the stylesheet
 * grows out of the place that was pressed; a change of the search alone (a filter, the criterion in
 * view) is left to the page's own `<ViewTransition>` boundaries.
 */
export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultViewTransition: {
      types: ({ pathChanged }) => (pathChanged ? ["page"] : false),
    },
  })
}
