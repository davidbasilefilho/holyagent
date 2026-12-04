import type { RoleTask } from "../domain/route.ts"

const libraryDocumentationRoles: ReadonlySet<RoleTask> = new Set([
  "Librarian.lookup",
  "Librarian.research",
  "Worker.implementation",
  "Worker.integration",
  "Worker.debugging",
])

/** Roles that need the library-documentation instructions in their own prompt. */
export const usesLibraryDocumentation = (roleTask: RoleTask): boolean =>
  libraryDocumentationRoles.has(roleTask)
