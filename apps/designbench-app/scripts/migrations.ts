import { mkdir, readdir } from "node:fs/promises"
import { join } from "node:path"

import { Data, Effect } from "effect"

/** The migrations folder could not be read or the flat copy could not be written. */
export class MigrationsFailed extends Data.TaggedError("MigrationsFailed")<{
  readonly detail: string
  readonly cause?: unknown
}> {}

/** Splits one Drizzle migration file into its statements, at the `--> statement-breakpoint` lines. */
export const statementsOf = (sql: string): ReadonlyArray<string> =>
  sql
    .split(/^--> statement-breakpoint\s*$/m)
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0)

/** One migration of the `drizzle/` folder, in the order Drizzle generated them. */
export interface Migration {
  readonly name: string
  readonly sql: string
}

/** Reads every `drizzle/<timestamp>_<name>/migration.sql`, oldest first. */
export const readMigrations = (
  drizzleDir: string,
): Effect.Effect<ReadonlyArray<Migration>, MigrationsFailed> =>
  Effect.tryPromise({
    try: async () => {
      const entries = await readdir(drizzleDir, { withFileTypes: true })
      const folders = entries
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .toSorted()
      return Promise.all(
        folders.map(async (name) => ({
          name,
          sql: await Bun.file(join(drizzleDir, name, "migration.sql")).text(),
        })),
      )
    },
    catch: (cause) => new MigrationsFailed({ detail: `could not read ${drizzleDir}`, cause }),
  })

/**
 * The flat file name wrangler expects for the migration at an index: `0001_init.sql` for the first
 * migration, named after the part of the Drizzle folder that follows its timestamp.
 */
export const flatName = (index: number, folder: string): string =>
  `${String(index + 1).padStart(4, "0")}_${folder.replace(/^\d+_/, "")}.sql`

/**
 * Writes the migrations of `drizzleDir` into `outDir` as the flat, numbered `.sql` files that
 * `wrangler d1 migrations apply` reads, so Drizzle's folders stay the one source. Returns the file
 * names in order.
 */
export const flattenMigrations = (
  drizzleDir: string,
  outDir: string,
): Effect.Effect<ReadonlyArray<string>, MigrationsFailed> =>
  Effect.gen(function* () {
    const migrations = yield* readMigrations(drizzleDir)
    yield* Effect.tryPromise({
      try: () => mkdir(outDir, { recursive: true }),
      catch: (cause) => new MigrationsFailed({ detail: `could not create ${outDir}`, cause }),
    })
    return yield* Effect.forEach(migrations, (migration, index) => {
      const name = flatName(index, migration.name)
      return Effect.tryPromise({
        try: async () => {
          await Bun.write(join(outDir, name), migration.sql)
          return name
        },
        catch: (cause) => new MigrationsFailed({ detail: `could not write ${name}`, cause }),
      })
    })
  })
