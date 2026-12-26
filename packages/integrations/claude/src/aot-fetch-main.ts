// What the launcher starts at the start of a session when the build is not ready. Nothing reads its
// output then; by hand, `bun aot-fetch.js <folder>` says what is wrong.
import { Effect } from "effect"

import { makeReady } from "./aot-fetch.ts"
import type { Builds } from "./aot.ts"

declare const AOT_BUILDS: Builds

await Effect.runPromise(
  makeReady(process.argv[2] ?? "", AOT_BUILDS).pipe(
    Effect.catch((error) =>
      Effect.sync(() => {
        console.error(`error: ${error._tag}: ${"reason" in error ? error.reason : error.message}`)
        process.exitCode = 1
      }),
    ),
  ),
)
