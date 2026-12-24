import { Schema } from "effect"

const Finding = Schema.Struct({ path: Schema.String, message: Schema.String })
const Part = Schema.Struct({
  file: Schema.String,
  errors: Schema.Array(Finding),
  warnings: Schema.Array(Finding),
})
const Report = Schema.fromJsonString(
  Schema.Struct({ manifest: Part, contents: Schema.Array(Part) }),
)

/**
 * What to fix in a plugin or a marketplace, from the output of `claude plugin validate --json`: one
 * line for each error and warning, and none when it is sound. A plugin with no version is sound:
 * Claude Code then takes the commit as the version, which is how a push reaches the people on a
 * channel, but its strict mode counts that as an error, so the report is read here instead.
 *
 * @example
 *   pluginFindings(
 *     '{"manifest":{"file":"plugin.json","errors":[],"warnings":[{"path":"icon","message":"No icon"}]},"contents":[]}',
 *   )
 *   // ["plugin.json: icon: No icon"]
 */
export const pluginFindings = (json: string): ReadonlyArray<string> => {
  const { manifest, contents } = Schema.decodeUnknownSync(Report)(json)
  return [manifest, ...contents].flatMap(({ file, errors, warnings }) =>
    [
      ...errors,
      ...warnings.filter(
        ({ path, message }) => !(/\bversion$/.test(path) && message.startsWith("No version")),
      ),
    ].map(({ path, message }) => `${file}: ${path}: ${message}`),
  )
}
