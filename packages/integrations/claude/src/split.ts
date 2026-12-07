import { Effect } from "effect"

import { BundleFailed } from "../../../runtime/src/bundle.ts"
import { MODULE_COMMENT } from "../../../runtime/src/instructions/generated.ts"

/** A split bundle: the text of the entry and the chunks it loads, each at a path below its folder. */
export interface SplitBundle {
  /** The text of the entry file. */
  readonly entry: string
  /** The chunks, by path below the entry's folder, in path order. */
  readonly chunks: ReadonlyArray<{ readonly path: string; readonly content: string }>
}

/** The folder, below the entry's, that holds the chunks the entry loads. */
export const CHUNK_FOLDER = "chunks"

/**
 * Bundles an entrypoint for Bun with code splitting: the entry, a chunk of what every start loads,
 * and a chunk for each module that only a dynamic `import()` reaches, which Bun loads when that
 * import runs. A command that the entry lists in its help but rarely runs can then keep its heavy
 * modules out of every start. Like `bundleModule`, the files are the same on every machine (the
 * comments that name each module's path in `node_modules` go, and a chunk's name is a hash of its
 * text) and each carries `note` after Bun's `// @bun` pragma.
 */
export const bundleSplit = (
  entrypoint: string,
  note: string,
): Effect.Effect<SplitBundle, BundleFailed> => {
  const failed = (reason: string) => new BundleFailed({ entrypoint, reason })
  const noted = (text: string) => {
    const lines = text.replace(MODULE_COMMENT, "").split("\n")
    const pragma = lines.indexOf("// @bun")
    if (pragma === -1)
      return Effect.fail(failed("a file has no // @bun pragma line to put the note after"))
    lines.splice(pragma + 1, 0, `// ${note}`)
    return Effect.succeed(lines.join("\n"))
  }
  return Effect.tryPromise({
    try: () =>
      Bun.build({
        entrypoints: [entrypoint],
        target: "bun",
        format: "esm",
        splitting: true,
        naming: { entry: "[name].js", chunk: `${CHUNK_FOLDER}/[hash].js` },
      }),
    catch: (cause) => failed(cause instanceof Error ? cause.message : String(cause)),
  }).pipe(
    Effect.flatMap((result) =>
      result.success
        ? Effect.forEach(result.outputs, (output) =>
            Effect.tryPromise({
              try: () => output.text(),
              catch: (cause) => failed(String(cause)),
            }).pipe(
              Effect.flatMap(noted),
              Effect.map((content) => ({
                entry: output.kind === "entry-point",
                path: output.path.replace(/^\.\//, ""),
                content,
              })),
            ),
          )
        : Effect.fail(failed(result.logs.map((log) => log.message).join("\n"))),
    ),
    Effect.flatMap((files) => {
      const entries = files.filter(({ entry }) => entry)
      const [only] = entries
      if (only === undefined || entries.length !== 1)
        return Effect.fail(failed("the build did not give exactly one entry file"))
      return Effect.succeed({
        entry: only.content,
        chunks: files
          .filter(({ entry }) => !entry)
          .map(({ path, content }) => ({ path, content }))
          .toSorted((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
      } satisfies SplitBundle)
    }),
  )
}
