import { Effect } from "effect"

import { transpileTypeScript } from "../../../../core/src/platform/index.ts"

/** The language a piece of code ran as: TypeScript with its types removed, or JavaScript as written. */
export type CodeLanguage = "typescript" | "javascript"

/** Code ready for `js-exec`, and the language it was read as. */
export interface PreparedCode {
  readonly code: string
  readonly language: CodeLanguage
}

/**
 * Reads code as TypeScript first, JavaScript second. The code is run through the runtime layer's
 * TypeScript transpiler (Bun's, or Node's type stripping, in transform mode where the Node has it),
 * which removes types and compiles what only TypeScript has (enums, parameter properties); the
 * result is what `js-exec` runs. Code the TypeScript reading rejects (JavaScript that TypeScript's
 * grammar does not allow, such as an HTML-like `<!--` comment) is run as written, so a program is
 * never refused for being JavaScript.
 */
export const typeScriptFirst = (code: string): Effect.Effect<PreparedCode> =>
  Effect.try(() => transpileTypeScript(code)).pipe(
    Effect.map((stripped): PreparedCode => ({ code: stripped, language: "typescript" })),
    Effect.orElseSucceed((): PreparedCode => ({ code, language: "javascript" })),
  )
