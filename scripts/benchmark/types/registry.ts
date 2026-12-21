/**
 * The artifact types a round can run (docs/maintain/benchmark.md, "Artifact types"). Adding a type
 * is a folder `types/<id>/` with `spec.ts` and `capture.ts` (see `types/contract.ts`) and one entry
 * in {@link SPECS}. This module holds data only, so the schemas and the results site read it
 * without loading capture code; `types/captures.ts` loads a type's capture when a run is captured.
 */
import type { Rubric, TypeSpec } from "./contract.ts"
import { desktop } from "./desktop/spec.ts"
import { tui } from "./tui/spec.ts"
import { web } from "./web/spec.ts"

/** Every registered type, one entry each. */
const SPECS = [web, tui, desktop] as const satisfies ReadonlyArray<TypeSpec>

/** The id of a registered artifact type. */
export type TypeId = (typeof SPECS)[number]["id"]

/** The ids of the registered types, in registry order. */
export const TYPES: ReadonlyArray<TypeId> = SPECS.map((spec) => spec.id)

/** The ids of the types whose capture report is the general one (every type but `web`). */
export const TYPED_TYPES: ReadonlyArray<Exclude<TypeId, "web">> = TYPES.filter(
  (id): id is Exclude<TypeId, "web"> => id !== "web",
)

/** The type a round runs when `--type` is not given. */
export const DEFAULT_TYPE: TypeId = "web"

/** Whether a text names a registered type. */
export const isTypeId = (value: string): value is TypeId =>
  (TYPES as ReadonlyArray<string>).includes(value)

/** The spec of a registered type. */
export const typeSpec = (id: TypeId): TypeSpec => {
  const found = SPECS.find((spec) => spec.id === id)
  if (found === undefined) throw new Error(`unregistered artifact type ${id}`)
  return found
}

/** Every registered spec, in registry order. */
export const typeSpecs = (): ReadonlyArray<TypeSpec> => SPECS

/** Every rubric of a type, its current one first and the earlier ones after it. */
export const rubricsOf = (spec: TypeSpec): ReadonlyArray<Rubric> => [
  spec.rubric,
  ...spec.earlierRubrics,
]

/**
 * The rubric versions of the registered types, current ones and earlier ones: a score file names
 * the version it was judged on, and a recorded round keeps its own.
 */
export const RUBRICS: ReadonlyArray<string> = SPECS.flatMap((spec) =>
  rubricsOf(spec).map((rubric) => rubric.version),
)
