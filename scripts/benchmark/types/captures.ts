import { Effect } from "effect"

import { CaptureFailed } from "../errors.ts"
import type { CaptureFunction } from "./contract.ts"
import type { TypeId } from "./registry.ts"

const hasCapture = (module: unknown): module is { readonly capture: CaptureFunction } =>
  typeof module === "object" &&
  module !== null &&
  "capture" in module &&
  typeof module.capture === "function"

/**
 * The capture of a registered type: `types/<id>/capture.ts`, loaded only now, so a browser or a
 * terminal renderer loads only for the type being captured and never where the schemas are read.
 */
export const captureFor =
  (type: TypeId): CaptureFunction =>
  (input) =>
    Effect.tryPromise({
      try: (): Promise<unknown> => import(`./${type}/capture.ts`),
      catch: (cause) =>
        new CaptureFailed({ detail: `cannot load the ${type} capture: ${String(cause)}` }),
    }).pipe(
      Effect.flatMap((module) =>
        hasCapture(module)
          ? module.capture(input)
          : Effect.fail(
              new CaptureFailed({ detail: `types/${type}/capture.ts exports no capture function` }),
            ),
      ),
    )
