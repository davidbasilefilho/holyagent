// What the launcher starts at the start of a session. Nothing reads its output then; by hand,
// `bun aot-fetch.js <folder>` says what is wrong.
import { Effect } from "effect"

import { makeReady } from "./aot-fetch.ts"
import type { Site } from "./aot-record.ts"

// The build puts both here (see `aotScripts` in generate.ts).
declare const AOT_ID: string
declare const AOT_SITE: Site

await Effect.runPromise(
  makeReady(process.argv[2] ?? "", AOT_ID, AOT_SITE).pipe(
    Effect.catch((error) =>
      Effect.sync(() => {
        console.error(`error: ${error._tag}: ${"reason" in error ? error.reason : error.message}`)
        process.exitCode = 1
      }),
    ),
  ),
)
