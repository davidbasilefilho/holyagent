import { join } from "node:path"

import type { RoleTask } from "./route.ts"

/**
 * The references of the `methods` skill each role works by, as its router maps them, without their
 * extension. The other roles need none: the specialist's own text and the Assignment already say
 * how their work is done.
 */
export const ROLE_METHODS: Readonly<Partial<Record<RoleTask, ReadonlyArray<string>>>> = {
  "Worker.operations": ["operations"],
  "Worker.validation": ["operations"],
  "Worker.visual": ["visual"],
  "Reviewer.code": ["code-review", "reviewing"],
  "Reviewer.testing": ["code-review", "reviewing"],
  "Reviewer.security": ["security-review", "reviewing"],
  "Reviewer.audit": ["code-review", "reviewing"],
  "Reviewer.artifact": ["reviewing"],
  "Reviewer.visual": ["visual", "reviewing"],
}

/**
 * The line of a brief that sends a role straight to its method files in `folder`, so the specialist
 * reads them with its first calls and loads no router first; undefined for a role that needs none.
 *
 * @example
 *   methodLine("Worker.visual", "/plugin/skills/methods/references")
 *   // "Method: read /plugin/skills/methods/references/visual.md together with your first calls."
 */
export const methodLine = (roleTask: RoleTask, folder: string): string | undefined => {
  const files = ROLE_METHODS[roleTask]
  if (files === undefined) return undefined
  return `Method: read ${files.map((file) => join(folder, `${file}.md`)).join(" and ")} together with your first calls.`
}
