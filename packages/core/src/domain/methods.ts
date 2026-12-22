import { join } from "node:path"

import type { RoleTask } from "./route.ts"

/** The method files of a role: the ones it always reads, and the ones only some of its work needs. */
interface RoleMethod {
  readonly always?: ReadonlyArray<string>
  readonly when?: ReadonlyArray<{ readonly work: string; readonly file: string }>
}

/**
 * The references of the `methods` skill each role works by, as its router maps them, without their
 * extension. A lookup and a specified mechanical edit need none: the specialist's own text and the
 * Assignment already say how they are done.
 */
export const ROLE_METHODS: Readonly<Record<RoleTask, RoleMethod>> = {
  "Explorer.map": { always: ["research"] },
  "Explorer.lookup": {},
  "Explorer.trace": { always: ["research"] },
  "Librarian.lookup": {},
  "Librarian.research": { always: ["research"] },
  "Worker.mechanical": {},
  "Worker.implementation": {
    when: [
      { work: "a refactor", file: "changes" },
      { work: "instruction text or a context file", file: "instruction-text" },
    ],
  },
  "Worker.integration": { always: ["changes"] },
  "Worker.debugging": { always: ["debugging"] },
  "Worker.operations": { always: ["operations"] },
  "Worker.validation": { always: ["operations"] },
  "Worker.visual": { always: ["visual"] },
  "Reviewer.code": { always: ["code-review", "reviewing"] },
  "Reviewer.testing": { always: ["code-review", "reviewing"] },
  "Reviewer.security": { always: ["security-review", "reviewing"] },
  "Reviewer.audit": { always: ["code-review", "reviewing"] },
  "Reviewer.artifact": { always: ["instruction-text", "reviewing"] },
  "Reviewer.visual": { always: ["visual", "reviewing"] },
}

/**
 * The line of a brief that sends a role straight to its method files in `folder`, so the specialist
 * reads them with its first calls and loads no router first; undefined for a role that needs none.
 *
 * @example
 *   methodLine("Worker.debugging", "/plugin/skills/methods/references")
 *   // "Method: read /plugin/skills/methods/references/debugging.md together with your first calls."
 */
export const methodLine = (roleTask: RoleTask, folder: string): string | undefined => {
  const { always, when } = ROLE_METHODS[roleTask]
  const path = (file: string) => join(folder, `${file}.md`)
  if (always !== undefined)
    return `Method: read ${always.map(path).join(" and ")} together with your first calls.`
  if (when !== undefined)
    return `Method, only when the work is of that kind: ${when.map(({ work, file }) => `${work}, read ${path(file)}`).join("; ")}.`
  return undefined
}
