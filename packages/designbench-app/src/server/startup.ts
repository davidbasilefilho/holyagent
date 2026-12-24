import { api } from "./instance.ts"

/**
 * A Nitro plugin, run when the Worker starts. Touching the compiled API here keeps its compilation
 * inside the startup window in which Workers allow code generation.
 */
export default function startup(): void {
  if (api.routes.length === 0) throw new Error("the API has no routes")
}
