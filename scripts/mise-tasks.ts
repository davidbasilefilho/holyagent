import { Data, Effect, Schema } from "effect"

/** The text is not a `mise.toml` this can read. */
export class MiseError extends Data.TaggedError("MiseError")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

const Fields = Schema.Record(Schema.String, Schema.Unknown)
const Config = Schema.StructWithRest(
  Schema.Struct({ tasks: Schema.optionalKey(Schema.Record(Schema.String, Fields)) }),
  [Fields],
)

/** What a `mise.toml` holds; everything but the tasks is left as it is. */
export type Config = typeof Config.Type

/** Reads the text of a `mise.toml`. */
export const parseMise = (text: string): Effect.Effect<Config, MiseError> =>
  Effect.try({
    try: () => Bun.TOML.parse(text),
    catch: () => new MiseError({ detail: "Cannot parse mise.toml" }),
  }).pipe(
    Effect.flatMap((parsed) =>
      Schema.decodeUnknownEffect(Config, { onExcessProperty: "error" })(parsed).pipe(
        Effect.mapError(() => new MiseError({ detail: "Cannot decode mise.toml" })),
      ),
    ),
  )

/**
 * The commands of a task as one text, which names the programs it builds and the scripts it runs.
 * The tasks it depends on are in it as if it ran them.
 */
export const commandsOf = (task: Readonly<Record<string, unknown>>): string =>
  JSON.stringify([
    task["run"] ?? "",
    ...[task["depends"], task["depends_post"]]
      .flat()
      .flatMap((name) => (typeof name === "string" ? [`mise run ${name}`] : [])),
  ])

/** The tasks a text runs: `mise run build:blood`, also as separate arguments. */
export const tasksRun = (text: string): ReadonlyArray<string> =>
  [...text.matchAll(/\bmise\b["',\s]+run["',\s]+([\w:-]+)/g)].map(([, task = ""]) => task)
