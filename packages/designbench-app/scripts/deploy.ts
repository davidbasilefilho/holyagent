import { join, relative, resolve } from "node:path"

import { $ } from "bun"
import { Console, Data, Effect, Schema } from "effect"

import { flattenMigrations } from "./migrations.ts"

/**
 * The Worker and its D1 database share this name; the Worker is served at
 * `<name>.holyagent.workers.dev`.
 */
export const DATABASE_NAME = "designbench"

/** A wrangler command failed, or its output was not what the deploy needs. */
export class DeployFailed extends Data.TaggedError("DeployFailed")<{
  readonly step: string
  readonly detail: string
}> {}

const Databases = Schema.Array(Schema.Struct({ uuid: Schema.String, name: Schema.String }))

/** The id of the database called `name` in the output of `wrangler d1 list --json`, if there is one. */
export const findDatabaseId = (
  listJson: string,
  name: string,
): Effect.Effect<string | undefined, DeployFailed> =>
  Schema.decodeUnknownEffect(Schema.fromJsonString(Databases))(listJson).pipe(
    Effect.map((databases) => databases.find((database) => database.name === name)?.uuid),
    Effect.mapError((error) => new DeployFailed({ step: "list databases", detail: error.message })),
  )

const WranglerConfig = Schema.Record(Schema.String, Schema.Unknown)

/**
 * The build's `wrangler.json` with the real database id and the folder of the flat migrations,
 * which is how the placeholder id of the build becomes the database the deploy created or found.
 */
export const patchConfig = (
  configJson: string,
  patch: { readonly databaseId: string; readonly migrationsDir: string },
): Effect.Effect<string, DeployFailed> =>
  Effect.gen(function* () {
    const config = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(WranglerConfig))(
      configJson,
    ).pipe(Effect.mapError((e) => new DeployFailed({ step: "read config", detail: e.message })))
    const databases = config["d1_databases"]
    if (!Array.isArray(databases) || databases.length === 0)
      return yield* new DeployFailed({
        step: "read config",
        detail: "the build names no D1 database",
      })
    return JSON.stringify(
      {
        ...config,
        d1_databases: databases.map((database: Record<string, unknown>) => ({
          ...database,
          database_id: patch.databaseId,
          migrations_dir: patch.migrationsDir,
        })),
      },
      null,
      2,
    )
  })

/** The Worker secrets to set: the GitHub pair, only when both halves are present. */
export const workerSecrets = (
  env: Readonly<Record<string, string | undefined>>,
): Readonly<Record<string, string>> => {
  const id = env["DESIGNBENCH_GITHUB_CLIENT_ID"]?.trim()
  const secret = env["DESIGNBENCH_GITHUB_CLIENT_SECRET"]?.trim()
  return id && secret
    ? { DESIGNBENCH_GITHUB_CLIENT_ID: id, DESIGNBENCH_GITHUB_CLIENT_SECRET: secret }
    : {}
}

const root = resolve(import.meta.dir, "..")
const output = join(root, ".output/server")

const wrangler = (step: string, ...args: ReadonlyArray<string>) =>
  Effect.tryPromise({
    try: async () => {
      const result = await $`bunx --no-install wrangler ${args}`.cwd(root).quiet().nothrow()
      const text = `${result.stdout.toString()}${result.stderr.toString()}`
      if (result.exitCode !== 0) throw new Error(text.trim())
      return result.stdout.toString()
    },
    catch: (cause) =>
      new DeployFailed({ step, detail: cause instanceof Error ? cause.message : String(cause) }),
  })

const readBuild = Effect.tryPromise({
  try: () => Bun.file(join(output, "wrangler.json")).text(),
  catch: () =>
    new DeployFailed({
      step: "read build",
      detail: "run the build first: no .output/server/wrangler.json",
    }),
})

/**
 * The database the deploy uses: the one called {@link DATABASE_NAME} when it exists, else a new
 * one. Nothing is created by hand; the account comes from `CLOUDFLARE_ACCOUNT_ID`.
 */
export const ensureDatabase = Effect.gen(function* () {
  const existing = yield* findDatabaseId(
    yield* wrangler("list databases", "d1", "list", "--json"),
    DATABASE_NAME,
  )
  if (existing !== undefined) {
    yield* Console.log(`D1 database ${DATABASE_NAME}: reused`)
    return existing
  }
  yield* wrangler("create database", "d1", "create", DATABASE_NAME)
  const created = yield* findDatabaseId(
    yield* wrangler("list databases", "d1", "list", "--json"),
    DATABASE_NAME,
  )
  if (created === undefined)
    return yield* new DeployFailed({
      step: "create database",
      detail: `${DATABASE_NAME} is not listed after it was created`,
    })
  yield* Console.log(`D1 database ${DATABASE_NAME}: created`)
  return created
})

/**
 * Writes the patched config beside the build and the flat migrations it names; returns the config's
 * path.
 */
export const prepare = (databaseId: string) =>
  Effect.gen(function* () {
    const flat = join(output, "migrations")
    yield* flattenMigrations(join(root, "drizzle"), flat).pipe(
      Effect.mapError((e) => new DeployFailed({ step: "flatten migrations", detail: e.detail })),
    )
    const patched = yield* patchConfig(yield* readBuild, {
      databaseId,
      migrationsDir: relative(output, flat),
    })
    const path = join(output, "wrangler.deploy.json")
    yield* Effect.tryPromise({
      try: () => Bun.write(path, patched),
      catch: (cause) => new DeployFailed({ step: "write config", detail: String(cause) }),
    })
    return path
  })

/**
 * Deploys the build: finds or creates the D1 database, applies the migrations, deploys the Worker
 * and sets the GitHub pair as Worker secrets when both are given. Wrangler reads
 * `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` from the environment.
 */
export const deploy = Effect.gen(function* () {
  const databaseId = yield* ensureDatabase
  const config = yield* prepare(databaseId)
  yield* wrangler(
    "apply migrations",
    "d1",
    "migrations",
    "apply",
    "DB",
    "--remote",
    "--config",
    config,
  )
  yield* Console.log("migrations applied")
  yield* wrangler("deploy", "deploy", "--config", config)
  yield* Console.log("deployed: https://designbench.holyagent.workers.dev")
  const secrets = workerSecrets(process.env)
  if (Object.keys(secrets).length === 0) {
    yield* Console.log("GitHub credentials not set: sign-in stays off and every write is refused")
    return
  }
  const file = join(output, "secrets.json")
  yield* Effect.tryPromise({
    try: () => Bun.write(file, JSON.stringify(secrets)),
    catch: (cause) => new DeployFailed({ step: "write secrets", detail: String(cause) }),
  })
  yield* wrangler("set secrets", "secret", "bulk", file, "--config", config).pipe(
    Effect.ensuring(Effect.promise(() => Bun.file(file).delete())),
  )
  yield* Console.log("GitHub credentials set as Worker secrets")
})

/** Applies the migrations to the local D1 state `wrangler dev` uses, for trying the build offline. */
export const migrateLocal = Effect.gen(function* () {
  const config = yield* prepare("00000000-0000-0000-0000-000000000000")
  yield* wrangler(
    "apply local migrations",
    "d1",
    "migrations",
    "apply",
    "DB",
    "--local",
    "--config",
    config,
  )
  yield* Console.log("local migrations applied")
})

if (import.meta.main) {
  const command = process.argv[2]
  const program =
    command === "deploy" ? deploy : command === "migrate-local" ? migrateLocal : undefined
  if (program === undefined) {
    console.error("usage: bun scripts/deploy.ts <deploy|migrate-local>")
    process.exit(2)
  }
  await Effect.runPromise(
    program.pipe(
      Effect.catchTag("DeployFailed", (error) =>
        Effect.sync(() => {
          console.error(`${error.step}: ${error.detail}`)
          process.exitCode = 1
        }),
      ),
    ),
  )
}
